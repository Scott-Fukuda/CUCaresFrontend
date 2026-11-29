import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import * as api from '../api';
import { Organization } from '../types';
import CreateOpportunityPage from './CreateOpportunityPage';

/**
 * The no-account entry point for nonprofits: /post-opportunity.
 *
 * A nonprofit that needs volunteers should not have to make a student account
 * to ask for them, so this route is reachable while signed out and never
 * redirects to the login page. It renders the same form signed-in hosts use,
 * in publicMode, which posts to the public API routes.
 *
 * The only thing this wrapper adds is the organization list, which the form's
 * private-event visibility picker needs. It comes from /api/public/orgs rather
 * than the authenticated org endpoints, and a failure here is not fatal: the
 * form still works with an empty list, it just cannot offer per-org visibility.
 */
const PostOpportunityPage: React.FC = () => {
  const [organizations, setOrganizations] = useState<Organization[]>([]);

  useEffect(() => {
    let active = true;

    api
      .getPublicOrgs()
      .then((orgs) => {
        if (active) setOrganizations(orgs);
      })
      .catch(() => {
        // Non-fatal: see above.
        if (active) setOrganizations([]);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-light-gray py-10">
      <CreateOpportunityPage organizations={organizations} publicMode />

      <p className="max-w-4xl mx-auto px-6 mt-6 text-center text-sm text-gray-600">
        Are you a student instead?{' '}
        <Link to="/login" className="text-cornell-red font-semibold hover:underline">
          Log in
        </Link>{' '}
        to browse opportunities.
      </p>
    </div>
  );
};

export default PostOpportunityPage;
