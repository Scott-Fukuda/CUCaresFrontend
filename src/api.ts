import { AdminDonationsPage, Announcement, Donation, DonationConfig, DonationStatus, User, MinimalUser, Opportunity, Organization, SignUp, Car, Friendship, FriendshipStatus, FriendshipsResponse, MiniOpp, MultiOpp, Waiver, Ride, FeedOrderItem, FeedOrderResponse } from './types';
import { auth, signOut as firebaseSignOut } from './firebase-config';
import { canUnregisterFromOpportunity } from './utils/timeUtils';
import { subscribe } from 'diagnostics_channel';

// Helper function to get profile picture URL
// Returns a generic silhouette when no profile image is available
export const getProfilePictureUrl = (profile_image?: string | null, google_photo?: string | null): string => {
  if (profile_image) {
    return profile_image;
  }
  if (google_photo) {
    return google_photo;
  }
  // Return a generic silhouette SVG
  return "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%236B7280'%3E%3Ccircle cx='12' cy='12' r='12' fill='white'/%3E%3Cpath d='M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z'/%3E%3C/svg%3E";
};

// Helper function to format registration date for backend API
// Returns format: YYYY-MM-DDTHH:MM:SS (without timezone and milliseconds)
export const formatRegistrationDate = (date: Date = new Date()): string => {
  return date.toISOString().slice(0, 19);
};

// A helper for making Acucaresbackend.onrender.comPI requests.

const ENDPOINT_URL = import.meta.env.VITE_ENDPOINT_URL;

/** What the user is told once a fresh token has been tried and still failed. */
export const EXPIRED_SESSION_MESSAGE = 'Please refresh this page.';

/**
 * An API failure that still knows its HTTP status.
 *
 * `request` used to collapse every failure into `new Error(body.message)`,
 * which threw away the status — so nothing downstream could tell a 401 from a
 * 500, and an expired token surfaced to the user as whatever wording the
 * backend happened to use ("Please provide a valid Firebase ID token").
 */
export class ApiError extends Error {
  readonly status: number;
  readonly body: any;

  constructor(message: string, status: number, body: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

/**
 * Waits for Firebase to finish restoring the session from storage.
 *
 * `auth.currentUser` is null for the first moments after a page load, and an
 * authenticated request firing in that window used to go out with no
 * Authorization header at all and come back 401.
 */
const waitForFirebaseAuth = async (): Promise<void> => {
  try {
    const ready = (auth as any).authStateReady;
    if (typeof ready === 'function') await ready.call(auth);
  } catch (error) {
    console.warn('Waiting for Firebase auth failed:', error);
  }
};

// Helper to get Firebase token
const getFirebaseToken = async (forceRefresh = false): Promise<string | null> => {
  try {
    // Don't give up just because the session hasn't been restored yet.
    if (!auth.currentUser) await waitForFirebaseAuth();

    const currentUser = auth.currentUser;
    if (currentUser) {
      // `forceRefresh` asks Firebase for a new token rather than the cached
      // one, which is what reloading the page used to accomplish by hand.
      return await currentUser.getIdToken(forceRefresh);
    }
    console.warn('No Firebase user found');
  } catch (error) {
    console.warn('Failed to get Firebase token:', error);
  }
  return null;
};

const request = async (endpoint: string, options: RequestInit = {}) => {
  const { headers, ...restOptions } = options;
  const url = `${ENDPOINT_URL}/api${endpoint}`;

  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...headers,
    },
    mode: 'cors',
    credentials: 'omit',
    ...restOptions,
  });

  if (!res.ok) {
    const errorInfo = await res.json().catch(() => ({ message: res.statusText }));
    console.error('API error:', errorInfo);
    throw new ApiError(errorInfo.message || 'An API error occurred', res.status, errorInfo);
  }

  // For DELETE requests or other methods that might not return a body
  const contentType = res.headers.get('content-type');
  if (contentType && contentType.indexOf('application/json') !== -1) {
    try {
      return await res.json();
    } catch (e) {
      console.error('Error parsing JSON response:', e);
      return {};
    }
  }
  return {}; // Return empty object if no JSON body
};

// Authenticated request helper that includes Firebase token
/**
 * Ends a session the backend will no longer accept.
 *
 * Firebase still believes the user is signed in — it is the backend that has
 * rejected them — so without this they would sit on a page whose every request
 * fails, with no indication that signing in again is what's needed.
 */
const signOutStaleSession = async (): Promise<void> => {
  try {
    await firebaseSignOut();
  } catch (error) {
    console.warn('Could not sign out the stale session:', error);
  }
};

/**
 * Makes a request as the signed-in user, renewing the token if it is refused.
 *
 * Every authenticated endpoint goes through here, and a 401 used to surface to
 * the user as whatever the backend put in `message` — for a missing or expired
 * token that reads "Please provide a valid Firebase ID token", which tells them
 * nothing they can act on. A 401 means the request was rejected before it did
 * anything, so retrying it is safe even for a POST.
 */
const authenticatedRequest = async (endpoint: string, options: RequestInit = {}) => {
  const { headers, ...restOptions } = options;

  // What the most recent attempt actually carried. A 401 means something very
  // different depending on these, and the retry path below cannot tell the
  // cases apart without them:
  //   token, refused        -> the session is genuinely over
  //   no token, but a user  -> Firebase refused to mint one (revoked/disabled)
  //   no token, no user     -> nobody is signed in; the 401 is correct
  let sentWithToken = false;
  let hadFirebaseUser = false;

  const send = async (forceRefresh: boolean) => {
    const token = await getFirebaseToken(forceRefresh);
    sentWithToken = Boolean(token);
    hadFirebaseUser = Boolean(auth.currentUser);

    const authHeaders: Record<string, string> = {};
    if (token) {
      authHeaders['Authorization'] = `Bearer ${token}`;
    } else {
      console.warn('No Firebase token available for authenticated request:', endpoint);
    }

    return request(endpoint, {
      ...restOptions,
      headers: {
        ...authHeaders,
        ...headers,
      },
    });
  };

  try {
    return await send(false);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;

    try {
      return await send(true);
    } catch (retryError) {
      if (!(retryError instanceof ApiError) || retryError.status !== 401) throw retryError;

      /*
       * Nobody was signed in, so the request went out with no Authorization
       * header at all and the backend was right to refuse it. That is not a
       * session going stale, and treating it as one did real damage: it fired
       * on every signed-out page load (the org list is the only thing the
       * explore page fetches that still requires auth), and the sign-out below
       * then raced the popup sign-in that was in flight -- so arriving at the
       * app for the first time showed "please refresh this page" until the
       * visitor did exactly that.
       */
      if (!sentWithToken && !hadFirebaseUser) throw retryError;

      /*
       * No token, but Firebase still holds a user: it refused to mint one,
       * which is what a revoked, disabled or deleted account looks like from
       * here. That is a dead session rather than an anonymous request, so it
       * takes the sign-out below -- otherwise the user sits in a signed-in
       * looking app where every request fails.
       */

      // A freshly minted token was refused too, so the session really is over.
      // Signing out lets the auth subscription in AppContent put them on the
      // sign-in page, instead of leaving them on a page that cannot load.
      console.warn('Session rejected after refreshing the token:', endpoint);
      await signOutStaleSession();
      throw new ApiError(EXPIRED_SESSION_MESSAGE, 401, retryError.body);
    }
  }
};

// TEST LOGIN ENDPOINT
export const loginTest = async (userId: number) => {
  const response = await fetch(`${ENDPOINT_URL}/api/login-test/${userId}`, {
    method: "GET",
    credentials: "include"
  });

  if (!response.ok) {
    throw new Error("Failed to log in test user")
  }

  // console.log("Logged in test user!")
  return response;
}

// --- Users ---
// Get all users data - now requires authentication and returns full user data
export const getUsers = async (): Promise<User[]> => {
  const response = await authenticatedRequest('/users');
  const users = response.users || [];

  // Transform each user to match our User interface
  return users.map((user: any) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    profile_image: user.profile_image,
    photoURL: user.profile_image || null,
    interests: user.interests || [],
    friendIds: user.friends || [],
    organizationIds: (user.organizations || []).map((org: any) => org.id) || [],
    admin: user.admin || false,
    gender: user.gender,
    graduationYear: user.graduation_year,
    academicLevel: user.academic_level,
    major: user.major,
    birthday: user.birthday,
    points: user.points || 0,
    registration_date: user.registration_date,
    phone: user.phone,
    car_seats: user.car_seats || 0,
    bio: user.bio,
    carpool_waiver_signed: user.carpool_waiver_signed,
    subscribed: user.subscribed,
    heard_about: user.heard_about || ''
  }));
};

/**
 * Fetch minimal user data (for global state like allUsers/sharedStudents)
 */
/**
 * Splits a backend timestamp into the Eastern-time date and time the UI renders.
 *
 * An unparseable or missing `date` makes `toLocaleString` return the single
 * string "Invalid Date", so the old inline version of this — repeated at four
 * call sites — destructured `undefined` into `time`. Pages then called
 * `.split(':')` on it and took the whole app down, since nothing catches a
 * render error. Returning empty strings keeps the failure to one unreadable
 * date instead.
 */
export const splitEasternDateTime = (value: unknown): { date: string; time: string } => {
  // `new Date(null)` is the epoch rather than an invalid date, so a missing
  // timestamp would otherwise be displayed as 31 December 1969.
  if (value === null || value === undefined || value === '') return { date: '', time: '' };

  const dateObj = new Date(value as string);
  if (Number.isNaN(dateObj.getTime())) return { date: '', time: '' };

  const easternDateStr = dateObj.toLocaleString('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  // Format: "MM/DD/YYYY, HH:MM:SS"
  const [datePart, timePart] = easternDateStr.split(', ');
  const [month, day, year] = (datePart ?? '').split('/');
  return {
    date: year && month && day ? `${year}-${month}-${day}` : '',
    time: timePart ?? '',
  };
};

export const getUsersMinimal = async (): Promise<User[]> => {
  const response = await authenticatedRequest('/users/minimal');
  const users = response.users || [];

  return users.map((user: any) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    points: user.points || 0,
    profile_image: user.profile_image || null,
    organizationIds: user.organizationIds || [],
    admin: user.admin || false,
    car_seats: user.car_seats || 0,
    carpool_waiver_signed: user.carpool_waiver_signed,
    bio: user.bio || '',
    subscribed: user.subscribed,

    // These remain empty for minimal payloads
    interests: [],
    friendIds: [],
    gender: null,
    graduationYear: null,
    academicLevel: null,
    major: null,
    birthday: null,
    registration_date: null,
    heard_about: null
  }));
};


// Get user by email for login - new endpoint
export const getUserByEmail = async (email: string, token?: string): Promise<User | null> => {
  try {
    if (token) {
      const res = await fetch(`${ENDPOINT_URL}/api/users/email/${encodeURIComponent(email)}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        return null;
      }

      // Raw JSON used to be returned straight through here, so the signed-in
      // user was the one User in the app whose `friendIds` and
      // `organizationIds` were never populated.
      return mapUserResponse(await res.json());
    }

    // --- Fallback: no token provided ---
    // Here you can clear auth state if needed
    // Example: Firebase => await signOut(auth);
    // Example: Local => localStorage.removeItem('jwt');
    // Or just avoid sending Authorization header at all

    return null;
  } catch (error) {
    console.error('Error fetching user by email:', error);
    return null;
  }
};

// Get detailed user data for a specific user
/**
 * Turns a backend user payload into the shape the app uses.
 *
 * The backend sends `friends` and `organizations` (objects); the app wants
 * `friendIds` and `organizationIds`. Anything that returns a user has to go
 * through here — `getUserByEmail` used to skip it and hand back the raw JSON,
 * which left `currentUser.friendIds` undefined for the whole session.
 */
export const mapUserResponse = (response: any): User => ({
  id: response.id,
  name: response.name,
  email: response.email,
  profile_image: response.profile_image,
  interests: response.interests || [],
  // An empty array is truthy, so these have to test for presence rather than
  // fall through with `||` — otherwise a payload carrying `friends: []` would
  // never reach the `friendIds` spelling behind it.
  friendIds: Array.isArray(response.friends)
    ? response.friends
    : Array.isArray(response.friendIds)
      ? response.friendIds
      : [],
  organizationIds: Array.isArray(response.organizations)
    ? response.organizations.map((org: any) => org.id)
    : Array.isArray(response.organizationIds)
      ? response.organizationIds
      : [],
  admin: response.admin || false,
  bio: response.bio || '',
  gender: response.gender,
  graduationYear: response.graduation_year ?? response.graduationYear,
  academicLevel: response.academic_level ?? response.academicLevel,
  major: response.major,
  birthday: response.birthday,
  points: response.points || 0,
  registration_date: response.registration_date,
  phone: response.phone,
  car_seats: response.car_seats || 0,
  carpool_waiver_signed: response.carpool_waiver_signed || false,
  subscribed: response.subscribed,
  heard_about: response.heard_about || '',
});

export const getUser = async (id: number): Promise<User> =>
  mapUserResponse(await authenticatedRequest(`/users/${id}`));
export const updateUser = (id: number, data: object): Promise<User> => {

  return authenticatedRequest(`/users/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
};

/**
 * Grant or revoke admin access for a user. Admin-only.
 *
 * `admin` is deliberately not writable through PUT /api/users — a client must
 * not be able to promote itself — so this is the only path for it. The backend
 * also refuses to let an admin revoke their own access.
 */
export const setUserAdmin = (userId: number, admin: boolean): Promise<User> => {
  return authenticatedRequest(`/users/${userId}/admin`, {
    method: 'PUT',
    body: JSON.stringify({ admin }),
  });
};

export const updateSubscription = async (
  userId: number,
  subscribed: boolean
) => {
  return authenticatedRequest(`/users/${userId}`, {
    method: "PUT",
    body: JSON.stringify({ subscribed })
  });
};

export const uploadProfilePicture = async (file: File): Promise<string> => {
  const formData = new FormData();
  formData.append('file', file);

  const token = await getFirebaseToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${ENDPOINT_URL}/upload`, {
    method: 'POST',
    headers,
    body: formData,
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to upload profile picture: ${response.status} ${response.statusText}`);
  }

  const result = await response.json();
  return result.url; // Return the S3 URL
};
export const registerUser = async (data: object, token?: string): Promise<User> => {
  // If caller provides a Firebase ID token, use it directly so registration is authenticated
  if (token) {
    const res = await fetch(`${ENDPOINT_URL}/api/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
      mode: 'cors',
      credentials: 'omit',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(err.message || 'Failed to register user');
    }
    return res.json();
  }

  // Fallback: use existing authenticatedRequest (reads token from auth.currentUser)
  return authenticatedRequest('/users', {
    method: 'POST',
    body: JSON.stringify(data),
  }) as Promise<User>;
};

// Get all user emails - returns array of email strings
export const getUserEmails = async (): Promise<string[]> => {
  const response = await authenticatedRequest('/users/emails');
  // console.log('getUserEmails response:', response);
  // If the response is the array directly:
  return response || [];

  // OR if it's wrapped differently:
  // return response.emails || response || [];
};

// Get all subscribed user emails - returns array of email strings
export const getSubscribedUserEmails = async (): Promise<string[]> => {
  const response = await authenticatedRequest('/users/emails/subscribed');
  return response || [];
};

// --- Organizations (Groups) ---
export const getOrgs = async (): Promise<Organization[]> => {
  const response = await authenticatedRequest('/orgs');
  const orgs = response.organizations || [];

  // Transform backend data to match frontend expectations and define local state
  return orgs.map((org: any) => ({
    id: org.id,
    name: org.name,
    type: org.type || 'Other',
    description: org.description || '',
    approved: org.approved || false,
    host_user_id: org.host_user_id || null,
    member_count: org.member_count || 0,
    users: org.users || [], // Ensure users array exists
    // Add local state properties
    _lastUpdate: Date.now(), // Track when this org data was last updated
    _isLocal: false, // Mark as coming from backend
    _isJoined: false, // Will be set by parent component based on currentUser.organizationIds
  }));
};

export const getApprovedOrgs = async (): Promise<Organization[]> => {
  const response = await authenticatedRequest('/orgs/approved');
  const orgs = response.organizations || [];

  // Transform backend data to match frontend expectations and define local state
  return orgs.map((org: any) => ({
    id: org.id,
    name: org.name,
    type: org.type || 'Other',
    description: org.description || '',
    approved: org.approved || false,
    host_user_id: org.host_user_id || null,
    member_count: org.member_count || 0,
    users: org.users || [], // Ensure users array exists
    // Add local state properties
    _lastUpdate: Date.now(), // Track when this org data was last updated
    _isLocal: false, // Mark as coming from backend
    _isJoined: false, // Will be set by parent component based on currentUser.organizationIds
  }));
};

export const getOrg = (id: number): Promise<Organization> => authenticatedRequest(`/orgs/${id}`);
export const createOrg = (data: object): Promise<Organization> =>
  authenticatedRequest('/orgs', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const getUnapprovedOrgs = async (): Promise<Organization[]> => {
  const response = await authenticatedRequest('/orgs/unapproved');
  return response.organizations || [];
};

export const updateOrganization = (id: number, data: object): Promise<Organization> =>
  authenticatedRequest(`/orgs/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const deleteOrganization = (id: number): Promise<void> =>
  authenticatedRequest(`/orgs/${id}`, {
    method: 'DELETE',
  });

// --- Friend Management ---
export const getAllFriendships = (): Promise<Friendship[]> => authenticatedRequest('/friendships');

export const getUserFriends = async (userId: number): Promise<any> => {
  //console.log(`API: Fetching friends for user ${userId}`);
  const result = await authenticatedRequest(`/users/${userId}/friends`);
  //console.log(`API: Friends response:`, result);

  // The backend returns { count: number, friendships: [...] }
  if (result && Array.isArray(result.friendships)) {
    return result; // Return the full response structure
  }

  console.warn('Unexpected friends response structure:', result);
  return { count: 0, friendships: [] };
};

export const getUserFriendships = async (userId: number): Promise<FriendshipsResponse> => {
  //console.log(`API: Fetching friendships for user ${userId}`);
  const result = await authenticatedRequest(`/users/${userId}/friendships/all`);
  //console.log(`API: Friendships response:`, result);
  return result;
};

// Get friendship ID between two users
export const getFriendshipId = async (
  userId: number,
  otherUserId: number
): Promise<number | null> => {
  try {
    //console.log(`API: Getting friendship ID between user ${userId} and ${otherUserId}`);
    const result = await authenticatedRequest(`/users/${userId}/friendships/all`);

    // Find the friendship for the other user
    const userData = result.users?.find((user: any) => user.user_id === otherUserId);
    if (userData && userData.friendship_id) {
      // The friendship_id is now provided directly in the response
      return userData.friendship_id;
    }
    return null;
  } catch (error) {
    console.error(`API: Error getting friendship ID:`, error);
    return null;
  }
};

export const sendFriendRequest = (userId: number, friendId: number) =>
  authenticatedRequest(`/users/${userId}/friends`, {
    method: 'POST',
    body: JSON.stringify({ receiver_id: friendId }),
  });

export const acceptFriendRequest = (friendshipId: number) =>
  authenticatedRequest(`/friendships/${friendshipId}/accept`, {
    method: 'PUT',
  });

export const rejectFriendRequest = (friendshipId: number) =>
  authenticatedRequest(`/friendships/${friendshipId}/reject`, {
    method: 'PUT',
  });

export const removeFriend = (userId: number, friendId: number) =>
  authenticatedRequest(`/users/${userId}/friends/${friendId}`, {
    method: 'DELETE',
  });

export const checkFriendshipStatus = async (
  userId: number,
  friendId: number
): Promise<FriendshipStatus> => {
  //console.log(`API: Checking friendship status between user ${userId} and friend ${friendId}`);
  const result = await authenticatedRequest(`/users/${userId}/friends/check/${friendId}`);
  //console.log(`API: Friendship status response:`, result);
  return result;
};

// Get accepted friendships for a user
export const getAcceptedFriendships = async (userId: number): Promise<User[]> => {
  //console.log(`API: Fetching accepted friendships for user ${userId}`);
  try {
    const result = await authenticatedRequest(`/users/${userId}/friends`);
    //console.log(`API: Friends response:`, result);

    let friendsArray: any[] = [];
    if (Array.isArray(result)) {
      friendsArray = result;
    } else if (result && Array.isArray(result.friends)) {
      friendsArray = result.friends;
    } else if (result && Array.isArray(result.accepted_friendships)) {
      friendsArray = result.accepted_friendships;
    } else if (result && Array.isArray(result.data)) {
      friendsArray = result.data;
    } else if (result && result.users && Array.isArray(result.users)) {
      friendsArray = result.users;
    } else if (result && result.user && Array.isArray(result.user)) {
      friendsArray = result.user;
    }

    if (friendsArray.length >= 0) {
      // Process even empty arrays
      return friendsArray.map((friendship: any) => ({
        id: friendship.other_user_id || friendship.id || friendship.user_id,
        name: friendship.other_user_name || friendship.name || 'Unknown User',
        email: '', // Not provided in friendship response
        password: '', // Not provided in friendship response
        profile_image: friendship.other_user_profile_image || friendship.profile_image,
        interests: [], // Not provided in friendship response
        friendIds: [], // Not provided in friendship response
        organizationIds: [], // Not provided in friendship response
        graduationYear: '', // Not provided in friendship response
        academicLevel: '', // Not provided in friendship response
        major: '', // Not provided in friendship response
        birthday: '', // Not provided in friendship response
        points: 0, // Not provided in friendship response
        admin: false, // Not provided in friendship response
        car_seats: 0, // Not provided in friendship response
        registration_date: '', // Not provided in friendship response
        registered: false, // Not provided in friendship response
        attended: false, // Not provided in friendship response
        subscribed: false,
        heard_about: '', // Not provided in friendship response
      }));
    }
    console.warn('Unexpected friends response structure:', result);
    //console.log('Response type:', typeof result);
    //console.log('Response keys:', result ? Object.keys(result) : 'null/undefined');
    //console.log('Response structure:', JSON.stringify(result, null, 2));
    return [];
  } catch (error) {
    console.warn(`API: Friends endpoint not available yet: ${error}`);
    return [];
  }
};

// --- Organization Registration ---
export const registerForOrg = (data: { user_id: number; organization_id: number }) =>
  authenticatedRequest('/register-org', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const unregisterFromOrg = (data: { user_id: number; organization_id: number }) =>
  authenticatedRequest('/unregister-org', {
    method: 'POST',
    body: JSON.stringify(data),
  });

// --- Firebase Authentication ---

/**
 * Marks the failures that a freshly minted token can fix, so `resolveSignIn`
 * can retry instead of surfacing them. These strings are internal: the user
 * only ever sees the message `resolveSignIn` settles on.
 */
const STALE_TOKEN_PREFIX = 'auth/stale-token:';

export const verifyFirebaseToken = async (token: string) => {
  const response = await fetch(`${ENDPOINT_URL}/api/protected`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  });

  // Handle non-JSON responses (like HTML error pages)
  const contentType = response.headers.get('content-type');
  if (!contentType || !contentType.includes('application/json')) {
    throw new Error(
      `Server returned ${response.status}: ${response.statusText}. Expected JSON response.`
    );
  }

  const responseData = await response.json();

  if (response.ok && responseData.status === 'authenticated') {
    return { success: true, user: responseData.user };
  } else {
    // Handle error responses
    if (responseData.error === 'Authorization header is required') {
      throw new Error(`${STALE_TOKEN_PREFIX} no authorization header was sent`);
    } else if (responseData.error === 'Invalid token') {
      throw new Error(`${STALE_TOKEN_PREFIX} the token is invalid or expired`);
    } else {
      throw new Error(responseData.message || 'Authentication failed. Please try again.');
    }
  }
};

/**
 * What signing in resolved to, in one round trip instead of three.
 *
 * `verifyFirebaseToken`, `checkUserExists` and `getUserByEmail` used to run in
 * series, each waiting on the one before it, so the spinner lasted three times
 * the latency to the backend for no reason: none of the three needs the
 * previous one's answer to be *sent*, only to be interpreted. Firing them
 * together and sorting out the replies here costs one round trip.
 *
 * The requests all carry the same token, so an invalid one is rejected by the
 * backend on each of them independently — speculating on the other two can't
 * leak anything a valid token wouldn't already have been given.
 *
 * If the backend ever grows a single endpoint that answers
 * "is this token good, and who is it?", this is the one place to swap it in.
 */
export type SignInResolution =
  | { status: 'authenticated'; user: User }
  | { status: 'needs-registration' };

/**
 * Whether a failure is the kind a fresh token would fix.
 *
 * Both of these used to surface to the user as "Please refresh this page",
 * which worked only because reloading makes Firebase mint a new token. Asking
 * for one directly does the same thing without losing what they were doing.
 */
const isStaleTokenError = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return message.startsWith(STALE_TOKEN_PREFIX);
};

/**
 * Asks Firebase for a brand-new token instead of the cached one.
 *
 * Returns null when there is no signed-in user to mint one for, or when the
 * token that comes back is the one that just failed.
 */
const forceRefreshToken = async (previous: string): Promise<string | null> => {
  try {
    const fresh = await auth.currentUser?.getIdToken(true);
    return fresh && fresh !== previous ? fresh : null;
  } catch (error) {
    console.warn('Could not refresh the auth token:', error);
    return null;
  }
};

const attemptSignIn = async (
  email: string,
  token: string
): Promise<SignInResolution> => {
  const [verified, existence, fetchedUser] = await Promise.allSettled([
    verifyFirebaseToken(token),
    checkUserExists(email, token),
    getUserByEmail(email, token),
  ]);

  // The token is the gate: if it didn't check out, nothing else matters and the
  // caller gets the same rejection the serial version produced.
  if (verified.status === 'rejected') throw verified.reason;
  if (!verified.value?.success) throw new Error('Authentication failed. Please try again.');

  if (fetchedUser.status === 'fulfilled' && fetchedUser.value) {
    return { status: 'authenticated', user: fetchedUser.value };
  }

  // `getUserByEmail` swallows its failures and returns null, which is
  // indistinguishable from "no such user". When the existence check disagrees,
  // believe it and retry rather than sending an established user through
  // registration a second time.
  const exists = existence.status === 'fulfilled' && existence.value?.exists === true;
  if (exists) {
    const retried = await getUserByEmail(email, token);
    if (retried) return { status: 'authenticated', user: retried };
  }

  return { status: 'needs-registration' };
};

export const resolveSignIn = async (
  email: string,
  token: string
): Promise<SignInResolution> => {
  try {
    return await attemptSignIn(email, token);
  } catch (error) {
    if (!isStaleTokenError(error)) throw error;

    // One retry, with a token minted just now. If that fails too the session
    // is genuinely finished and the caller signs the user out, rather than
    // leaving them to work out that reloading would have helped.
    const fresh = await forceRefreshToken(token);
    if (!fresh) throw new Error(EXPIRED_SESSION_MESSAGE);

    try {
      return await attemptSignIn(email, fresh);
    } catch (retryError) {
      if (isStaleTokenError(retryError)) throw new Error(EXPIRED_SESSION_MESSAGE);
      throw retryError;
    }
  }
};

export const unregisterForOrg = (data: { user_id: number; organization_id: number }) =>
  request('/unregister-org', {
    method: 'POST',
    body: JSON.stringify(data),
  });

// --- Opportunities ---
export const getOpportunities = async (): Promise<Opportunity[]> => {
  try {
    const response = await authenticatedRequest('/opps');

    // Transform backend data to match frontend expectations
    const transformedOpportunities = (response.opportunities || []).map((opp: any) => {
      //console.log(`Processing opportunity ${opp.id} - ${opp.name}:`, opp);

      // Parse the UTC date string from backend
      const { date: dateOnly, time: timeOnly } = splitEasternDateTime(opp.date);

      // Transform involved_users from backend format to frontend User format
      const transformedInvolvedUsers = (opp.involved_users || []).map((involvedUser: any) => {
        //console.log('Transforming involved user:', involvedUser);

        const transformedUser = {
          id: involvedUser.id,
          name: involvedUser.user || 'Unknown User', // Use full name from backend
          email: involvedUser.email || '', // Now provided by backend
          phone: involvedUser.phone || '',
          profile_image: involvedUser.profile_image,
          interests: [],
          friendIds: [],
          organizationIds: [],
          // Add attendance info if needed
          attended: involvedUser.attended,
          registered: involvedUser.registered,
        };

        return transformedUser;
      });

      // Use image URL directly from backend (full URLs like "https://imgur.com/a/y0f0Geb")
      const resolvedImageUrl =
        opp.image_url ||
        opp.image ||
        opp.imageUrl ||
        'https://campus-cares.s3.us-east-2.amazonaws.com';

      return {
        id: opp.id,
        name: opp.name, // Use name directly from backend
        nonprofit: opp.nonprofit || null, // Use nonprofit from backend, can be null
        description: opp.description || '',
        date: dateOnly,
        time: timeOnly,
        duration: opp.duration,
        total_slots: opp.total_slots || 10, // Use total_slots from backend
        imageUrl: resolvedImageUrl,
        points: opp.duration || 0, // 1 minute = 1 point
        cause: opp.cause || opp.cause ? [opp.cause] : [], // Handle both array and single cause
        isPrivate: false, // Default
        host_id: opp.host_user_id || opp.host_org_id, // Include host_id from backend
        host_org_id: opp.host_org_id, // Include host organization ID
        host_org_name: opp.host_org_name, // Include host organization name
        involved_users: transformedInvolvedUsers, // Include transformed involved_users
        address: opp.address || '', // Address is now required
        approved: opp.approved !== undefined ? opp.approved : true, // Default to true if not specified
        attendance_marked: opp.attendance_marked !== undefined ? opp.attendance_marked : false,
        visibility: opp.visibility !== undefined ? opp.visibility : [],
        comments: opp.comments !== undefined ? opp.comments : [],
        qualifications: opp.qualifications !== undefined ? opp.qualifications : [],
        causes: opp.causes !== undefined ? opp.causes : [],
        tags: opp.tags !== undefined ? opp.tags : [],
        redirect_url: opp.redirect_url !== undefined ? opp.redirect_url : null,
        multiopp: opp.multiopp || null,
        multiopp_id: opp.multiopp_id || null,
        allow_carpool: opp.allow_carpool,
        carpool_id: opp.carpool_id !== undefined ? opp.carpool_id : null
      };
    });

    return transformedOpportunities;
  } catch (error) {
    console.error('Error fetching opportunities:', error);
    throw error;
  }
};

export const getCurrentOpportunities = async (): Promise<Opportunity[]> => {
  try {
    const response = await authenticatedRequest('/opps/current');
    //console.log('getOpportunities raw response:', response);

    // Transform backend data to match frontend expectations
    const transformedOpportunities = (response.opportunities || []).map((opp: any) => {
      //console.log(`Processing opportunity ${opp.id} - ${opp.name}:`, opp);

      // Parse the UTC date string from backend
      const { date: dateOnly, time: timeOnly } = splitEasternDateTime(opp.date);

      // Transform involved_users from backend format to frontend User format
      const transformedInvolvedUsers = (opp.involved_users || []).map((involvedUser: any) => {
        //console.log('Transforming involved user:', involvedUser);

        const transformedUser = {
          id: involvedUser.id,
          name: involvedUser.user || 'Unknown User', // Use full name from backend
          email: involvedUser.email || '', // Now provided by backend
          phone: involvedUser.phone || '',
          profile_image: involvedUser.profile_image,
          interests: [],
          friendIds: [],
          organizationIds: [],
          // Add attendance info if needed
          attended: involvedUser.attended,
          registered: involvedUser.registered,
        };

        return transformedUser;
      });

      // Use image URL directly from backend (full URLs like "https://imgur.com/a/y0f0Geb")
      const resolvedImageUrl =
        opp.image_url ||
        opp.image ||
        opp.imageUrl ||
        'https://campus-cares.s3.us-east-2.amazonaws.com';

      return {
        id: opp.id,
        name: opp.name, // Use name directly from backend
        nonprofit: opp.nonprofit || null, // Use nonprofit from backend, can be null
        description: opp.description || '',
        date: dateOnly,
        time: timeOnly,
        duration: opp.duration,
        total_slots: opp.total_slots || 10, // Use total_slots from backend
        imageUrl: resolvedImageUrl,
        points: opp.duration || 0, // 1 minute = 1 point
        cause: opp.cause || opp.cause ? [opp.cause] : [], // Handle both array and single cause
        isPrivate: false, // Default
        host_id: opp.host_user_id || opp.host_org_id, // Include host_id from backend
        host_org_id: opp.host_org_id, // Include host organization ID
        host_org_name: opp.host_org_name, // Include host organization name
        involved_users: transformedInvolvedUsers, // Include transformed involved_users
        address: opp.address || '', // Address is now required
        approved: opp.approved !== undefined ? opp.approved : true, // Default to true if not specified
        attendance_marked: opp.attendance_marked !== undefined ? opp.attendance_marked : false,
        visibility: opp.visibility !== undefined ? opp.visibility : [],
        comments: opp.comments !== undefined ? opp.comments : [],
        qualifications: opp.qualifications !== undefined ? opp.qualifications : [],
        causes: opp.causes !== undefined ? opp.causes : [],
        tags: opp.tags !== undefined ? opp.tags : [],
        redirect_url: opp.redirect_url !== undefined ? opp.redirect_url : null,
        multiopp: opp.multiopp || null,
        multiopp_id: opp.multiopp_id || null,
        allow_carpool: opp.allow_carpool,
        carpool_id: opp.carpool_id !== undefined ? opp.carpool_id : null
      };
    });

    return transformedOpportunities;
  } catch (error) {
    console.error('Error fetching opportunities:', error);
    throw error;
  }
};

export const getOpportunity = async (id: number): Promise<Opportunity> => {
  try {
    const opp = await authenticatedRequest(`/opps/${id}`);

    // --- Parse date & time ---
    const { date: dateOnly, time: timeOnly } = splitEasternDateTime(opp.date);

    // --- Transform involved users ---
    const transformedInvolvedUsers = (opp.involved_users || []).map((involvedUser: any) => ({
      id: involvedUser.id,
      name: involvedUser.user || 'Unknown User',
      email: involvedUser.email || '',
      phone: involvedUser.phone || '',
      profile_image: involvedUser.profile_image,
      interests: [],
      friendIds: [],
      organizationIds: [],
      attended: involvedUser.attended,
      registered: involvedUser.registered,
    }));

    // --- Resolve image ---
    const resolvedImageUrl =
      opp.image_url || opp.image || opp.imageUrl || 'https://campus-cares.s3.us-east-2.amazonaws.com';

    // --- Build unified Opportunity object ---
    const transformedOpp: Opportunity = {
      id: opp.id,
      name: opp.name,
      nonprofit: opp.nonprofit || null,
      description: opp.description || '',
      date: dateOnly,
      time: timeOnly,
      duration: opp.duration,
      total_slots: opp.total_slots || 10,
      imageUrl: resolvedImageUrl,
      points: opp.duration || 0, // 1 minute = 1 point
      isPrivate: false,
      host_id: opp.host_user_id || opp.host_org_id,
      host_org_id: opp.host_org_id,
      host_org_name: opp.host_org_name,
      involved_users: transformedInvolvedUsers,
      address: opp.address || '',
      approved: opp.approved !== undefined ? opp.approved : true,
      attendance_marked: opp.attendance_marked !== undefined ? opp.attendance_marked : false,
      visibility: opp.visibility !== undefined ? opp.visibility : [],
      comments: opp.comments !== undefined ? opp.comments : [],
      qualifications: opp.qualifications !== undefined ? opp.qualifications : [],
      causes: opp.causes !== undefined ? opp.causes : [],
      tags: opp.tags !== undefined ? opp.tags : [],
      redirect_url: opp.redirect_url !== undefined ? opp.redirect_url : null,
      multiopp: opp.multiopp || null,
      multiopp_id: opp.multiopp_id || null,
      allow_carpool: opp.allow_carpool,
      carpool_id: opp.carpool_id !== undefined ? opp.carpool_id : null,
    };

    return transformedOpp;
  } catch (error) {
    console.error(`Error fetching opportunity ${id}:`, error);
    throw error;
  }
};


export const getApprovedOpportunitiesCount = async (): Promise<number> => {
  const response = await authenticatedRequest('/opps/approved?per_page=1');
  return response.pagination?.total ?? 0;
};

export const getUnapprovedOpportunities = async (): Promise<Opportunity[]> => {
  try {
    const response = await authenticatedRequest('/opps/unapproved');

    // Transform backend data to match frontend expectations (same logic as getOpportunities)
    const transformedOpportunities = (response.opportunities || []).map((opp: any) => {
      // Parse the UTC date string from backend
      const { date: dateOnly, time: timeOnly } = splitEasternDateTime(opp.date);

      // Transform involved users if they exist
      const transformedInvolvedUsers = opp.involved_users ? opp.involved_users.map((involvedUser: any) => {
        const user = involvedUser.user || involvedUser;
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          profile_image: user.profile_image,
          interests: user.interests || [],
          friendIds: user.friends || [],
          organizationIds: (user.organizations || []).map((org: any) => org.id) || [],
          admin: user.admin || false,
          gender: user.gender,
          graduationYear: user.graduation_year,
          academicLevel: user.academic_level,
          major: user.major,
          birthday: user.birthday,
          points: user.points || 0,
          registration_date: user.registration_date,
          phone: user.phone,
          car_seats: user.car_seats || 0,
          bio: user.bio,
          registered: involvedUser.registered || false,
          attended: involvedUser.attended || false,
          subscribed: involvedUser.subscribed,
          heard_about: involvedUser.heard_about || ''
        };
      }) : [];

      // Use image URL directly from backend
      const resolvedImageUrl = opp.image_url || opp.image || opp.imageUrl || 'https://campus-cares.s3.us-east-2.amazonaws.com';

      return {
        id: opp.id,
        name: opp.name,
        nonprofit: opp.nonprofit || null,
        description: opp.description || '',
        date: dateOnly,
        time: timeOnly,
        duration: opp.duration,
        total_slots: opp.total_slots || 10,
        imageUrl: resolvedImageUrl,
        points: opp.duration || 0,
        causes: opp.causes !== undefined ? opp.causes : [],
        isPrivate: false,
        host_id: opp.host_user_id || opp.host_org_id,
        host_org_id: opp.host_org_id,
        host_org_name: opp.host_org_name,
        involved_users: transformedInvolvedUsers,
        address: opp.address || '',
        approved: opp.approved !== undefined ? opp.approved : false, // Default to false for unapproved
        attendance_marked: opp.attendance_marked !== undefined ? opp.attendance_marked : false,
        visibility: opp.visibility !== undefined ? opp.visibility : [],
        comments: opp.comments !== undefined ? opp.comments : [],
        qualifications: opp.qualifications !== undefined ? opp.qualifications : [],
        tags: opp.tags !== undefined ? opp.tags : [],
        redirect_url: opp.redirect_url !== undefined ? opp.redirect_url : null,
        allow_carpool: opp.allow_carpool,
        carpool_id: opp.carpool_id !== undefined ? opp.carpool_id : null,
        // Set only for public nonprofit submissions; the admin review table
        // shows it so a reviewer can see who actually asked for volunteers.
        submitter: opp.submitter || null
      };
    });

    return transformedOpportunities;
  } catch (error) {
    console.error('Error fetching unapproved opportunities:', error);
    throw error;
  }
};

export const updateOpportunity = (id: number, data: object): Promise<Opportunity> =>
  authenticatedRequest(`/opps/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const deleteOpportunity = (id: number): Promise<void> =>
  authenticatedRequest(`/opps/${id}`, {
    method: 'DELETE',
  });
// --- SignUps (Registrations) ---
// Check if opportunity is fully booked
export const checkOpportunityAvailability = async (
  opportunityId: number
): Promise<{ is_full: boolean }> => {
  //console.log('Checking availability for opportunity:', opportunityId);
  const result = await authenticatedRequest(`/opps/${opportunityId}/full`);
  //console.log('Opportunity availability response:', result);
  return result;
};

// POST /register-opp for signing up.
export const registerForOpp = async (data: { user_id: number; opportunity_id: number }) => {
  //console.log('Making registerForOpp API call with data:', data);
  const result = await authenticatedRequest('/register-opp', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  //console.log('registerForOpp API response:', result);
  return result;
};
// POST /unregister-opp for un-registering.
export const unregisterForOpp = async (data: {
  user_id: number;
  opportunity_id: number;
  opportunityDate?: string;
  opportunityTime?: string;
  isAdminOrHost?: boolean;
}) => {
  return authenticatedRequest('/unregister-opp', {
    method: 'POST',
    body: JSON.stringify({
      user_id: data.user_id,
      opportunity_id: data.opportunity_id,
    }),
  });
};

// --- Create Opportunity ---
export const createOpportunity = async (formData: FormData): Promise<Opportunity> => {
  const token = await getFirebaseToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  // For FormData, we need to let the browser set the Content-Type with boundary
  const response = await fetch(`${ENDPOINT_URL}/api/opps`, {
    method: 'POST',
    headers,
    body: formData,
    // Don't set Content-Type header - let browser set it automatically for FormData
  });


  if (!response.ok) {
    console.error('Create opportunity failed with status:', response.status);
    const errorInfo = await response.json().catch(() => ({ message: response.statusText }));
    console.error('Error details:', errorInfo);
    throw new Error(errorInfo.message || 'Failed to create opportunity');
  }

  return response.json();
};

// --- Public (no-account) nonprofit submissions ---
//
// A nonprofit posting through the homepage form has no account, so these hit
// the backend's /api/public/* routes instead of the authenticated ones. No
// Firebase token is sent, and the backend decides the host org/user and keeps
// the submission unapproved, so there is nothing for the client to set here.

/** Approved orgs (id + name only), for the private-event visibility picker. */
export const getPublicOrgs = async (): Promise<Organization[]> => {
  const response = await fetch(`${ENDPOINT_URL}/api/public/orgs`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });

  if (!response.ok) {
    throw new Error('Failed to fetch organizations');
  }

  const data = await response.json();
  return (data.organizations || []) as Organization[];
};

/**
 * Reads the error message the public routes return. They answer with
 * `{ message }` on a 400/429/503 -- the rate limit and the missing-contact
 * errors in particular are worth showing verbatim, since they tell the
 * visitor what to do next.
 */
const publicSubmissionError = async (response: Response, fallback: string) => {
  const info = await response.json().catch(() => null);
  return new Error(info?.message || fallback);
};

/**
 * Stores an image for a public submission.
 *
 * Separate from uploadProfilePicture because /upload now requires a token: it
 * was open to anyone, which made it free file hosting on our S3 bucket. This
 * route takes no token but is rate limited per IP alongside the submissions.
 */
export const uploadPublicImage = async (file: File): Promise<string> => {
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch(`${ENDPOINT_URL}/api/public/upload`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw await publicSubmissionError(response, 'Failed to upload image');
  }

  const result = await response.json();
  return result.url;
};

export const createPublicOpportunity = async (formData: FormData): Promise<Opportunity> => {
  const response = await fetch(`${ENDPOINT_URL}/api/public/opps`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw await publicSubmissionError(response, 'Failed to submit opportunity');
  }

  return response.json();
};

export const createPublicMultiOpportunity = async (formData: FormData): Promise<any> => {
  const response = await fetch(`${ENDPOINT_URL}/api/public/multiopps`, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw await publicSubmissionError(response, 'Failed to submit opportunity');
  }

  return response.json();
};

// --- Access requests (non-students) ---
//
// Signing in proves who you are; these decide whether you are let in. The
// backend takes the email from the verified token rather than the body, so a
// request always refers to an address the requester controls.

export interface AccessRequest {
  id: number;
  email: string;
  name: string;
  about: string;
  connection: string | null;
  status: 'pending' | 'approved' | 'denied';
  created_at: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
}

export const submitAccessRequest = async (data: {
  name: string;
  about: string;
  connection: string;
}): Promise<AccessRequest> =>
  authenticatedRequest('/email-approval-requests', {
    method: 'POST',
    body: JSON.stringify(data),
  });

/** The signed-in address's own latest request, for showing its status. */
export const getMyAccessRequest = async (): Promise<AccessRequest | null> => {
  const response = await authenticatedRequest('/email-approval-requests/mine');
  return response.request ?? null;
};

export const getAccessRequests = async (status?: string): Promise<AccessRequest[]> => {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const response = await authenticatedRequest(`/email-approval-requests${query}`);
  return response.requests || [];
};

export const reviewAccessRequest = async (
  id: number,
  status: 'approved' | 'denied'
): Promise<AccessRequest> =>
  authenticatedRequest(`/email-approval-requests/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });

// --- Attendance ---
// PUT /api/attendance for marking attendance
export const markAttendance = async (data: {
  user_ids: number[];
  opportunity_id: number;
  duration: number;
}) => {
  return authenticatedRequest('/attendance', {
    method: 'PUT',
    body: JSON.stringify({
      user_ids: data.user_ids,
      opportunity_id: data.opportunity_id,
      duration: data.duration,
    }),
  });
};

// GET /api/opps/<opp_id>/attendance for getting attendance data
export const getOpportunityAttendance = async (opportunityId: number) => {
  return authenticatedRequest(`/opps/${opportunityId}/attendance`);
};

// --- Email Approval Check ---
// GET /api/approved-emails/check/{email} for checking if email is approved
export const checkEmailApproval = async (email: string) => {
  const response = await fetch(
    `${ENDPOINT_URL}/api/approved-emails/check/${encodeURIComponent(email)}`,
    {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to check email approval: ${response.statusText}`);
  }

  return response.json();
};

export const checkUserExists = async (email: string, token?: string) => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  } else {
    const t = await getFirebaseToken();
    if (t) headers['Authorization'] = `Bearer ${t}`;
  }

  const encodedEmail = encodeURIComponent(email);
  const response = await fetch(`${ENDPOINT_URL}/api/users/check/${encodedEmail}`, {
    method: 'GET',
    headers,
  });

  if (!response.ok) {
    const text = await response.text().catch(() => response.statusText);
    throw new Error(`Failed to check user existence: ${text}`);
  }
  const data = await response.json().catch(() => ({}));
  if (data && data.exists) {
    return { success: true, exists: true }; // User exists
  }
  return { success: true, data: false };
};

// Add approved email - POST /api/approved-emails
export const addApprovedEmail = async (email: string) => {
  const response = await authenticatedRequest('/approved-emails', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
  return response;
};

// --- Monthly Points ---
// GET /api/monthly-points for getting monthly points
export const getMonthlyPoints = async (
  date: string
): Promise<{ users: Array<{ id: number; points: number }> }> => {
  const token = await getFirebaseToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(
    `${ENDPOINT_URL}/api/monthly-points?date=${encodeURIComponent(date)}`,
    {
      method: 'GET',
      headers,
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to get monthly points: ${response.statusText}`);
  }

  return response.json();
};

// --- Waivers ---
export const createWaiver = async (data: {
  typed_name: string,
  type: string,
  content: string;
  checked_consent: boolean,
  user_id: number,
  organization_id?: number
}): Promise<Waiver> => {
  const token = await getFirebaseToken();

  const response = await fetch(`${ENDPOINT_URL}/api/waivers/create-waiver`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      typed_name: data.typed_name,
      type: data.type,
      content: data.content,
      checked_consent: data.checked_consent,
      user_id: data.user_id,
      organization_id: data.organization_id
    })
  });

  if (!response.ok) {
    console.error('Create opportunity failed with status:', response.status);
    const errorInfo = await response.json().catch(() => ({ message: response.statusText }));
    console.error('Error details:', errorInfo);
    throw new Error(errorInfo.message || 'Failed to create waiver');
  }

  return response.json();
};


/**
 * Fetches user CSV data from the backend.
 * @returns CSV text as a string
 */
export const getUserCsv = async (): Promise<string> => {
  const token = await getFirebaseToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const response = await fetch(`${ENDPOINT_URL}/api/users/csv`, {
    method: 'GET',
    headers,
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch user CSV: ${response.statusText}`);
  }

  // Return raw text since it's CSV format
  return response.text();
};

/**
 * Fetches opportunity CSV data from the backend.
 * @returns CSV text as a string
 */
export const getOpportunityCsv = async (): Promise<string> => {
  const token = await getFirebaseToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const response = await fetch(`${ENDPOINT_URL}/api/opps/csv`, {
    method: 'GET',
    headers,
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch opportunity CSV: ${response.statusText}`);
  }

  return response.text();
};

export const getServiceDataCsv = async (
  startDate: string,
  endDate: string
): Promise<Response> => {
  const token = await getFirebaseToken();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${ENDPOINT_URL}/api/service-data/org/`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      start_date: startDate,
      end_date: endDate,
    }),
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch opportunity CSV: ${response.statusText}`);
  }

  return await response;
};


// ANNOUNCEMENT (site-wide banner) endpoints

/**
 * Unauthenticated on purpose: the banner shows on the public home page, so this
 * has to work with no signed-in user.
 */
export const getAnnouncement = async (): Promise<Announcement> => {
  const result = await request('/announcement');
  return {
    enabled: !!result?.enabled,
    message: typeof result?.message === 'string' ? result.message : '',
    link: typeof result?.link === 'string' ? result.link : '',
  };
};

export const updateAnnouncement = (announcement: Announcement): Promise<Announcement> =>
  authenticatedRequest('/announcement', {
    method: 'PUT',
    body: JSON.stringify(announcement),
  });

// DONATION endpoints
//
// Payment happens on Stripe's own hosted page: these functions only ever send
// an amount in cents, and card details never pass through this app or our
// backend. Whether a donation succeeded is decided by Stripe's signed webhook
// on the backend, never by anything the browser reports.

/** The message to show for a failed donation request. The donation endpoints put it in `error`. */
export const donationErrorMessage = (error: unknown, fallback: string): string => {
  if (error instanceof ApiError) {
    if (typeof error.body?.error === 'string' && error.body.error) return error.body.error;
    if (error.status === 403) return 'You do not have access to this.';
  }
  return fallback;
};

/** Public: presets, limits, and whether donations are open at all. */
export const getDonationConfig = (): Promise<DonationConfig> => request('/donations/config');

/** Records a pending donation and returns the Stripe Checkout URL to send the donor to. */
export const startDonationCheckout = (
  amountCents: number
): Promise<{ checkout_url: string; donation_id: number }> =>
  authenticatedRequest('/donations/checkout', {
    method: 'POST',
    body: JSON.stringify({ amount_cents: amountCents }),
  });

/** One of the caller's own checkouts, looked up by the session id Stripe put in the return URL. */
export const getDonationCheckoutStatus = (sessionId: string): Promise<Donation> =>
  authenticatedRequest(`/donations/checkout/${encodeURIComponent(sessionId)}`);

/** The caller's completed donations, newest first. */
export const getMyDonations = (): Promise<{ donations: Donation[]; total_cents: number }> =>
  authenticatedRequest('/donations/me');

export interface AdminDonationsQuery {
  page?: number;
  perPage?: number;
  status?: DonationStatus | '';
}

const donationFilterParams = ({ status }: AdminDonationsQuery): URLSearchParams => {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  return params;
};

/** Admin only: one page of all donations. */
export const getAdminDonations = (query: AdminDonationsQuery = {}): Promise<AdminDonationsPage> => {
  const params = donationFilterParams(query);
  params.set('page', String(query.page ?? 1));
  params.set('per_page', String(query.perPage ?? 25));
  return authenticatedRequest(`/donations/admin?${params.toString()}`);
};

/** Admin only: download every matching donation record as a CSV file. */
export const downloadDonationsCsv = async (query: AdminDonationsQuery = {}): Promise<void> => {
  const token = await getFirebaseToken();
  const params = donationFilterParams(query).toString();
  const response = await fetch(`${ENDPOINT_URL}/api/donations/admin/export${params ? `?${params}` : ''}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(body.error || response.statusText, response.status, body);
  }

  // Use the dated filename the backend chose, if the header is readable.
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/);
  const filename = match?.[1] || `campuscares-donations-${new Date().toISOString().slice(0, 10)}.csv`;

  const url = window.URL.createObjectURL(await response.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
};

// MULTIOPP endpoints
export const getMultiOpps = async (): Promise<MultiOpp[]> => {
  try {
    const response = await authenticatedRequest('/multiopps');
    const rawMultiOpps = Array.isArray(response) ? response : response.multiopps || [];

    return rawMultiOpps.map((multiopp: any) => {
      // Normalize start_date
      const startDate =
        typeof multiopp.start_date === 'string'
          ? multiopp.start_date
          : multiopp.start_date
            ? new Date(multiopp.start_date).toISOString()
            : null;

      // Map miniopps (individual opportunities)
      const opportunities: MiniOpp[] = Array.isArray(multiopp.opportunities)
        ? multiopp.opportunities.map((opp: any) => ({
          id: opp.id,
          date:
            typeof opp.date === 'string'
              ? opp.date
              : new Date(opp.date).toISOString(),
          duration: opp.duration ?? 0,
          total_slots: opp.total_slots ?? 10,
          involved_users: Array.isArray(opp.involved_users)
            ? opp.involved_users.map((u: any) => ({
              id: u.id,
              name: u.name ?? 'Unknown',
              profile_image: u.profile_image ?? null,
            }))
            : [],
          allow_carpool: opp.allow_carpool
        }))
        : [];


      // Extract a representative time from the first opportunity's ISO date
      const time =
        opportunities.length > 0
          ? new Date(opportunities[0].date)
            .toISOString()
            .substring(11, 16) // "HH:MM" from ISO 8601
          : null;

      return {
        id: multiopp.id,
        name: multiopp.name,
        description: multiopp.description ?? null,
        causes: multiopp.causes ?? [],
        tags: multiopp.tags ?? [],
        address: multiopp.address ?? '',
        nonprofit: multiopp.nonprofit ?? null,
        image: multiopp.image ?? null,
        approved: multiopp.approved ?? false,
        host_org_name: multiopp.host_org_name ?? null,
        host_org_id: multiopp.host_org_id ?? null,
        host_user_id: multiopp.host_user_id ?? null,
        qualifications: multiopp.qualifications ?? [],
        visibility: multiopp.visibility ?? [],
        date: startDate,
        time,
        days_of_week: multiopp.days_of_week ?? [],
        week_frequency: multiopp.week_frequency ?? null,
        week_recurrences: multiopp.week_recurrences ?? 4,
        opportunities,
      };
    });
  } catch (error) {
    console.error('Error fetching multiopps:', error);
    throw error;
  }
};

export const createMultiOpportunity = async (formData: FormData): Promise<any> => {
  const token = await getFirebaseToken();

  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${ENDPOINT_URL}/api/multiopps`, {
    method: 'POST',
    headers,
    body: formData,
  });

  if (!response.ok) {
    console.error('Create multiopportunity failed with status:', response.status);
    const errorInfo = await response.json().catch(() => ({ message: response.statusText }));
    console.error('Error details:', errorInfo);
    throw new Error(errorInfo.message || 'Failed to create multiopportunity');
  }

  return response.json(); // { multiopp, generated_opportunities }
};

export const updateMultiOpp = (id: number, data: object): Promise<Opportunity> =>
  authenticatedRequest(`/multiopps/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });

export const deleteMultiOpp = (id: number): Promise<void> =>
  authenticatedRequest(`/multiopps/${id}`, {
    method: 'DELETE',
  });

// FEED ORDER endpoints
export const getFeedOrder = async (): Promise<FeedOrderResponse> => {
  const result = await authenticatedRequest('/feed-order');
  return {
    order: Array.isArray(result?.order) ? result.order : [],
    invisible_multiopps: Array.isArray(result?.invisible_multiopps) ? result.invisible_multiopps : [],
  };
};

export const updateFeedOrder = (order: FeedOrderItem[]): Promise<FeedOrderResponse> =>
  authenticatedRequest('/feed-order', {
    method: 'PUT',
    body: JSON.stringify({ order }),
  });

export const updateInvisibleMultiopps = (ids: number[]): Promise<{ invisible_multiopps: number[] }> =>
  authenticatedRequest('/feed-order/invisible-multiopps', {
    method: 'PUT',
    body: JSON.stringify({ invisible_multiopps: ids }),
  });

// -- Cars --
export const getCar = async (userId: string) => {
  try {
    const res = await authenticatedRequest(`/cars/${userId}`);
    if (res.exists) {
      return {
        exists: true,
        car: res.car
      }
    }

    return {
      exists: false
    }
  } catch (error) {
    console.error('Error fetching car:', error);
    throw error;
  }
}

export const createOrUpdateCar = async (data: object) => {
  try {
    await authenticatedRequest('/cars', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  } catch (err) {
    throw err;
  }
}

// -- Rides -- 
export const createRide = async (data: object) => {
  try {
    await authenticatedRequest('/rides', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  } catch (err) {
    throw err;
  }
}

export const addRider = async (data: object) => {
  try {
    await authenticatedRequest('/rides/add-rider', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  } catch (err) {
    throw err;
  }
}

export const removeRider = async (data: object) => {
  try {
    await authenticatedRequest('/rides/remove-rider', {
      method: 'DELETE',
      body: JSON.stringify(data)
    });
  } catch (err) {
    throw err;
  }
}

export const removeCarpoolUser = async (data: object) => {
  try {
    const res = await authenticatedRequest('/rides/remove-carpool-user', {
      method: 'DELETE',
      body: JSON.stringify(data)
    });

    return res;
  } catch (err) {
    throw err;
  }
}

// Cancels a whole ride. The backend only allows this for the ride's driver or an admin.
export const deleteRide = async (rideId: string, userId: number) => {
  try {
    await authenticatedRequest(`/rides/${rideId}`, {
      method: 'DELETE',
      body: JSON.stringify({ user_id: userId })
    });
  } catch (err) {
    throw err;
  }
}

export const getRides = async (carpoolId: number): Promise<Ride[]> => {
  try {
    const res = await authenticatedRequest(`/rides/${carpoolId}`);
    return res.rides;
  } catch (err) {
    throw err;
  }
}


// Fetch the user's past opportunities (attended, registered, or hosted).
// Pass includeUpcoming to also get events that haven't happened yet.
export const getUserAllTimeOpps = async (userId: number, includeUpcoming = false): Promise<Opportunity[]> => {
  try {
    const query = includeUpcoming ? '?include_upcoming=true' : '';
    const response = await authenticatedRequest(`/service-journal/opps/${userId}${query}`);
    const opps = Array.isArray(response) ? response : (response.opportunities || []);

    return opps.map((opp: any) => {
      // `date` is a UTC instant (ISO-8601 with an offset). The endpoint also
      // sends the Eastern local date and time already split out, so prefer
      // those and only convert as a fallback for older responses.
      let dateOnly = opp.local_date || '';
      let timeOnly = opp.local_time || '';
      if (!dateOnly || !timeOnly) {
        const easternDateStr = new Date(opp.date).toLocaleString('en-US', {
          timeZone: 'America/New_York',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        });
        const [datePart, timePart] = easternDateStr.split(', ');
        const [month, day, year] = datePart.split('/');
        dateOnly = `${year}-${month}-${day}`;
        timeOnly = timePart;
      }

      const transformedInvolvedUsers = (opp.involved_users || []).map((u: any) => ({
        id: u.id,
        name: u.user || 'Unknown User',
        email: u.email || '',
        phone: u.phone || '',
        profile_image: u.profile_image,
        interests: [],
        friendIds: [],
        organizationIds: [],
        attended: u.attended,
        registered: u.registered,
      }));

      return {
        id: opp.id,
        name: opp.name,
        nonprofit: opp.nonprofit || null,
        description: opp.description || '',
        date: dateOnly,
        time: timeOnly,
        duration: opp.duration || 0,
        total_slots: opp.total_slots || 10,
        imageUrl: opp.image_url || opp.image || opp.imageUrl || '',
        points: opp.actual_runtime ?? opp.duration ?? 0,
        isPrivate: false,
        host_id: opp.host_user_id || opp.host_org_id,
        host_org_id: opp.host_org_id,
        host_org_name: opp.host_org_name,
        involved_users: transformedInvolvedUsers,
        address: opp.address || '',
        approved: opp.approved !== undefined ? opp.approved : true,
        attendance_marked: opp.attendance_marked !== undefined ? opp.attendance_marked : false,
        visibility: opp.visibility || [],
        comments: opp.comments || [],
        qualifications: opp.qualifications || [],
        causes: opp.causes || [],
        tags: opp.tags || [],
        redirect_url: opp.redirect_url || null,
        multiopp: opp.multiopp || null,
        multiopp_id: opp.multiopp_id || null,
        allow_carpool: opp.allow_carpool,
        carpool_id: opp.carpool_id !== undefined ? opp.carpool_id : null,
      } as Opportunity;
    });
  } catch (error) {
    console.error('Error fetching user all-time opps:', error);
    throw error;
  }
};

// Fetch the user's service journal data (JSON)
export async function getServiceJournal(userId: string, token: string) {
  try {
    const response = await fetch(`${ENDPOINT_URL}/api/service-journal/opps/${userId}`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch service journal: ${response.status}`);
    }

    const data = await response.json();
    return data; // an array of opportunities
  } catch (error) {
    console.error("Error fetching service journal:", error);
    throw error;
  }
}

// Download the user's service journal CSV.
// The backend builds the CSV (same rows, same hours calculation as the table),
// so the columns can't drift away from the JSON the page renders.
export const downloadServiceJournalCSV = async (userId: string, token: string) => {
  try {
    const response = await fetch(`${ENDPOINT_URL}/api/service-journal/opps/${userId}/csv`, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch service journal: ${response.statusText}`);
    }

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = `service-journal_${userId}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  } catch (err) {
    console.error("Error downloading CSV:", err);
  }
};