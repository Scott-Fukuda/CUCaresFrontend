import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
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
} from './types';
// Eager: the chrome that is on screen for every route, plus the page a
// signed-in user lands on. Fetching these as separate chunks would only add a
// round trip to the thing we are trying to make fast.
import { Zoomies } from 'ldrs/react';
import 'ldrs/react/Zoomies.css';
import Header from './components/Header';
import BottomNav from './components/BottomNav';
import OpportunitiesPage from './pages/OpportunitiesPage';
import CarpoolPopup from './components/CarpoolPopup';
import RouteErrorBoundary from './components/RouteErrorBoundary';
import { initialBadges } from './data/initialData'; // Using initial data for badges

/*
 * Every other route is split out.
 *
 * These were all static imports, so signing in downloaded the admin console,
 * the opportunity editor, the spreadsheet export and the marketing pages
 * before the feed could render — one ~890KB script to parse and execute
 * before first paint. Now each arrives when its route is actually visited.
 */
const OpportunitySearchPage = lazy(() => import('./pages/OpportunitySearchPage'));
const MyOpportunitiesPage = lazy(() => import('./pages/MyOpportunitiesPage'));
const AdminPage = lazy(() => import('./pages/AdminPage'));
const OpportunityDetailPage = lazy(() => import('./pages/OpportunityDetailPage'));
const GroupDetailPage = lazy(() => import('./pages/GroupDetailPage'));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const GroupsPage = lazy(() => import('./pages/GroupsPage'));
const CreateOpportunityPage = lazy(() => import('./pages/CreateOpportunityPage'));
const AboutUsPage = lazy(() => import('./pages/AboutUs'));
const PostRegistrationOrgSetup = lazy(() => import('./components/PostRegistrationOrgSetup'));
const InvitePage = lazy(() => import('./pages/InvitePage'));
const MultiOppPage = lazy(() => import('./pages/MultiOppPage'));
const Waiver = lazy(() => import('./pages/Waiver'));
const CarpoolPage = lazy(() => import('./pages/CarpoolPage'));
const ServiceJournal = lazy(() => import('./pages/ServiceJournal'));
const AllOpportunitiesPage = lazy(() => import('./pages/AllOpportunitiesPage'));
const DonatePage = lazy(() => import('./pages/DonatePage'));
const DonationSuccessPage = lazy(() => import('./pages/DonationSuccessPage'));

import { useState } from "react";

/** Shown while a split route's chunk is in flight. */
const RouteFallback: React.FC = () => (
    <div className="flex items-start justify-center pt-20" role="status" aria-label="Loading page">
        <Zoomies size="80" stroke="5" bgOpacity="0.1" speed="2" color="#B31B1B" />
    </div>
);

interface AppRouterProps {
    currentUser: User;
    setCurrentUser: React.Dispatch<React.SetStateAction<User | null>>;
    isLoading: boolean;
    appError: string | null;
    pendingRequestCount: number;
    handleLogout: () => void;
    opportunities: Opportunity[];
    oppsLoading: boolean;
    // setOpportunities: React.Dispatch<React.SetStateAction<Opportunity[] | []>>;
    multiopp: MultiOpp[];
    feedOrder: FeedOrderItem[];
    invisibleMultioppIds: number[];
    allOpps: (Opportunity | MultiOpp)[];
    setAllOpps: React.Dispatch<React.SetStateAction<(Opportunity | MultiOpp)[] | []>>;
    allTimeMyOpps: (Opportunity)[];
    setAllTimeMyOpps: React.Dispatch<React.SetStateAction<(Opportunity)[] | []>>;
    signups: SignUp[];
    organizations: Organization[];
    setOrganizations: React.Dispatch<React.SetStateAction<Organization[] | []>>;
    joinOrg: (orgId: number) => void;
    joinOrgViaInvite: (orgId: number) => Promise<boolean>;
    leaveOrg: (orgId: number) => void;
    handleSendFriendRequest: (friendId: number) => void;
    handleSignUp: (opportunityId: number) => void;
    handleUnSignUp: (
        opportunityId: number,
        opportunityDate?: string,
        opportunityTime?: string
    ) => Promise<boolean>;
    currentUserSignupsSet: Set<number>;
    handleAcceptFriendRequest: (otherUserId: number) => void;
    handleRejectFriendRequest: (otherUserId: number) => void;
    checkFriendshipStatus: (otherUserId: number) => Promise<FriendshipStatus>;
    friendshipsData: FriendshipsResponse | null;
    updateInterests: (interests: string[]) => void;
    updateProfilePicture: (file: File) => void;
    handleRemoveFriend: (friendId: number) => void;
    getFriendsForUser: (userId: number) => Promise<User[]>;
    handleRequestResponse: (requestId: number, response: 'accepted' | 'declined') => void;
    createOrg: (orgName: string, type: OrganizationType, description?: string) => void;
    popupMessage: {
        isOpen: boolean;
        title: string;
        message: string;
        type: 'success' | 'info' | 'warning' | 'error';
    };
    showPopup: (
        title: string,
        message: string,
        type: 'success' | 'info' | 'warning' | 'error'
    ) => void;
    closePopup: () => void;
    showCarpoolPopup: number | null;
    setShowCarpoolPopup: React.Dispatch<React.SetStateAction<number | null>>;
}

const AppRouter: React.FC<AppRouterProps> = ({
    currentUser,
    setCurrentUser,
    isLoading,
    appError,
    pendingRequestCount,
    handleLogout,
    opportunities,
    // setOpportunities,
    multiopp,
    feedOrder,
    invisibleMultioppIds,
    allOpps,
    setAllOpps,
    allTimeMyOpps,
    setAllTimeMyOpps,
    signups,
    organizations,
    setOrganizations,
    joinOrg,
    joinOrgViaInvite,
    leaveOrg,
    handleSendFriendRequest,
    handleSignUp,
    handleUnSignUp,
    currentUserSignupsSet,
    handleAcceptFriendRequest,
    handleRejectFriendRequest,
    checkFriendshipStatus,
    friendshipsData,
    updateInterests,
    updateProfilePicture,
    handleRemoveFriend,
    getFriendsForUser,
    handleRequestResponse,
    createOrg,
    popupMessage,
    closePopup,
    showCarpoolPopup,
    setShowCarpoolPopup,
    showPopup,
    oppsLoading
}) => {
    // Clears the error boundary below when the user navigates elsewhere.
    const location = useLocation();
    const AdminRoute: React.FC = () => {
        const location = useLocation();
        if (!currentUser.admin) {
            return <Navigate to="/opportunities" state={{ from: location }} replace />;
        }

        return (
            <AdminPage
                currentUser={currentUser}
                opportunities={opportunities}
                multiopps={multiopp}
                // setOpportunities={setOpportunities}
                organizations={organizations}
                setOrganizations={setOrganizations}
            />
        );
    };

    const ServiceJournalRoute: React.FC = () => {
        const location = useLocation();
        const { userId } = useParams<{ userId: string }>();
        const requestedUserId = parseInt(userId || '0');

        // Allow access if user is viewing their own journal or if they are an admin
        if (currentUser.id !== requestedUserId && !currentUser.admin) {
            // Redirect to their own service journal
            return <Navigate to={`/service-journal/${currentUser.id}`} state={{ from: location }} replace />;
        }

        return (
            <ServiceJournal
                currentUser={currentUser}
                allOrgs={organizations}
                allTimeMyOpps={allTimeMyOpps}
                setAllTimeMyOpps={setAllTimeMyOpps}
            />
        );
    };

    if (appError) {
        return (
            <div className="text-center p-10 font-semibold text-lg text-red-600 bg-red-100 rounded-lg">
                {appError}
            </div>
        );
    }

    const userPoints = currentUser?.points || 0;

    // Legacy function names for compatibility with existing components
    const handleFriendRequest = handleSendFriendRequest;
    const handleAddFriend = handleSendFriendRequest;
    // const [showWaiverPopup, setShowWaiverPopup] = useState(true);
    const [showWaiverPopup, setShowWaiverPopup] = useState<boolean>(currentUser.carpool_waiver_signed ? false : true);

    return (
        <div className="min-h-screen bg-light-gray pb-20 md:pb-0">
            <Header
                key={`header-${currentUser.id}-${currentUser._lastUpdate || 'no-update'}`}
                user={currentUser}
                points={userPoints}
                pendingRequestCount={pendingRequestCount}
                onLogout={handleLogout}
                allOrgs={organizations}
                opportunities={opportunities}
                friendshipsData={friendshipsData}
                joinOrg={joinOrg}
                leaveOrg={leaveOrg}
                handleFriendRequest={handleFriendRequest}
            />

            <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
                <RouteErrorBoundary resetKey={location.pathname}>
                <Suspense fallback={<RouteFallback />}>
                <Routes>
                    {/* Opportunities */}
                    <Route
                        path="/opportunities"
                        element={
                            <OpportunitiesPage
                                multiopps={multiopp}
                                feedOrder={feedOrder}
                                invisibleMultioppIds={invisibleMultioppIds}
                                opportunities={opportunities}
                                oppsLoading={oppsLoading}
                                allOrgs={organizations}
                                signups={signups}
                                currentUser={currentUser}
                                handleSignUp={handleSignUp}
                                handleUnSignUp={handleUnSignUp}
                                currentUserSignupsSet={currentUserSignupsSet}
                                showCarpoolPopup={showCarpoolPopup}
                                setShowCarpoolPopup={setShowCarpoolPopup}
                                showPopup={showPopup}
                                friendshipsData={friendshipsData}
                            />
                        }
                    />

                    {/* Opportunity Search Page */}
                    <Route
                        path="/opportunity-search"
                        element={
                            <OpportunitySearchPage
                                opportunities={opportunities}
                                allOrgs={organizations}
                                currentUser={currentUser}
                                handleSignUp={handleSignUp}
                                handleUnSignUp={handleUnSignUp}
                                currentUserSignupsSet={currentUserSignupsSet}
                                signups={signups}
                                showPopup={showPopup}
                            />
                        }
                    />

                    {/* My Opportunities */}
                    <Route
                        path="/my-opportunities"
                        element={
                            <MyOpportunitiesPage
                                opportunities={opportunities}
                                allOrgs={organizations}
                                currentUser={currentUser}
                                handleSignUp={handleSignUp}
                                handleUnSignUp={handleUnSignUp}
                                currentUserSignupsSet={currentUserSignupsSet}
                                showPopup={showPopup}
                            />
                        }
                    />

                    {/* Service Journal */}
                    <Route
                        path="/service-journal/:userId"
                        element={<ServiceJournalRoute />}
                    />

                    {/* Account / Org Setup */}
                    <Route
                        path="/account-setup"
                        element={
                            <PostRegistrationOrgSetup
                                currentUser={currentUser}
                                allOrgs={organizations}
                                joinOrg={joinOrg}
                                createOrg={createOrg}
                            />
                        }
                    />
                    <Route
                        path="/org-setup"
                        element={
                            <PostRegistrationOrgSetup
                                currentUser={currentUser}
                                allOrgs={organizations}
                                joinOrg={joinOrg}
                                createOrg={createOrg}
                            />
                        }
                    />

                    {/* Admin */}
                    <Route
                        path="/admin"
                        element={<AdminRoute />}
                    />
                    <Route
                        path="/all-opportunities"
                        element={
                            currentUser.admin
                                ? <AllOpportunitiesPage />
                                : <Navigate to="/opportunities" replace />
                        }
                    />

                    {/* Invite link: join the org, then straight to the event */}
                    <Route
                        path="/invite/:orgId/:oppId"
                        element={
                            <InvitePage
                                currentUser={currentUser}
                                organizations={organizations}
                                joinOrgViaInvite={joinOrgViaInvite}
                            />
                        }
                    />

                    {/* Opportunity Detail */}
                    <Route
                        path="/opportunity/:id"
                        element={
                            <OpportunityDetailPage
                                opportunities={opportunities}
                                signups={signups}
                                currentUser={currentUser}
                                handleSignUp={handleSignUp}
                                handleUnSignUp={handleUnSignUp}
                                allOrgs={organizations}
                                currentUserSignupsSet={currentUserSignupsSet}
                                allTimeMyOpps={allTimeMyOpps}
                            />
                        }
                    />

                    {/* Group Detail */}
                    <Route
                        path="/group-detail/:id"
                        element={
                            <GroupDetailPage
                                allOrgs={organizations}
                                opportunities={opportunities}
                                signups={signups}
                                currentUser={currentUser}
                                joinOrg={joinOrg}
                                leaveOrg={leaveOrg}
                            />
                        }
                    />

                    {/* Leaderboard */}
                    <Route
                        path="/leaderboard"
                        element={
                            <LeaderboardPage
                                allOrgs={organizations}
                                signups={signups}
                                opportunities={opportunities}
                                currentUser={currentUser}
                                handleFriendRequest={handleFriendRequest}
                                handleAcceptFriendRequest={handleAcceptFriendRequest}
                                handleRejectFriendRequest={handleRejectFriendRequest}
                                checkFriendshipStatus={checkFriendshipStatus}
                                friendshipsData={friendshipsData}
                                joinOrg={joinOrg}
                                leaveOrg={leaveOrg}
                            />
                        }
                    />

                    {/* Profile */}
                    <Route
                        path="/profile/:id"
                        element={
                            <ProfilePage
                                signups={signups}
                                organizations={organizations}
                                opportunities={opportunities}
                                initialBadges={initialBadges}
                                currentUser={currentUser}
                                updateInterests={updateInterests}
                                updateProfilePicture={updateProfilePicture}
                                handleFriendRequest={handleFriendRequest}
                                handleRemoveFriend={handleRemoveFriend}
                                friendshipsData={friendshipsData}
                                checkFriendshipStatus={checkFriendshipStatus}
                                getFriendsForUser={getFriendsForUser}
                                setCurrentUser={setCurrentUser}
                                allTimeMyOpps={allTimeMyOpps}
                                setAllTimeMyOpps={setAllTimeMyOpps}
                            />
                        }
                    />

                    {/* Notifications */}
                    <Route
                        path="/notifications"
                        element={
                            <NotificationsPage
                                friendshipsData={friendshipsData}
                                handleRequestResponse={handleRequestResponse}
                                currentUser={currentUser}
                            />
                        }
                    />

                    {/* Groups */}
                    <Route
                        path="/groups"
                        element={
                            <GroupsPage
                                currentUser={currentUser}
                                allOrgs={organizations}
                                joinOrg={joinOrg}
                                leaveOrg={leaveOrg}
                                createOrg={createOrg}
                            />
                        }
                    />

                    {/* Create Opportunity */}
                    <Route
                        path="/create-opportunity"
                        element={
                            <CreateOpportunityPage
                                currentUser={currentUser}
                                allOpps={allOpps}
                                setAllOpps={setAllOpps}
                                organizations={organizations}
                                opportunities={opportunities}
                            />
                        }
                    />

                    {/*
                      * The homepage's nonprofit link, followed by someone who
                      * is already signed in. They have an account and an org,
                      * so send them to the normal form rather than the
                      * no-account one, which would file their event under
                      * CampusCares and make them re-type contact details the
                      * app already has.
                      */}
                    <Route
                        path="/post-opportunity"
                        element={<Navigate to="/create-opportunity" replace />}
                    />

                    {/* Static MultiOp Pages */}
                    <Route
                        path="/the-salvation-army"
                        element={
                            <MultiOppPage
                                opportunities={opportunities}
                                multiopps={multiopp}
                                currentUser={currentUser}
                                allOrgs={organizations}
                                onSignUp={(id) => handleSignUp(id)}
                                staticId={84}
                            />
                        }
                    />
                    <Route
                        path="/loaves-and-fishes"
                        element={
                            <MultiOppPage
                                opportunities={opportunities}
                                multiopps={multiopp}
                                currentUser={currentUser}
                                allOrgs={organizations}
                                onSignUp={(id) => handleSignUp(id)}
                                staticId={78}
                            />
                        }
                    />
                    <Route
                        path="/ithaca-reuse"
                        element={
                            <MultiOppPage
                                opportunities={opportunities}
                                multiopps={multiopp}
                                currentUser={currentUser}
                                allOrgs={organizations}
                                onSignUp={(id) => handleSignUp(id)}
                                staticId={77}
                            />
                        }
                    />
                    <Route
                        path="/prep"
                        element={
                            <MultiOppPage
                                opportunities={opportunities}
                                multiopps={multiopp}
                                currentUser={currentUser}
                                allOrgs={organizations}
                                onSignUp={(id) => handleSignUp(id)}
                                staticId={42}
                            />
                        }
                    />
                    <Route
                        path="/multiopp/:id"
                        element={
                            <MultiOppPage
                                opportunities={opportunities}
                                multiopps={multiopp}
                                currentUser={currentUser}
                                allOrgs={organizations}
                                onSignUp={(id) => handleSignUp(id)}
                            />
                        }
                    />

                    {/* Carpool + Waiver */}
                    <Route
                        path="/sign-waiver"
                        element={
                            <Waiver
                                type="carpool"
                                currentUser={currentUser}
                                setCurrentUser={setCurrentUser}
                            />
                        }
                    />
                    <Route
                        path="/carpool/:id"
                        element={
                            <CarpoolPage
                                currentUser={currentUser}
                                showPopup={showPopup}
                            />
                        }
                    />

                    {/* Donations: Stripe returns donors to /donate/success, or /donate?canceled=1 */}
                    <Route path="/donate" element={<DonatePage />} />
                    <Route path="/donate/success" element={<DonationSuccessPage currentUser={currentUser} />} />

                    {/* About Us */}
                    <Route path="/about-us" element={<AboutUsPage currentUser={currentUser} />} />

                    {/* Default Redirect */}
                    <Route path="/" element={<Navigate to="/opportunities" replace />} />
                </Routes>
                </Suspense>
                </RouteErrorBoundary>
            </main>

            {/* Bottom Navigation */}
            <BottomNav currentUser={currentUser} />

            {/* Conditional Carpool Popup */}
            {showCarpoolPopup && (
                <CarpoolPopup
                    opportunityId={showCarpoolPopup}
                    setShowPopup={setShowCarpoolPopup}
                />
            )}

            {/* Report Bug Button */}
            <a
                href="mailto:sdf72@cornell.edu?subject=Bug Report - CampusCares Frontend&body=Please describe the bug you encountered:"
                className="hidden md:flex fixed bottom-6 right-6 bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-full shadow-lg transition-colors duration-200 items-center gap-2 z-50 text-base"
                title="Report a Bug"
            >
                <svg
                    xmlns="http://www.w3.org/2000/svg"
                    className="h-4 w-4 md:h-5 md:w-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                >
                    <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L3.732 16.5c-.77.833.192 2.5 1.732 2.5z"
                    />
                </svg>
                <span className="hidden sm:inline">Report Bug</span>
                <span className="sm:hidden">Report Bug</span>
            </a>
        </div>
    );
}

export default AppRouter;
