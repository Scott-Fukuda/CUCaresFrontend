// Firebase configuration for Google authentication
// Real Firebase project configuration for CampusCares

import { initializeApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  signOut as firebaseSignOut,
  User as FirebaseAuthUser,
  onAuthStateChanged as fbOnAuthStateChanged,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  sendSignInLinkToEmail,
  isSignInWithEmailLink,
  signInWithEmailLink,
} from 'firebase/auth';

export interface FirebaseUser {
  email: string;
  displayName: string;
  photoURL: string;
  uid: string;
  getIdToken: () => Promise<string>;
  /**
   * Which provider actually signed this user in — 'google.com' today.
   *
   * Callers need it to tell a federated sign-in, where the provider vouched
   * for the address, from one where the user simply typed an address in. The
   * `providerId` on Firebase's own User object is always the string 'firebase'
   * and so is no use for this; the real answer is in `providerData`.
   */
  providerId: string;
  /** Firebase's own view of whether the address has been proven. */
  emailVerified: boolean;
}

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};


// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();

// Configure Google provider
provider.setCustomParameters({
  prompt: 'select_account',
});

// Firebase authentication helper functions
export const initializeFirebase = async () => {
  // Try to use localStorage for persistence so auth state survives reloads/tabs.
  // Fall back to sessionStorage, then to in-memory if storage is unavailable.
  try {
    await setPersistence(auth, browserLocalPersistence);
    //console.log('Firebase auth persistence set to browserLocalPersistence (localStorage)');
    return;
  } catch (localErr) {
    console.warn('browserLocalPersistence failed, trying browserSessionPersistence', localErr);
    try {
      await setPersistence(auth, browserSessionPersistence);
      //console.log('Firebase auth persistence set to browserSessionPersistence (sessionStorage)');
      return;
    } catch (sessionErr) {
      console.warn(
        'browserSessionPersistence failed, falling back to inMemoryPersistence',
        sessionErr
      );
      try {
        await setPersistence(auth, inMemoryPersistence);
        //console.log('Firebase auth persistence set to inMemoryPersistence (no persistence)');
        return;
      } catch (memoryErr) {
        console.error('Failed to set any Firebase auth persistence', memoryErr);
        // Let caller know something went wrong by rethrowing the last error
        throw memoryErr;
      }
    }
  }
};

// Convert Firebase User to our FirebaseUser interface (handles null safety)
const mapFirebaseUser = (user: FirebaseAuthUser | null): FirebaseUser | null => {
  if (!user) return null;
  return {
    email: user.email || '',
    displayName: user.displayName || '',
    photoURL: user.photoURL || '',
    uid: user.uid,
    getIdToken: () => user.getIdToken(),
    providerId: user.providerData[0]?.providerId || '',
    emailVerified: user.emailVerified,
  };
};

/**
 * Subscribe to Firebase auth state changes. Returns the unsubscribe function.
 * Callback receives our `FirebaseUser | null` type.
 */
export const onAuthStateChanged = (cb: (user: FirebaseUser | null) => void) => {
  return fbOnAuthStateChanged(auth, (user) => {
    cb(mapFirebaseUser(user));
  });
};

/**
 * Returns a promise that resolves with the current user (or null) once
 * Firebase has finished initializing the auth state. Useful for one-off checks.
 */
export const getCurrentUser = (): Promise<FirebaseUser | null> => {
  return new Promise((resolve, reject) => {
    const unsubscribe = fbOnAuthStateChanged(
      auth,
      (user) => {
        unsubscribe();
        resolve(mapFirebaseUser(user));
      },
      (err) => {
        unsubscribe();
        reject(err);
      }
    );
  });
};

export const signInWithGoogle = async (): Promise<FirebaseUser> => {
  try {
    //console.log('Signing in with Google');
    const result = await signInWithPopup(auth, provider);
    const user = result.user;

    /*
     * The user object is deliberately not logged. It carries accessToken and
     * refreshToken: the first is a bearer credential good for an hour, the
     * second mints new ones more or less indefinitely. Console output gets
     * screenshotted, screen-shared, pasted into chats and swept up by
     * extensions and session-replay tools, so logging it hands out the
     * account to anyone who sees the console.
     */

    // Convert Firebase User to our FirebaseUser interface
    const firebaseUser: FirebaseUser = {
      email: user.email || '',
      displayName: user.displayName || '',
      photoURL: user.photoURL || '',
      uid: user.uid,
      getIdToken: () => user.getIdToken(),
      providerId: user.providerData[0]?.providerId || '',
      emailVerified: user.emailVerified,
    };

    return firebaseUser;
  } catch (error: any) {
    // Handle missing sessionStorage / initial state case
    if (
      error.message?.includes('Unable to process request due to missing initial state') ||
      error.code === 'auth/argument-error' || // sometimes Firebase throws this instead
      error.code === 'auth/no-auth-event'
    ) {
      setTimeout(() => {
        window.location.reload();
      }, 1000);
      throw new Error(
        "There was an error with your browser's session storage, please try logging in again."
      );
    } else if (error.code === 'auth/popup-closed-by-user') {
      throw new Error('You closed the login popup. Please try logging in again.');
    } else if (
      // Common Firebase/browser popup error codes/messages
      error.code === 'auth/popup-blocked' ||
      error.code === 'auth/popup-blocked-by-browser' ||
      error.code === 'auth/popup-blocked-by-user' ||
      (typeof error.message === 'string' && /popup(\s|-)?blocked/i.test(error.message)) ||
      (typeof error.message === 'string' && /blocked a popup/i.test(error.message))
    ) {
      console.error('Popup blocked during sign-in:', error);
      throw new Error(
        'The sign-in popup was blocked by your browser. Please try again. ' +
          'If pop-ups continue to be blocked, allow pop-ups for this site in your browser settings, or try signing in using a different browser.'
      );
    }
    console.error('Firebase sign-in error:', error);
    throw new Error('Sign-in failed. Please try again.');
  }
};

/*
 * Email-link (passwordless) sign-in, for people without a Cornell or IC
 * Google account -- nonprofit staff, community partners, alumni.
 *
 * Deliberately a link rather than an emailed password: the link is one-time
 * and expires, so nothing reusable is left sitting in the inbox, and there is
 * no credential for us to store, leak, or have to reset. Firebase marks these
 * users emailVerified, which is what `hasProvenEmail` keys on, so an address
 * signed in this way is proven in exactly the sense the approval gate means.
 *
 * Signing in this way does not grant access. It proves who you are; the
 * approval list decides whether you are let in.
 */

/** Where the emailed link comes back to. */
const emailLinkRedirectUrl = () => `${window.location.origin}/finish-sign-in`;

/**
 * The address the link was requested for.
 *
 * Firebase requires it again when completing sign-in, specifically so that a
 * link forwarded to someone else cannot sign them in silently. Stored per-tab
 * rather than globally; if it is missing -- another device, another browser --
 * the finish page asks for it instead.
 */
const EMAIL_FOR_LINK_KEY = 'campuscares:emailForSignInLink';

export const rememberEmailForLink = (email: string): void => {
  try {
    window.localStorage.setItem(EMAIL_FOR_LINK_KEY, email);
  } catch {
    // Private mode and blocked storage are survivable: the finish page asks.
  }
};

export const readEmailForLink = (): string | null => {
  try {
    return window.localStorage.getItem(EMAIL_FOR_LINK_KEY);
  } catch {
    return null;
  }
};

export const clearEmailForLink = (): void => {
  try {
    window.localStorage.removeItem(EMAIL_FOR_LINK_KEY);
  } catch {
    // Nothing to do; the value is only ever a convenience.
  }
};

/** Sends the one-time sign-in link. */
export const sendSignInLink = async (email: string): Promise<void> => {
  const address = email.trim().toLowerCase();

  try {
    await sendSignInLinkToEmail(auth, address, {
      url: emailLinkRedirectUrl(),
      handleCodeInApp: true,
    });
    rememberEmailForLink(address);
  } catch (error: any) {
    if (error.code === 'auth/invalid-email') {
      throw new Error('That does not look like a valid email address.');
    }
    if (error.code === 'auth/operation-not-allowed') {
      // Firebase console setting, not anything the visitor can fix.
      console.error('Email link sign-in is not enabled in Firebase:', error);
      throw new Error('Email sign-in is not available right now. Please contact ejm376@cornell.edu.');
    }
    if (error.code === 'auth/too-many-requests') {
      throw new Error('Too many attempts. Please wait a few minutes and try again.');
    }
    if (error.code === 'auth/unauthorized-continue-uri') {
      /*
       * The link's continue URL points at a domain Firebase does not know, so
       * it refuses to send it. This is the Authorized domains list under
       * Authentication -> Settings, which is a different list from the OAuth
       * config Google sign-in uses -- which is why Google can keep working
       * while this fails, and why the generic message sent whoever was
       * debugging it to the wrong settings page.
       */
      console.error(
        `Add ${window.location.hostname} to Firebase Authentication > Settings > Authorized domains.`,
        error
      );
      throw new Error(
        'Email sign-in is not available on this domain yet. Please contact ejm376@cornell.edu.'
      );
    }
    console.error('Failed to send sign-in link:', error);
    throw new Error('Could not send the sign-in link. Please try again.');
  }
};

/** Whether the current URL is a sign-in link Firebase will accept. */
export const isEmailSignInLink = (url: string = window.location.href): boolean => {
  try {
    return isSignInWithEmailLink(auth, url);
  } catch {
    return false;
  }
};

/** Completes an email-link sign-in and returns the user. */
export const completeEmailLinkSignIn = async (
  email: string,
  url: string = window.location.href
): Promise<FirebaseUser> => {
  try {
    const result = await signInWithEmailLink(auth, email.trim().toLowerCase(), url);
    const user = result.user;

    clearEmailForLink();

    return {
      email: user.email || '',
      displayName: user.displayName || '',
      photoURL: user.photoURL || '',
      uid: user.uid,
      getIdToken: () => user.getIdToken(),
      providerId: user.providerData[0]?.providerId || 'password',
      emailVerified: user.emailVerified,
    };
  } catch (error: any) {
    if (error.code === 'auth/invalid-action-code' || error.code === 'auth/expired-action-code') {
      throw new Error('That sign-in link has expired or was already used. Please request a new one.');
    }
    if (error.code === 'auth/invalid-email') {
      throw new Error('That email does not match the one the link was sent to.');
    }
    console.error('Email link sign-in failed:', error);
    throw new Error('Could not complete sign-in. Please request a new link.');
  }
};

export const signOut = async () => {
  try {
    await firebaseSignOut(auth);
    //console.log('User signed out successfully');
  } catch (error: any) {
    console.error('Firebase sign-out error:', error);
    throw new Error(error.message || 'Sign-out failed');
  }
};

// Export auth instance for other uses if needed
export { auth };
