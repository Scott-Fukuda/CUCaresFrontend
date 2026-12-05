import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { getMyDonations } from '../api';
import {
  DONATION_STATUS_LABELS,
  DONATION_STATUS_STYLES,
  formatCents,
  formatDonationDate,
} from '../utils/donations';
import { useDonationConfig } from '../hooks/useDonationConfig';

/**
 * The signed-in user's own donation history, for their profile.
 *
 * Only ever rendered on your own profile: the backend answers /donations/me
 * for the caller alone, so there is no way to show someone else's.
 */
const MyDonations: React.FC = () => {
  const navigate = useNavigate();
  const { data: config } = useDonationConfig();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['my-donations'],
    queryFn: getMyDonations,
  });

  const donations = data?.donations ?? [];

  // Before launch there is nothing to show and nothing to do, so the card
  // stays out of the way entirely.
  if (!config?.enabled && donations.length === 0) return null;

  return (
    <div className="bg-white p-6 rounded-2xl shadow-lg">
      <div className="flex justify-between items-center mb-4 gap-4">
        <h3 className="text-xl font-bold">My Donations</h3>
        <span className="text-[10px] font-bold uppercase tracking-wider text-cornell-red bg-red-50 px-2 py-1 rounded-full border border-red-100">
          Private to you
        </span>
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-500">Loading...</p>
      ) : isError ? (
        <p className="text-sm text-gray-500">Couldn't load your donations right now.</p>
      ) : donations.length === 0 ? (
        <div className="text-sm text-gray-500">
          <p>You haven't made a donation yet.</p>
          {config?.enabled && (
            <button
              onClick={() => navigate('/donate')}
              className="mt-3 bg-cornell-red text-white px-4 py-2 rounded-lg font-semibold hover:bg-red-800 transition-colors"
            >
              Make a donation
            </button>
          )}
        </div>
      ) : (
        <>
          <p className="text-sm text-gray-600 mb-4">
            Total given: <strong className="text-gray-900">{formatCents(data?.total_cents ?? 0)}</strong>
          </p>
          <ul className="divide-y">
            {donations.map((d) => (
              <li key={d.id} className="flex items-center justify-between py-3 gap-4">
                <div>
                  <p className="font-semibold text-gray-900">{formatCents(d.amount_cents)}</p>
                  <p className="text-xs text-gray-500">
                    {formatDonationDate(d.completed_at || d.created_at)} · Receipt #{d.id}
                    {!d.livemode && ' · Test'}
                  </p>
                </div>
                <span className={`text-xs font-semibold px-2 py-1 rounded-full border ${DONATION_STATUS_STYLES[d.status]}`}>
                  {DONATION_STATUS_LABELS[d.status]}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

export default MyDonations;
