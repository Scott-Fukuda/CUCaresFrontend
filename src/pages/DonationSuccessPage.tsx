import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Zoomies } from 'ldrs/react';
import 'ldrs/react/Zoomies.css';
import { getDonationCheckoutStatus } from '../api';
import { User } from '../types';
import { formatCents } from '../utils/donations';

/** How long to keep checking for Stripe's confirmation before saying it is still processing. */
const POLL_FOR_MS = 30_000;

/**
 * Where Stripe sends the donor after paying.
 *
 * Arriving here proves nothing: anyone can type this URL. The page only says
 * "thank you" once the backend reports the donation as succeeded, which happens
 * when Stripe's signed webhook lands, usually a second or two after the
 * redirect, so it polls briefly until then.
 */
const DonationSuccessPage: React.FC<{ currentUser: User }> = ({ currentUser }) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get('session_id') || '';
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setGaveUp(true), POLL_FOR_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const { data: donation, isError } = useQuery({
    queryKey: ['donation-checkout', sessionId],
    queryFn: () => getDonationCheckoutStatus(sessionId),
    enabled: Boolean(sessionId),
    retry: 1,
    refetchInterval: (query) =>
      !gaveUp && query.state.data?.status === 'pending' ? 2000 : false,
  });

  const card = (children: React.ReactNode) => (
    <div className="max-w-xl mx-auto bg-white p-8 rounded-2xl shadow-lg text-center">{children}</div>
  );

  const profileButton = (
    <button
      onClick={() => navigate(`/profile/${currentUser.id}`)}
      className="mt-6 bg-cornell-red text-white px-6 py-2 rounded-lg font-semibold hover:bg-red-800 transition-colors"
    >
      View my donations
    </button>
  );

  if (!sessionId || isError) {
    return card(
      <>
        <h1 className="text-2xl font-bold mb-2">We couldn't find that donation</h1>
        <p className="text-gray-600">
          If you completed a payment, your receipt will arrive by email, and the donation will
          appear on your profile.
        </p>
        {profileButton}
      </>
    );
  }

  if (donation?.status === 'succeeded' || donation?.status === 'refunded') {
    return card(
      <>
        <h1 className="text-3xl font-bold mb-2">Thank you!</h1>
        <p className="text-gray-700 text-lg">
          Your donation of <strong>{formatCents(donation.amount_cents)}</strong> was received.
        </p>
        <p className="text-gray-600 mt-2">
          A tax receipt is on its way to {donation.donor_email || 'your email'}.
        </p>
        {!donation.livemode && (
          <p className="mt-4 text-sm text-amber-800">This was a test payment. No money was charged.</p>
        )}
        {profileButton}
      </>
    );
  }

  if (donation?.status === 'failed' || donation?.status === 'expired') {
    return card(
      <>
        <h1 className="text-2xl font-bold mb-2">Your donation didn't go through</h1>
        <p className="text-gray-600">You were not charged. You're welcome to try again.</p>
        <button
          onClick={() => navigate('/donate')}
          className="mt-6 bg-cornell-red text-white px-6 py-2 rounded-lg font-semibold hover:bg-red-800 transition-colors"
        >
          Try again
        </button>
      </>
    );
  }

  if (gaveUp) {
    return card(
      <>
        <h1 className="text-2xl font-bold mb-2">Your payment is processing</h1>
        <p className="text-gray-600">
          It's taking longer than usual to confirm. There's no need to pay again: your receipt
          will arrive by email once it's done, and the donation will appear on your profile.
        </p>
        {profileButton}
      </>
    );
  }

  return card(
    <div role="status" aria-label="Confirming your donation">
      <div className="flex justify-center mb-4">
        <Zoomies size="80" stroke="5" bgOpacity="0.1" speed="2" color="#B31B1B" />
      </div>
      <p className="text-gray-600">Confirming your donation...</p>
    </div>
  );
};

export default DonationSuccessPage;
