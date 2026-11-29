import React, { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { RedirectState, rememberIntendedPath } from './utils/authRedirect';
import { isInvitePath } from './utils/inviteLink';
import { User } from './types';
import HomeHeader from './components/HomeHeader';
import { Opportunity, MultiOpp, Organization, SignUp } from './types';

/*
 * Split out for the same reason as the signed-in routes.
 *
 * HomePage in particular pulls in the marketing imagery, so importing it
 * statically put those assets in the same module graph as the sign-in prompt
 * that most visitors actually came for.
 */
const Login = lazy(() => import('./components/Login'));
const Register = lazy(() => import('./components/Register'));
const HomePage = lazy(() => import('./pages/HomePage'));
const AboutUsPage = lazy(() => import('./pages/AboutUs'));
const ExplorePage = lazy(() => import('./pages/ExplorePage'));
const PostOpportunityPage = lazy(() => import('./pages/PostOpportunityPage'));
const FinishSignInPage = lazy(() => import('./pages/FinishSignInPage'));
const RequestAccessPage = lazy(() => import('./pages/RequestAccessPage'));

interface AuthFlowProps {
  handleGoogleSignIn: () => void;
  /**
   * Runs the same post-sign-in checks the Google path runs -- approval gate,
   * account lookup, redirect -- for a user who arrived by email link.
   */
  handleEmailLinkSignIn: (email: string) => Promise<void>;
  isLoading: boolean;
  handleRegister: (firstName: string, lastName: string, phone: string, gender: string, graduationYear: string, academicLevel: string, major: string, birthday: string, car_seats: number, subscribed: boolean, heard_about?: string) => void;
  authError: string | null;
  setCurrentUser: React.Dispatch<React.SetStateAction<User | null>>;
  opportunities: Opportunity[];
  multiopp: MultiOpp[];
  organizations: Organization[];
  oppsLoading: boolean
}

/**
 * Sends a signed-out deep link to the login page, remembering the destination
 * both in router state and in storage — state alone doesn't survive the visitor
 * switching between the login and sign-up pages.
 */
const DeepLinkSignIn: React.FC<{ redirectState: RedirectState }> = ({ redirectState }) => {
  const from = redirectState.from;

  useEffect(() => {
    if (from) rememberIntendedPath(from.pathname, from.search, from.hash);
  }, [from]);

  // An invite link is aimed at people who don't have an account yet, so open
  // the sign-up side of the prompt; both sides sign in the same way.
  const destination = from && isInvitePath(from.pathname) ? '/sign-up' : '/login';

  return <Navigate to={destination} state={redirectState} replace />;
};

const AuthFlow: React.FC<AuthFlowProps> = ({
  handleGoogleSignIn,
  handleEmailLinkSignIn,
  handleRegister,
  authError,
  isLoading,
  setCurrentUser,
  opportunities,
  multiopp,
  organizations,
  oppsLoading
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  const getRedirectState = (): RedirectState => {
    const existingState = location.state as RedirectState | null;
    if (existingState?.from) {
      return existingState;
    }
    return {
      from: {
        pathname: location.pathname,
        search: location.search,
        hash: location.hash,
      },
    };
  };

  const handleBackToLogin = () => {
    navigate('/login');
  };

  return (
    <div>
      <Suspense fallback={<div style={{ minHeight: '100vh' }} />}>
      <Routes>
        <Route path="/" element={
          <div>
            <HomeHeader />
            <div style={{ paddingTop: '60px' }}>
              <HomePage />
            </div>
          </div>
        } />
        <Route path="/login" element={
          <Login
            onGoogleSignIn={handleGoogleSignIn}
            error={authError}
            isLoading={isLoading}
            setCurrentUser={setCurrentUser}
            mode={'login'}
          />}
        />
        <Route path="/sign-up" element={
          <Login
            onGoogleSignIn={handleGoogleSignIn}
            error={authError}
            isLoading={isLoading}
            setCurrentUser={setCurrentUser}
            mode={'sign-up'}
          />}
        />
        <Route path="/register" element={
          <Register
            onRegister={handleRegister}
            onBackToLogin={handleBackToLogin}
            error={authError}
            isLoading={isLoading}
          />}
        />
        <Route path="/about-us" element={
          <div >
            <HomeHeader />
            <div style={{ paddingTop: '60px' }}>
              <AboutUsPage currentUser={null} />
            </div>
          </div>
        } />
        <Route path="/explore" element={
          <div >
            <HomeHeader />
            <div style={{ padding: '100px 50px' }}>
              <ExplorePage
                multiopps={multiopp}
                opportunities={opportunities}
                allOrgs={organizations}
                oppsLoading={oppsLoading}
              />
            </div>
          </div>
        } />
        {/*
          * A signed-out visitor following a link to a real page — /opportunity/583
          * from a text message, say — lands here. Send them to sign in and hold on
          * to where they were going, rather than dropping them on the home page.
          */}
        {/*
          * Nonprofits, not students: no account, and deliberately NOT behind
          * DeepLinkSignIn below. Someone who clicks "I need volunteers" on the
          * home page should land on the form, not on a sign-in wall.
          */}
        <Route path="/post-opportunity" element={
          <div>
            <HomeHeader />
            <div style={{ paddingTop: '60px' }}>
              <PostOpportunityPage />
            </div>
          </div>
        } />
        {/*
          * Where an emailed sign-in link lands, and where someone who proved
          * their address but is not on the approved list is sent. Both sit
          * above the catch-all so neither is swallowed by DeepLinkSignIn.
          */}
        <Route
          path="/finish-sign-in"
          element={<FinishSignInPage onSignedIn={handleEmailLinkSignIn} />}
        />
        <Route path="/request-access" element={<RequestAccessPage />} />
        <Route path="*" element={<DeepLinkSignIn redirectState={getRedirectState()} />} />
      </Routes>
      </Suspense>
    </div>
  );
};

export default AuthFlow;
