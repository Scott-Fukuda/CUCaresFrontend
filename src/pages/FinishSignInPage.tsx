import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  completeEmailLinkSignIn,
  isEmailSignInLink,
  readEmailForLink,
} from '../firebase-config';

interface FinishSignInPageProps {
  /** The same handler the Google button uses, so both paths land identically. */
  onSignedIn: (email: string) => Promise<void> | void;
}

/**
 * Where an emailed sign-in link comes back to.
 *
 * Firebase needs the address again to complete the sign-in. That is not
 * redundancy: it is what stops a link forwarded to someone else from signing
 * them in silently. Usually it is in storage from when the link was requested,
 * but opening the link on another device or browser means asking for it.
 */
const FinishSignInPage: React.FC<FinishSignInPageProps> = ({ onSignedIn }) => {
  const navigate = useNavigate();
  const [status, setStatus] = useState<'working' | 'needs-email' | 'error'>('working');
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  // StrictMode mounts effects twice in development, and the sign-in link is
  // single-use: the second attempt would fail against a spent code.
  const attempted = useRef(false);

  const finish = async (address: string) => {
    setStatus('working');
    setError(null);

    try {
      const user = await completeEmailLinkSignIn(address);
      await onSignedIn(user.email);
    } catch (err: any) {
      setError(err.message || 'Could not complete sign-in.');
      setStatus('error');
    }
  };

  useEffect(() => {
    if (attempted.current) return;
    attempted.current = true;

    if (!isEmailSignInLink()) {
      setError('This page is only reachable from a sign-in link we email you.');
      setStatus('error');
      return;
    }

    const remembered = readEmailForLink();
    if (remembered) {
      finish(remembered);
    } else {
      setStatus('needs-email');
    }
  }, []);

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-lg p-8 text-center">
        <img src="/logo.webp" alt="CampusCares" className="h-14 w-14 mx-auto mb-4 object-contain" />

        {status === 'working' && (
          <>
            <h1 className="text-xl font-semibold text-gray-800">Signing you in...</h1>
            <p className="text-gray-600 mt-2">One moment.</p>
          </>
        )}

        {status === 'needs-email' && (
          <>
            <h1 className="text-xl font-semibold text-gray-800">Confirm your email</h1>
            <p className="text-gray-600 mt-2 mb-4">
              It looks like you opened this link on a different device. Enter the address you
              requested it for.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (email.trim()) finish(email);
              }}
            >
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
                placeholder="you@organization.org"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg mb-3 focus:outline-none focus:ring-2 focus:ring-cornell-red"
              />
              <button
                type="submit"
                className="w-full px-4 py-2 bg-cornell-red text-white rounded-lg font-semibold hover:bg-red-800 transition-colors"
              >
                Continue
              </button>
            </form>
          </>
        )}

        {status === 'error' && (
          <>
            <h1 className="text-xl font-semibold text-gray-800">Sign-in didn't work</h1>
            <p className="text-red-600 mt-2 mb-4">{error}</p>
            <button
              onClick={() => navigate('/login', { replace: true })}
              className="w-full px-4 py-2 bg-cornell-red text-white rounded-lg font-semibold hover:bg-red-800 transition-colors"
            >
              Back to sign in
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default FinishSignInPage;
