import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  User,
  MinimalUser,
  Opportunity,
  SignUp,
  Organization,
  Badge,
  OrganizationType,
  Notification,
  Friendship,
  FriendshipStatus,
  FriendshipsResponse,
  UserWithFriendshipStatus,
  MultiOpp,
  FeedOrderItem,
  FeedOrderResponse,
} from './types';
import * as api from './api';
import {
  signInWithGoogle,
  FirebaseUser,
  auth,
  onAuthStateChanged,
  signOut,
  initializeFirebase,
} from './firebase-config';
import { hasProvenEmail } from './utils/emailProof';
import { useNavigate, useLocation } from 'react-router-dom';
import AuthFlow from './AuthFlow';
import AppRouter from './AppRouter';
import PopupMessage from './components/PopupMessage';
import ConfirmDialog from './components/ConfirmDialog';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { canUnregisterFromOpportunity, formatTimeUntilEvent } from './utils/timeUtils';
import { USERS_MINIMAL_KEY } from './hooks/useAllUsers';
import {
  AUTH_ROUTES,
  RedirectState,
  clearIntendedPath,
  consumeIntendedPath,
  rememberIntendedPath,
  resolveRedirectPath,
} from './utils/authRedirect';
import { Zoomies } from 'ldrs/react'
import 'ldrs/react/Zoomies.css'

type AuthView = 'login' | 'register';

const ORGANIZATIONS_KEY = ['organizations'] as const;


const AppContent: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const latestLocationRef = useRef(location);
  /**
   * Guards the one navigation that follows signing in.
   *
   * Two things race to perform it: the sign-in handler and the auth-state
   * subscription, and in development StrictMode mounts that subscription twice,
   * so it can fire twice for a single sign-in. Whoever gets there second finds
   * the remembered destination already spent and would send the user to the
   * default page, undoing the first, correct navigation. First one wins.
   */
  const postSignInRedirectRef = useRef(false);
  const [authChecked, setAuthChecked] = useState(false);

  /*
   * Whether a sign-in the user started is still running.
   *
   * Firebase notifies the auth-state subscription the moment the popup (or the
   * email link) resolves, so the subscription and the sign-in handler used to
   * run the whole post-sign-in sequence against the same account at the same
   * time, each navigating wherever its own copy of the logic decided. The
   * handler owns an interactive sign-in; the subscription's job is restoring a
   * session on load, and while the handler is working it stands aside.
   */
  const interactiveSignInRef = useRef(false);

  /*
   * The subscription is mounted once, so it would otherwise capture the first
   * render's `completeSignIn` forever.
   */
  const completeSignInRef = useRef<(user: FirebaseUser) => Promise<void>>();

  useEffect(() => {
    latestLocationRef.current = location;
  }, [location]);

  // Consuming the stored path here is what forgets it: it is used once, on the
  // one navigation that follows a successful sign-in.
  const getRedirectPath = () =>
    resolveRedirectPath(
      latestLocationRef.current.state as RedirectState | null,
      consumeIntendedPath()
    );

  /** Sends a just-signed-in user to where they were headed, exactly once. */
  const redirectAfterSignIn = () => {
    if (postSignInRedirectRef.current) return;
    if (!AUTH_ROUTES.has(latestLocationRef.current.pathname)) return;
    postSignInRedirectRef.current = true;
    navigate(getRedirectPath(), { replace: true, state: null });
  };

  const getAuthRedirectState = (): RedirectState => {
    const currentLocation = latestLocationRef.current;
    const existingState = currentLocation.state as RedirectState | null;
    const from = existingState?.from ?? {
      pathname: currentLocation.pathname,
      search: currentLocation.search,
      hash: currentLocation.hash,
    };
    // Survives the trip through registration, which router state does not.
    rememberIntendedPath(from.pathname, from.search, from.hash);
    return { from };
  };
  const queryClient = useQueryClient();

  // Subscribe to Firebase auth state on mount so users stay logged in across reloads
  useEffect(() => {
    let mounted = true;
    // Ensure persistence is configured before subscribing
    initializeFirebase().catch((err) => console.warn('initializeFirebase failed', err));

    const unsubscribe = onAuthStateChanged(async (firebaseUser) => {
      if (!mounted) return;
      if (!firebaseUser) {
        setCurrentUser(null);
        postSignInRedirectRef.current = false;
        setAuthChecked(true);
        setIsLoading(false);
        return;
      }

      /*
       * A sign-in the user started is already doing all of this, and knows
       * things this callback does not -- which provider vouched for the
       * address, and so whether the campus-domain shortcut applies. Running a
       * second copy here meant two navigations per sign-in: an approved new
       * Cornell user was sent to /register by the handler and to /login by
       * this callback, and whichever landed second won.
       */
      if (interactiveSignInRef.current) {
        setAuthChecked(true);
        return;
      }

      setIsLoading(true);
      try {
        // The same path an interactive sign-in takes, rather than a parallel
        // reimplementation of it that drifts.
        await completeSignInRef.current?.(firebaseUser);
      } catch (e: any) {
        console.error('Error verifying auth state:', e);
        setCurrentUser(null);
      } finally {
        setIsLoading(false);
        setAuthChecked(true);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Data state from API
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [signups, setSignups] = useState<SignUp[]>([]);
  const [allOpps, setAllOpps] = useState<(Opportunity | MultiOpp)[]>([]);
  const [allTimeMyOpps, setAllTimeMyOpps] = useState<(Opportunity)[]>([]);

  /*
   * Everything the signed-in app needs is a React Query below, and each piece
   * is fetched by exactly one of them.
   *
   * It used to be fetched twice over, and opportunities three times: once by
   * the queries here as the app mounted, again by a `loadAppData` effect that
   * called the same api functions directly into local state, and a third time
   * by an `await queryClient.invalidateQueries(['opportunities'])` at the end
   * of that effect — which threw away the answer that had just arrived and
   * held the sign-in spinner up until the refetch landed. Letting the queries
   * own this data means the 60s staleTime in index.tsx actually applies, so
   * navigating back to a page no longer refetches the world.
   */

  const { data: opportunities = [], isLoading: oppsLoading, error: oppsError } = useQuery({
    queryKey: ['opportunities'],
    queryFn: api.getCurrentOpportunities
  });

  const { data: multiopps = [], isLoading: multioppsLoading } = useQuery({
    queryKey: ['multiopps'],
    queryFn: api.getMultiOpps
  });

  const { data: feedOrderResponse } = useQuery<FeedOrderResponse>({
    queryKey: ['feedOrder'],
    queryFn: api.getFeedOrder,
    enabled: !!currentUser,
  });
  const feedOrder: FeedOrderItem[] = feedOrderResponse?.order ?? [];
  const invisibleMultioppIds: number[] = feedOrderResponse?.invisible_multiopps ?? [];

  /*
   * The full user list is no longer fetched here.
   *
   * It used to load on every sign-in, for every signed-up user, because the
   * header's search box is on every page. Now each place that needs it calls
   * `useAllUsers` — so it goes out only when the admin table, the leaderboard,
   * a group's members, an opportunity's attendee picker or the search box is
   * actually on screen, and a single shared query serves all of them.
   */

  /**
   * The signed-in user's own record, fetched by id.
   *
   * `/users/email/{email}` is the only thing the sign-in handshake has to go
   * on, and it isn't guaranteed to carry `organizations` and `points`. This
   * used to be patched up from the whole-user-table response; one row is a
   * cheaper way to be sure, and it warms the cache for their profile page.
   */
  const { data: ownRecord } = useQuery({
    queryKey: ['user', currentUser?.id],
    queryFn: () => api.getUser(currentUser!.id),
    enabled: !!currentUser,
  });

  /*
   * Gated, unlike the opportunity and multiopp queries above: those endpoints
   * are public, but /orgs/approved still requires auth, so signed out this
   * could only ever come back 401. Running it anyway meant every signed-out
   * visitor took a guaranteed failure, and because the key never changed it
   * stayed failed after signing in -- the error outlived the condition that
   * caused it. Keyed on nothing, `enabled` is what makes it run on sign-in.
   */
  const { data: organizations = [], error: orgsError } = useQuery({
    queryKey: ORGANIZATIONS_KEY,
    queryFn: api.getApprovedOrgs,
    enabled: !!currentUser,
  });

  const { data: friendshipsData = null } = useQuery<FriendshipsResponse | null>({
    queryKey: ['friendships', currentUser?.id],
    queryFn: () => api.getUserFriendships(currentUser!.id),
    enabled: !!currentUser,
  });

  const { data: userFriends = [] } = useQuery({
    queryKey: ['acceptedFriendships', currentUser?.id],
    queryFn: () => api.getAcceptedFriendships(currentUser!.id),
    enabled: !!currentUser,
  });

  /** Edits the cached user list in place, standing in for the old setStudents. */
  const patchStudents = useCallback(
    (update: (prev: User[]) => User[]) =>
      queryClient.setQueryData<User[]>(USERS_MINIMAL_KEY, (prev) => update(prev ?? [])),
    [queryClient]
  );

  /**
   * Hands AdminPage the same `setOrganizations` contract it had as useState,
   * backed by the query cache.
   */
  const setOrganizations = useCallback(
    (value: React.SetStateAction<Organization[]>) =>
      queryClient.setQueryData<Organization[]>(ORGANIZATIONS_KEY, (prev) =>
        typeof value === 'function' ? value(prev ?? []) : value
      ),
    [queryClient]
  );

  // `allOpps` is lifted state that CreateOpportunityPage appends to
  // optimistically, so it stays a useState — but it is now derived from the
  // queries above instead of a second pair of fetches.
  useEffect(() => {
    setAllOpps([...opportunities, ...multiopps]);
  }, [opportunities, multiopps]);

  // Track last loaded user to prevent infinite loops
  const lastLoadedUserId = useRef<number | null>(null);

  // UI State
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  /**
   * The "couldn't load the app" banner. `loadAppData` used to set this from its
   * own try/catch; now that the queries do the fetching, it comes from theirs.
   * Only the data the signed-in app can't function without counts — a failed
   * leaderboard or friend list shouldn't blank the whole page.
   */
  const appError = useMemo(() => {
    // Nothing here is fatal to a visitor who is not signed in: they are on the
    // home, explore or sign-in page, which do not need this data. Blanking
    // those pages over it is how a failed org fetch used to replace the whole
    // app with an error while the user was still signing in.
    if (!currentUser) return null;

    const failure = oppsError ?? orgsError;
    if (!failure) return null;

    // A 401 is handled by signing the stale session out, which lands the user
    // back on sign-in; showing a dead-end banner on top of that helps nobody.
    if (failure instanceof api.ApiError && failure.status === 401) return null;

    return (failure as Error).message || 'Failed to load app data. Please try again later.';
  }, [currentUser, oppsError, orgsError]);
  const [authView, setAuthView] = useState<AuthView>('login');

  // Popup State
  const [popupMessage, setPopupMessage] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: 'success' | 'info' | 'warning' | 'error';
    opportunityId?: number;
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'info',
  });

  const unregisterConfirmResolverRef = useRef<((value: boolean) => void) | null>(null);
  const [unregisterConfirm, setUnregisterConfirm] = useState<{
    title: string;
    message: string;
  } | null>(null);

  const resolveUnregisterConfirm = useCallback((confirmed: boolean) => {
    const resolve = unregisterConfirmResolverRef.current;
    unregisterConfirmResolverRef.current = null;
    setUnregisterConfirm(null);
    resolve?.(confirmed);
  }, []);

  const requestUnregisterConfirm = useCallback(
    (title: string, message: string) =>
      new Promise<boolean>((resolve) => {
        unregisterConfirmResolverRef.current = resolve;
        setUnregisterConfirm({ title, message });
      }),
    []
  );

  // Add state for tracking first-time registration
  const [showPostRegistrationSetup, setShowPostRegistrationSetup] = useState(false);

  const [showCarpoolPopup, setShowCarpoolPopup] = useState<number | null>(null);

  // Fold the authoritative record over whatever the sign-in handshake returned.
  useEffect(() => {
    if (!currentUser || !ownRecord) return;
    if (ownRecord.id !== currentUser.id) return;
    // Once per sign-in; this sets `currentUser`, which would otherwise re-run it.
    if (currentUser.id === lastLoadedUserId.current) return;

    lastLoadedUserId.current = currentUser.id;
    setCurrentUser((prev) => (prev ? { ...prev, ...ownRecord } : prev));
  }, [currentUser, ownRecord]);

  // A fresh session starts with no locally tracked signups or journal history.
  useEffect(() => {
    if (!currentUser) {
      setSignups([]);
      setAllTimeMyOpps([]);
    }
  }, [currentUser]);

  /**
   * Everything that happens once Firebase has signed someone in, whichever way
   * they did it.
   *
   * Shared by the Google popup and the email link deliberately: the approval
   * gate, the account lookup and the redirect are the same decisions in both
   * cases, and a second copy of them is a second place for the gate to drift.
   */
  const completeSignIn = async (firebaseUser: FirebaseUser) => {
    {
      const email = firebaseUser.email.toLowerCase();

      /*
       * A campus address is approved by virtue of its domain — but only once
       * we know the address is really theirs.
       *
       * The domain shortcut was written when Google was the only way in, so
       * the address had always been authenticated by Google before it got
       * here. That assumption is invisible in the code and silently false for
       * any provider where the user types their own address: an unverified
       * `ejm376@cornell.edu` would otherwise be approved by its domain alone,
       * and the backend resolves admin rights from the token's email claim
       * (`require_admin` in utils/auth.py), so that is an account takeover and
       * not merely an unapproved signup.
       *
       * Checking the provider here keeps the shortcut tied to the thing that
       * justifies it, rather than to which button happens to exist today.
       */
      const hasCampusDomain =
        hasProvenEmail(firebaseUser) &&
        (email.endsWith('@cornell.edu') || email.endsWith('@ithaca.edu'));

      // The approval list only needs consulting for everyone else. It used to
      // be fetched on every sign-in and then read only in the branches below,
      // putting a whole round trip in front of the common case for nothing.
      let isApproved = hasCampusDomain;
      if (!hasCampusDomain) {
        try {
          isApproved = (await api.checkEmailApproval(firebaseUser.email)).is_approved;
        } catch (error) {
          console.error('Error checking email approval:', error);
          setAuthError(
            'Unable to verify email approval. Please try again or contact ejm376@cornell.edu.'
          );
          setIsLoading(false);
          await signOut();
          // navigate('/login');
          return;
        }

        if (!isApproved) {
          /*
           * Not signed out, unlike before. They stay signed in to Firebase so
           * the access request they are about to fill in can be made with a
           * real token -- which is what lets the backend take the address from
           * the token rather than the form, so nobody can request access for
           * an address that is not theirs.
           *
           * Staying signed in grants nothing: the API refuses an unapproved
           * address (require_approved_email), and currentUser is left unset,
           * so the app itself never renders.
           */
          setIsLoading(false);
          setAuthError(null);
          navigate('/request-access', { replace: true });
          return;
        }
      }

      // Get the ID token from Firebase
      const token = await firebaseUser.getIdToken();

      // One round trip: verify the token, check for an account, and fetch it.
      const resolution = await api.resolveSignIn(firebaseUser.email, token);

      if (resolution.status === 'authenticated') {
        setCurrentUser(resolution.user);
        redirectAfterSignIn();
      } else {
        // No account yet. Approval was already established above — a
        // non-approved address never gets this far.
        setAuthView('register');
        navigate('/register', { state: getAuthRedirectState() });
      }
    }
  };

  completeSignInRef.current = completeSignIn;

  // Google Sign-In Handler
  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setIsLoading(true);
    interactiveSignInRef.current = true;

    try {
      const firebaseUser = await signInWithGoogle();
      await completeSignIn(firebaseUser);
    } catch (e: any) {
      console.error('Google sign-in error:', e);
      setAuthError(e.message || 'Google sign-in failed. Please try again.');
    } finally {
      interactiveSignInRef.current = false;
      setIsLoading(false);
    }
  };

  /**
   * The same thing, for someone who arrived by email link. Sign-in already
   * happened on the finish page, so this picks up from the Firebase user.
   */
  const handleEmailLinkSignIn = async (_email: string) => {
    setAuthError(null);
    setIsLoading(true);
    interactiveSignInRef.current = true;

    try {
      const user = auth.currentUser;
      if (!user || !user.email) {
        throw new Error('Sign-in did not complete. Please request a new link.');
      }

      await completeSignIn({
        email: user.email,
        displayName: user.displayName || '',
        photoURL: user.photoURL || '',
        uid: user.uid,
        getIdToken: () => user.getIdToken(),
        providerId: user.providerData[0]?.providerId || 'password',
        emailVerified: user.emailVerified,
      });
    } catch (e: any) {
      console.error('Email link sign-in error:', e);
      setAuthError(e.message || 'Sign-in failed. Please try again.');
      navigate('/login', { replace: true });
    } finally {
      interactiveSignInRef.current = false;
      setIsLoading(false);
    }
  };

  // Registration Handler
  const handleRegister = async (
    firstName: string,
    lastName: string,
    phone: string,
    gender: string,
    graduationYear: string,
    academicLevel: string,
    major: string,
    birthday: string,
    car_seats: number,
    subscribed: boolean,
    heard_about?: string
  ) => {
    setAuthError(null);

    // Get email from Firebase user (stored during Google sign-in)
    const firebaseUser = auth.currentUser;
    if (!firebaseUser || !firebaseUser.email) {
      setAuthError('No authenticated user found. Please sign in with Google first.');
      navigate('/login', { state: getAuthRedirectState() });
      return;
    }

    const email = firebaseUser.email;

    const photoURL = firebaseUser.photoURL;

    setIsLoading(true);
    try {
      const newUser: User = {
        id: 0, // Will be replaced by API response
        name: `${firstName} ${lastName}`,
        email,
        phone,
        interests: [],
        points: 0,
        friendIds: [],
        organizationIds: [],
        profile_image: photoURL || '',
        admin: false, // Default to false for new users
        gender: gender || undefined,
        graduationYear,
        academicLevel,
        major,
        birthday,
        car_seats, // Add car_seats from registration
        registration_date: api.formatRegistrationDate(), // Format: YYYY-MM-DDTHH:MM:SS
        carpool_waiver_signed: false,
        subscribed: true,
        heard_about
      };

      // API takes `name`, so we combine first and last, and include phone
      const responseUser = await api.registerUser({
        name: `${firstName} ${lastName}`,
        email,
        phone,
        profile_image: photoURL,
        gender: gender || null,
        graduation_year: graduationYear,
        academic_level: academicLevel,
        major,
        birthday,
        car_seats, // Include car_seats in the API call
        registration_date: api.formatRegistrationDate(), // Format: YYYY-MM-DDTHH:MM:SS
        carpool_waiver_signed: false,
        heard_about: heard_about
      });

      const finalNewUser = { ...newUser, ...responseUser };

      patchStudents((prev) => [...prev, finalNewUser]);
      setCurrentUser(finalNewUser);
      // Claim the post-sign-in redirect so the auth-state subscription doesn't
      // fire a second one and send the new user to the default page instead.
      postSignInRedirectRef.current = true;
      const redirectPath = getRedirectPath();
      navigate(redirectPath, { replace: true, state: null });
      setShowPostRegistrationSetup(true);
      // navigate(`/profile/${currentUser?.id}`) // Redirect to profile page after registration
    } catch (e: any) {
      setAuthError(e.message || 'Registration failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const closePopup = () => {
    setPopupMessage((prev) => ({ ...prev, isOpen: false }));
  };

  const showPopup = (
    title: string,
    message: string,
    type: 'success' | 'info' | 'warning' | 'error' = 'info',
    opportunityId?: number
  ) => {
    setPopupMessage({
      isOpen: true,
      title,
      message,
      type,
      opportunityId
    });
  };

  const handleLogout = () => {
    // Sign out from Firebase and clear app state
    (async () => {
      try {
        await signOut();
      } catch (e: any) {
        console.error('Error signing out:', e.message || e);
      }
      setCurrentUser(null);
      setAuthError(null);
      setAuthView('login');
      // Whatever they were headed for belongs to the session that just ended.
      clearIntendedPath();
      postSignInRedirectRef.current = false;
      lastLoadedUserId.current = null;
      navigate('/opportunities');
    })();
  };

  // Data Handlers
  const handleSignUp = useCallback(
    async (opportunityId: number) => {
      if (!currentUser) return;
      //console.log('handleSignUp called for opportunity:', opportunityId, 'user:', currentUser.id);
      // const isMultiOpp = allOpps?.some(
      // (opp) => 'opportunities' in opp && opp.id === opportunityId
      // );
      // if (isMultiOpp) {
      //   console.log('Skipping signup — this is a MultiOpp container, not an event.');
      //   return;
      // }
      try {
        // Check if opportunity is fully booked before attempting registration
        //console.log('Checking opportunity availability...');
        const availabilityCheck = await api.checkOpportunityAvailability(opportunityId);
        //console.log('Availability check result:', availabilityCheck);

        if (availabilityCheck.is_full) {
          // Show popup explaining the opportunity is full
          showPopup(
            'Opportunity Full',
            'This opportunity has recently filled up. We apologize for the inconvenience. Please check back later or look for other opportunities to get involved!',
            'warning'
          );

          // Refresh opportunities to get updated state from backend. The
          // invalidate does the fetching; this used to also call
          // getCurrentOpportunities directly and drop the result on the floor.
          await queryClient.invalidateQueries({ queryKey: ['opportunities'] });

          return; // Exit early, don't proceed with registration
        }

        // If not full, proceed with registration
        //console.log('Opportunity has available slots, proceeding with registration...');

        // Optimistically update local state immediately
        setSignups(prev => [...prev, { userId: currentUser.id, opportunityId }]);

        await api.registerForOpp({ user_id: currentUser.id, opportunity_id: opportunityId });
        //console.log('API registerForOpp successful');

        // Refresh opportunities to get updated involved_users from backend.
        await queryClient.invalidateQueries({ queryKey: ['opportunities'] });

        const opportunity = await api.getOpportunity(opportunityId);
        if (opportunity.allow_carpool) {
          setShowCarpoolPopup(opportunity.id);
        } else {
          // Show success popup
          showPopup(
            'Thank you for signing up!',
            'Thank you for signing up for this opportunity. The event host may reach out to you with further details (i.e. ride coordination). Otherwise, please arrive at the listed address at the designated time. Thank you for serving!\n\nInvite friends to serve with you!',
            'success',
            opportunityId
          );
        }

      } catch (e: any) {
        console.error('Error in handleSignUp:', e);
        // Revert local state on error
        setSignups(prev => prev.filter(s => !(s.userId === currentUser.id && s.opportunityId === opportunityId)));
        alert(`Error signing up: ${e.message}`);
      }
    }, [currentUser]);

  const handleUnSignUp = useCallback(
    async (opportunityId: number, opportunityDate?: string, opportunityTime?: string): Promise<boolean> => {
      if (!currentUser) return false;

      // Find the opportunity to check if user is host
      const opportunity = opportunities.find((opp) => opp.id === opportunityId);
      const isAdminOrHost =
        currentUser.admin || (opportunity && opportunity.host_id === currentUser.id);

      let confirmMessage =
        'Are you sure you want to unregister from this opportunity? If you unregister within 7 hours of the event, an email will be sent to the event organizer.';
      if (opportunityDate && opportunityTime && !isAdminOrHost) {
        const { canUnregister, hoursUntilEvent } = canUnregisterFromOpportunity(
          opportunityDate,
          opportunityTime
        );
        if (!canUnregister) {
          confirmMessage += `\n\nYou are within 7 hours of the scheduled start (${formatTimeUntilEvent(hoursUntilEvent)}). If this was a mistake, contact the event organizer after canceling.`;
        }
      }

      const confirmed = await requestUnregisterConfirm(
        'Unregister from this opportunity?',
        confirmMessage
      );
      if (!confirmed) {
        return false;
      }

      // Store original state for potential rollback
      const originalSignups = [...signups];

      // Optimistically update local state
      setSignups((prev) =>
        prev.filter((s) => !(s.userId === currentUser.id && s.opportunityId === opportunityId))
      );

      try {
        await api.unregisterForOpp({
          user_id: currentUser.id,
          opportunity_id: opportunityId,
          opportunityDate,
          opportunityTime,
          isAdminOrHost,
        });

        // Refresh opportunities to get updated involved_users from backend
        // const updatedOpps = await api.getCurrentOpportunities();
        // setOpportunities(updatedOpps);
        await queryClient.invalidateQueries({ queryKey: ['opportunities'] });
        return true;
      } catch (e: any) {
        console.error('Error in handleUnSignUp:', e);
        // Revert local state on error
        setSignups(originalSignups);
        alert(`Error un-registering: ${e.message}`);
        return false;
      }
    },
    [currentUser, opportunities, signups, queryClient, requestUnregisterConfirm]
  );

  const currentUserSignupsSet = useMemo(() => {
    if (!currentUser) return new Set<number>();

    const userSignups = new Set<number>();

    // First, check local signups state (immediate updates)
    signups.forEach((signup) => {
      if (signup.userId === currentUser.id) {
        userSignups.add(signup.opportunityId);
      }
    });

    // Then, check backend data (opportunities.involved_users) for any additional signups
    opportunities.forEach((opp) => {
      // Check if user is in involved_users and registered
      const isRegistered = opp.involved_users?.some(
        (user) => user.id === currentUser.id && user.registered === true
      );

      if (isRegistered) {
        userSignups.add(opp.id);
      }
    });

    return userSignups;
  }, [currentUser, opportunities, signups]);

  const shareOpportunity = async (opportunityId: number) => {
    const inviteLink = `${window.location.origin}/opportunities/${opportunityId}`;
    const message =
      `Join me in volunteering with CampusCares!\n\nI just signed up for this opportunity and thought you might want to come serve with me.\n\nSign up here:
      ${inviteLink}`;

    try {
      if (navigator.share) {
        await navigator.share({
          title: "Serve with me on CampusCares!",
          text: message,
          // url: inviteLink
        });
      } else {
        await navigator.clipboard.writeText(inviteLink);
        alert("Invite link copied!");
      }
    } catch (err) {
      console.error("Share failed:", err);
    }
  };

  // New friend management system using backend endpoints

  const pendingRequestCount = useMemo(() => {
    if (!currentUser || !friendshipsData) return 0;
    return friendshipsData.users.filter((user) => user.friendship_status === 'received').length;
  }, [currentUser, friendshipsData]);

  /**
   * Pulls the friendship list again after it has been changed.
   *
   * The initial fetch is the `['friendships', id]` query above; this just
   * invalidates it, so the two can't race or disagree.
   */
  const loadUserFriendships = useCallback(
    async (userId: number) => {
      await queryClient.invalidateQueries({ queryKey: ['friendships', userId] });
    },
    [queryClient]
  );

  // Send friend request
  const handleSendFriendRequest = async (friendId: number) => {
    if (!currentUser || friendId === currentUser.id) return;
    try {
      await api.sendFriendRequest(currentUser.id, friendId);

      // Show success message
      // Read from the cache rather than requiring the list: it is only loaded
      // on the pages that need it, and this alert isn't worth a fetch.
      const name = queryClient
        .getQueryData<User[]>(USERS_MINIMAL_KEY)
        ?.find((u) => u.id === friendId)?.name;
      alert(name ? `Friend request sent to ${name}!` : 'Friend request sent!');

      // Refresh friendships to get the real data from backend
      await loadUserFriendships(currentUser.id);
    } catch (e: any) {
      alert(`Error sending friend request: ${e.message}`);
    }
  };

  // Accept friend request
  const handleAcceptFriendRequest = async (otherUserId: number) => {
    if (!currentUser) return;
    try {
      // Get the friendship ID first
      const friendshipId = await api.getFriendshipId(currentUser.id, otherUserId);
      if (!friendshipId) {
        alert('Could not find friendship to accept');
        return;
      }

      await api.acceptFriendRequest(friendshipId);

      alert('Friend request accepted!');

      // Refresh friendships to get the real data from backend
      await loadUserFriendships(currentUser.id);
    } catch (e: any) {
      alert(`Error accepting friend request: ${e.message}`);
    }
  };

  // Reject friend request
  const handleRejectFriendRequest = async (otherUserId: number) => {
    if (!currentUser) return;
    try {
      // Get the friendship ID first
      const friendshipId = await api.getFriendshipId(currentUser.id, otherUserId);
      if (!friendshipId) {
        alert('Could not find friendship to reject');
        return;
      }

      await api.rejectFriendRequest(friendshipId);

      alert('Friend request rejected.');

      // Refresh friendships to get the real data from backend
      await loadUserFriendships(currentUser.id);
    } catch (e: any) {
      alert(`Error rejecting friend request: ${e.message}`);
    }
  };

  // Remove friend
  const handleRemoveFriend = async (friendId: number) => {
    if (!currentUser) return;
    try {
      await api.removeFriend(currentUser.id, friendId);

      alert('Friend removed successfully.');

      // Refresh friendships to get the real data from backend
      await loadUserFriendships(currentUser.id);
    } catch (e: any) {
      alert(`Error removing friend: ${e.message}`);
    }
  };

  // Check friendship status with another user
  const checkFriendshipStatus = async (otherUserId: number): Promise<FriendshipStatus> => {
    if (!currentUser || !friendshipsData) return 'add';

    // Find the user in friendships data
    const userData = friendshipsData.users.find((user) => user.user_id === otherUserId);

    if (userData) {
      return userData.friendship_status;
    }

    return 'add';
  };

  // The accepted-friendships fetch is the `['acceptedFriendships', id]` query
  // above; `userFriends` comes from there.
  const getUserFriends = userFriends;

  // Get friends for any user (for viewing other profiles)
  const getFriendsForUser = useCallback(async (userId: number): Promise<User[]> => {
    //console.log('Getting friends for user:', userId);

    try {
      const friends = await api.getAcceptedFriendships(userId);
      //console.log('Friends response from API:', friends);
      return friends;
    } catch (error) {
      console.error('Error fetching friends for user:', error);
      return [];
    }
  }, []);

  // Get pending friend requests received by current user
  const getPendingRequestsReceived = useMemo(() => {
    if (!currentUser || !friendshipsData) return [];
    return friendshipsData.users.filter((user) => user.friendship_status === 'received');
  }, [friendshipsData, currentUser]);

  // Get pending friend requests sent by current user
  const getPendingRequestsSent = useMemo(() => {
    if (!currentUser || !friendshipsData) return [];
    return friendshipsData.users.filter((user) => user.friendship_status === 'sent');
  }, [friendshipsData, currentUser]);

  const handleRequestResponse = (requestId: number, response: 'accepted' | 'declined') => {
    if (!currentUser) return;

    if (response === 'accepted') {
      handleAcceptFriendRequest(requestId);
    } else {
      handleRejectFriendRequest(requestId);
    }
  };

  // Function to refresh user data (including points) from backend
  const refreshUserData = async (userId: number) => {
    try {
      const updatedUser = await api.getUser(userId);
      patchStudents((prev) => prev.map((s) => (s.id === userId ? updatedUser : s)));
      if (currentUser && currentUser.id === userId) {
        setCurrentUser(updatedUser);
      }
    } catch (e: any) {
      console.error('Error refreshing user data:', e.message);
    }
  };

  const updateUserProfile = useCallback(
    async (userData: Partial<User>) => {
      //console.log('🔄 App: updateUserProfile called with:', userData);
      if (!currentUser) {
        //console.log('🔄 App: No currentUser, returning early');
        return;
      }
      try {
        // Prepare the complete user data for the API
        const completeUserData = {
          name: currentUser.name,
          email: currentUser.email,
          phone: currentUser.phone || '',
          interests: currentUser.interests,
          ...userData, // Override with the new data
        };

        //console.log('🔄 App: Complete user data being sent to backend:', completeUserData);

        const updatedUser = await api.updateUser(currentUser.id, completeUserData);
        const finalUser = { ...currentUser, ...updatedUser };
        setCurrentUser(finalUser);
        patchStudents((prev) => prev.map((s) => (s.id === currentUser.id ? finalUser : s)));
      } catch (e: any) {
        alert(`Error updating profile: ${e.message}`);
      }
    },
    [currentUser]
  );

  const updateInterests = useCallback(
    (interests: string[]) => updateUserProfile({ interests }),
    [updateUserProfile]
  );
  const updateProfilePicture = useCallback(
    async (file: File) => {
      if (!currentUser) return;

      try {
        //console.log('Starting profile picture upload for file:', file.name, file.size, file.type);

        // First upload the file to get the S3 URL
        const imageUrl = await api.uploadProfilePicture(file);
        //console.log('Upload successful, got S3 URL:', imageUrl);

        // Immediately update frontend state with the new image URL
        const updatedUser = {
          ...currentUser,
          profile_image: imageUrl,
          profilePictureUrl: imageUrl,
          // Add a timestamp to force React to detect the change
          _lastUpdate: Date.now(),
        };
        //console.log('Updating profile picture - before:', currentUser.profile_image);
        //console.log('Updating profile picture - after:', updatedUser.profile_image);
        setCurrentUser(updatedUser);
        patchStudents((prev) => prev.map((s) => (s.id === currentUser.id ? updatedUser : s)));

        // Then update the backend (in background)
        //console.log('Updating backend with image URL:', imageUrl);
        await updateUserProfile({ profile_image: imageUrl });
        //console.log('Backend update successful');

        // Show success message
        showPopup(
          'Profile Picture Updated!',
          'Your profile picture has been successfully updated! To see changes, reload the page.',
          'success'
        );
      } catch (error: any) {
        console.error('Error updating profile picture:', error);
        alert(`Error updating profile picture: ${error.message}`);

        // Revert frontend state if backend update failed
        if (currentUser) {
          setCurrentUser(currentUser);
          patchStudents((prev) => prev.map((s) => (s.id === currentUser.id ? currentUser : s)));
        }
      }
    },
    [currentUser, updateUserProfile]
  );

  const userOrgs = useMemo(() => {
    if (!currentUser) return [];
    return organizations.filter(
      (g) => currentUser.organizationIds && currentUser.organizationIds.includes(g.id)
    );
  }, [currentUser, organizations]);

  const joinOrg = useCallback(
    async (orgId: number) => {
      if (orgId === 15 && !currentUser?.admin) {
        alert('CampusCares organization is only joinable to team members.');
        return;
      }
      if (
        !currentUser ||
        !currentUser.organizationIds ||
        currentUser.organizationIds.includes(orgId)
      )
        return;

      // Get organization name for feedback
      const org = organizations.find((o) => o.id === orgId);
      const orgName = org?.name || 'this organization';

      try {
        // Make API call to register for organization
        await api.registerForOrg({
          user_id: currentUser.id,
          organization_id: orgId,
        });

        // Refresh current user data to get updated organizations
        const updatedUser = await api.getUser(currentUser.id);
        setCurrentUser(updatedUser);
        patchStudents((prev) => prev.map((s) => (s.id === currentUser.id ? updatedUser : s)));

        alert(`Successfully joined ${orgName}!`);
      } catch (e: any) {
        alert(`Error joining organization: ${e.message}`);
      }
    },
    [currentUser, organizations]
  );
  /**
   * Joins an org for the invite-link flow.
   *
   * `joinOrg` announces itself with alerts, which would interrupt the automatic
   * hand-off to the opportunity, so this reports success by return value and
   * lets the invite page show its own status.
   */
  const joinOrgViaInvite = useCallback(
    async (orgId: number): Promise<boolean> => {
      if (!currentUser) return false;
      if ((currentUser.organizationIds ?? []).includes(orgId)) return true;

      try {
        await api.registerForOrg({ user_id: currentUser.id, organization_id: orgId });
        const updatedUser = await api.getUser(currentUser.id);
        setCurrentUser(updatedUser);
        patchStudents((prev) => prev.map((s) => (s.id === currentUser.id ? updatedUser : s)));
        return true;
      } catch (e: any) {
        console.error('Invite join failed:', e?.message || e);
        return false;
      }
    },
    [currentUser]
  );

  const leaveOrg = useCallback(
    async (orgId: number) => {
      if (
        !currentUser ||
        !currentUser.organizationIds ||
        !currentUser.organizationIds.includes(orgId)
      )
        return;

      // Get organization name for confirmation
      const org = organizations.find((o) => o.id === orgId);
      const orgName = org?.name || 'this organization';

      // Show confirmation popup
      const confirmed = window.confirm(`Are you sure you want to leave ${orgName}?`);

      if (!confirmed) return;

      try {
        // Make API call to unregister from organization using the new endpoint
        await api.unregisterFromOrg({
          user_id: currentUser.id,
          organization_id: orgId,
        });

        // Refresh current user data to get updated organizations
        const updatedUser = await api.getUser(currentUser.id);
        setCurrentUser(updatedUser);
        patchStudents((prev) => prev.map((s) => (s.id === currentUser.id ? updatedUser : s)));

        alert(`Successfully left ${orgName}.`);
      } catch (e: any) {
        alert(`Error leaving organization: ${e.message}`);
      }
    },
    [currentUser, organizations]
  );

  const createOrg = async (orgName: string, type: OrganizationType, description?: string) => {
    if (!currentUser) return;
    try {
      // API takes `host_user_id` and `date_created`
      const newOrg = await api.createOrg({
        name: orgName,
        type,
        description,
        host_user_id: currentUser.id,
        date_created: api.formatRegistrationDate(), // Add current date/time in YYYY-MM-DDTHH:MM:SS format
      });

      // Refresh the organizations list from backend to get the most current approved organizations
      await refreshOrganizations();

      // Try to join the organization (this might fail if it's not approved yet)
      try {
        await joinOrg(newOrg.id);
      } catch (joinError) {
        // console.log('Could not auto-join organization (likely not approved yet):', joinError);
      }

      // Show success popup
      // showPopup(
      //   'Organization Created Successfully!',
      //   'Admins will verify your organization shortly. Once approved, you will be able to post events and opportunities.',
      //   'success'
      // );
    } catch (e: any) {
      alert(`Error creating organization: ${e.message}`);
    }
  };

  // Function to refresh organizations from backend
  const refreshOrganizations = async () => {
    await queryClient.invalidateQueries({ queryKey: ORGANIZATIONS_KEY });
  };

  /*
   * The only thing worth blocking the whole app for is not yet knowing whether
   * anyone is signed in — until that resolves there is no way to tell whether
   * to render the app or the sign-in page.
   *
   * `isLoading` used to be part of this condition, which meant the full-screen
   * spinner also covered loading the app's data, and reappeared mid-session
   * every time an unrelated handler set the flag. Now the shell renders as soon
   * as the user is known and each page shows its own loading state while its
   * queries settle.
   */
  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-start justify-center pt-20">
        <Zoomies
          size="80"
          stroke="5"
          bgOpacity="0.1"
          speed="2"
          color="#B31B1B"
        />
      </div>
    );
  }

  return (
    <>
      {currentUser ? (
        <AppRouter
          currentUser={currentUser}
          setCurrentUser={setCurrentUser}
          setAllOpps={setAllOpps}
          allOpps={allOpps}
          allTimeMyOpps={allTimeMyOpps}
          setAllTimeMyOpps={setAllTimeMyOpps}
          isLoading={isLoading}
          appError={appError}
          pendingRequestCount={pendingRequestCount}
          handleLogout={handleLogout}
          opportunities={opportunities}
          oppsLoading={oppsLoading}
          multiopp={multiopps}
          feedOrder={feedOrder}
          invisibleMultioppIds={invisibleMultioppIds}
          // setOpportunities={setOpportunities}
          signups={signups}
          organizations={organizations}
          setOrganizations={setOrganizations}
          joinOrg={joinOrg}
          joinOrgViaInvite={joinOrgViaInvite}
          leaveOrg={leaveOrg}
          handleSendFriendRequest={handleSendFriendRequest}
          handleSignUp={handleSignUp}
          handleUnSignUp={handleUnSignUp}
          currentUserSignupsSet={currentUserSignupsSet}
          handleAcceptFriendRequest={handleAcceptFriendRequest}
          handleRejectFriendRequest={handleRejectFriendRequest}
          checkFriendshipStatus={checkFriendshipStatus}
          friendshipsData={friendshipsData}
          updateInterests={updateInterests}
          updateProfilePicture={updateProfilePicture}
          handleRemoveFriend={handleRemoveFriend}
          getFriendsForUser={getFriendsForUser}
          handleRequestResponse={handleRequestResponse}
          createOrg={createOrg}
          popupMessage={popupMessage}
          closePopup={closePopup}
          showCarpoolPopup={showCarpoolPopup}
          setShowCarpoolPopup={setShowCarpoolPopup}
          showPopup={showPopup}
        />
      ) : (
        <AuthFlow
          handleEmailLinkSignIn={handleEmailLinkSignIn}
          handleGoogleSignIn={handleGoogleSignIn}
          handleRegister={handleRegister}
          authError={authError}
          isLoading={isLoading}
          setCurrentUser={setCurrentUser}
          multiopp={multiopps}
          opportunities={opportunities}
          oppsLoading={oppsLoading}
          organizations={organizations}
        />
      )}

      <PopupMessage
        isOpen={popupMessage.isOpen}
        onClose={closePopup}
        title={popupMessage.title}
        message={popupMessage.message}
        type={popupMessage.type}
        opportunityId={popupMessage.opportunityId}
        onInvite={shareOpportunity}
      />

      <ConfirmDialog
        isOpen={!!unregisterConfirm}
        title={unregisterConfirm?.title ?? ''}
        message={unregisterConfirm?.message ?? ''}
        confirmLabel="Unregister"
        cancelLabel="Cancel"
        onConfirm={() => resolveUnregisterConfirm(true)}
        onCancel={() => resolveUnregisterConfirm(false)}
      />
    </>
  );
};

export default AppContent;
