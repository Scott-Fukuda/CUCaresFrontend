import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { loginTest } from '../../api';
import { sendSignInLink } from '../../firebase-config';
import { User } from '../../types';
import { RedirectState, consumeIntendedPath, resolveRedirectPath } from '../../utils/authRedirect';
import './index.scss';
import AOS from 'aos';
import 'aos/dist/aos.css';

/**
 * Hidden for now.
 *
 * Firebase's Spark plan caps email-link sign-ins at five a day, which is not
 * enough to be usable -- and it is a Firebase Auth quota, so pointing Firebase
 * at our own Mailgun SMTP does not lift it. Everything behind this flag works;
 * flip it to true once the project is on Blaze, which raises the cap to
 * 25,000 a day.
 *
 * The /request-access path is deliberately left reachable: a non-campus Google
 * account still lands there, so the approval flow keeps working without this.
 */
const EMAIL_LINK_SIGN_IN_ENABLED = false;

interface LoginProps {
  onGoogleSignIn: () => void;
  error: string | null;
  isLoading: boolean;
  setCurrentUser: React.Dispatch<React.SetStateAction<User | null>>;
  mode: string
}

const Login: React.FC<LoginProps> = ({ onGoogleSignIn, error, isLoading, setCurrentUser, mode }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const env = import.meta.env.VITE_ENV;

  useEffect(() => {
    AOS.init({ duration: 500 });
  }, [])

  useEffect(() => {
    AOS.refresh();
  }, [mode]);

  const handleLoginTest = async (id: number) => {
    try {
      const res = await loginTest(id);

      const data: User = await res.json();
      setCurrentUser(data);

      // The test login bypasses Firebase, so it has to honour the remembered
      // destination itself — nothing else runs on this path.
      navigate(
        resolveRedirectPath(location.state as RedirectState | null, consumeIntendedPath()),
        { replace: true, state: null }
      );
    } catch (err) {
    }
  }

  const ver = mode == 'login' ? 'in' : 'up';

  /*
   * The email-link path, for people without a Cornell or IC Google account.
   * Kept visually secondary to the Google button: students are the common
   * case and should not have to choose.
   */
  const [emailMode, setEmailMode] = useState(false);
  const [email, setEmail] = useState('');
  const [linkSent, setLinkSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  const handleSendLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setLinkError(null);

    try {
      await sendSignInLink(email);
      setLinkSent(true);
    } catch (err: any) {
      setLinkError(err.message || 'Could not send the link.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="login" key={mode}>
      <div className="login-container" data-aos="fade-down">
        {/*
          * A way out of the sign-in prompt. A visitor who followed a shared
          * event link, or clicked Login to look around, otherwise has no route
          * back to the home page: this page replaces the whole app shell, so
          * there is no header to use.
          */}
        <Link to="/" className="login-back" aria-label="Back to home">
          <span aria-hidden="true">←</span>
          <span>Home</span>
        </Link>
        <img
          src="/logo.webp"
          alt="CampusCares Logo"
          className="login-logo"
        />
        <h1 className="login-title">CampusCares</h1>
        <p className="login-subtitle">Your hub for making a difference in Ithaca.</p>

        <div className="login-content">
          <h2 className="login-welcome">{mode == 'login' ? 'Welcome Back!' : 'Welcome!'}</h2>

          {error && (
            <div className="login-error">
              <p>{error}</p>
            </div>
          )}

          <button
            onClick={onGoogleSignIn}
            disabled={isLoading}
            className="login-button login-button--google"
          >
            {isLoading ? (
              <>
                <div className="login-spinner"></div>
                Signing {ver}...
              </>
            ) : (
              <>
                Sign {ver} with Cornell/IC email
              </>
            )}
          </button>

          {EMAIL_LINK_SIGN_IN_ENABLED && (
            <>
          <div className="login-divider-simple">
            <span>or</span>
          </div>

          {linkSent ? (
            <div className="login-link-sent">
              <p className="login-link-sent__title">Check your inbox</p>
              <p>
                We sent a sign-in link to <b>{email}</b>. Open it on this device and you're in.
              </p>
              <button
                type="button"
                className="login-link-again"
                onClick={() => {
                  setLinkSent(false);
                  setLinkError(null);
                }}
              >
                Use a different email
              </button>
            </div>
          ) : emailMode ? (
            <form className="login-email-form" onSubmit={handleSendLink}>
              <p className="login-email-hint">
                Not a Cornell or IC student? Sign in with your email instead — we'll send you a
                one-time link, no password to remember.
              </p>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
                placeholder="you@organization.org"
                className="login-email-input"
              />
              {linkError && <p className="login-email-error">{linkError}</p>}
              <button
                type="submit"
                disabled={sending}
                className="login-button login-button--primary"
              >
                {sending ? 'Sending...' : 'Email me a sign-in link'}
              </button>
              <button
                type="button"
                className="login-link-again"
                onClick={() => setEmailMode(false)}
              >
                Back
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setEmailMode(true)}
              className="login-button login-button--google"
            >
              Sign {ver} with email
            </button>
          )}
            </>
          )}

          {mode == 'login' ? (
            <div className="subq">
              <p>Don't have an account?</p>
              <Link to="/sign-up" className="login-link">
                Sign up
              </Link>
            </div>
          ) : (
            <div className="subq">
              <p>Already have an account?</p>
              <Link to="/login" className="login-link">
                Log in
              </Link>
            </div>
          )
          }

          {env == 'staging' &&
            <div className="login-test-buttons">
              {Array.from({ length: 8 }).map((_, i) =>
                <button
                  key={i + 1}
                  className="login-button login-button--test"
                  onClick={() => handleLoginTest(i + 1)}
                >
                  <p>Sign in with test user {i + 1}</p>
                  <p style={{ color: 'darkblue' }}>{i % 2 == 1 ? '(admin)' : ''}</p>
                </button>
              )}
            </div>
          }

          <div className="bottom-info">
            <p className="login-contact">
              Not a student? Reach out to{' '}
              <a href="mailto:ejm376@cornell.edu">
                ejm376@cornell.edu
              </a>
              .
            </p>

          </div>
        </div>
      </div>
    </div>
  );
};

export default Login;
