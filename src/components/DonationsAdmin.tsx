import React, { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { donationErrorMessage, downloadDonationsCsv, getAdminDonations } from '../api';
import { DonationStatus } from '../types';
import {
  DONATION_STATUS_LABELS,
  DONATION_STATUS_STYLES,
  formatCents,
  formatDonationDate,
} from '../utils/donations';

const PER_PAGE = 25;

const STATUS_FILTERS: { value: DonationStatus | ''; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'succeeded', label: 'Completed' },
  { value: 'pending', label: 'Pending' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'failed', label: 'Failed' },
  { value: 'expired', label: 'Abandoned' },
];

/**
 * Every donation, for the admin panel, plus the CSV export accounting needs.
 *
 * The backend enforces admin access on both endpoints; hiding this tab from
 * non-admins is only a convenience.
 */
const DonationsAdmin: React.FC = () => {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<DonationStatus | ''>('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const { data, isLoading, isError, error, isFetching } = useQuery({
    queryKey: ['admin-donations', page, status],
    queryFn: () => getAdminDonations({ page, perPage: PER_PAGE, status }),
    // Keep the current page on screen while the next one loads.
    placeholderData: keepPreviousData,
  });

  const handleExport = async () => {
    setExporting(true);
    setExportError(null);
    try {
      await downloadDonationsCsv({ status });
    } catch (e) {
      setExportError(donationErrorMessage(e, 'Could not download the CSV.'));
    } finally {
      setExporting(false);
    }
  };

  const pages = Math.max(data?.pages ?? 1, 1);

  return (
    <div className="mb-8 bg-white p-6 rounded-lg shadow-lg border">
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl font-semibold text-gray-900 mb-1">Donations</h2>
          <p className="text-gray-600">
            {data && (status === '' || status === 'succeeded')
              ? <>Total raised: <strong className="text-gray-900">{formatCents(data.total_raised_cents)}</strong></>
              : 'Every donation made through the portal.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="sr-only" htmlFor="donation-status-filter">Filter by status</label>
          <select
            id="donation-status-filter"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as DonationStatus | '');
              setPage(1);
            }}
            className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-cornell-red"
          >
            {STATUS_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>{f.label}</option>
            ))}
          </select>
          <button
            onClick={handleExport}
            disabled={exporting}
            className="bg-cornell-red text-white px-4 py-2 rounded-lg hover:bg-red-800 transition-colors font-semibold disabled:bg-red-300 disabled:cursor-not-allowed"
          >
            {exporting ? 'Preparing CSV...' : 'Export CSV'}
          </button>
        </div>
      </div>

      {exportError && <p className="text-sm text-red-600 font-semibold mb-4">{exportError}</p>}

      {isLoading ? (
        <p className="text-sm text-gray-500">Loading...</p>
      ) : isError ? (
        <p className="text-sm text-red-600">{donationErrorMessage(error, 'Could not load donations.')}</p>
      ) : !data || data.donations.length === 0 ? (
        <p className="text-sm text-gray-500">No donations{status ? ' with this status' : ''} yet.</p>
      ) : (
        <>
          <div className={`overflow-x-auto ${isFetching ? 'opacity-60' : ''}`}>
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-gray-500 border-b">
                  <th className="py-2 pr-4 font-semibold">Date</th>
                  <th className="py-2 pr-4 font-semibold">Donor</th>
                  <th className="py-2 pr-4 font-semibold text-right">Amount</th>
                  <th className="py-2 pr-4 font-semibold">Status</th>
                  <th className="py-2 font-semibold">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.donations.map((d) => (
                  <tr key={d.id}>
                    <td className="py-3 pr-4 whitespace-nowrap">{formatDonationDate(d.created_at)}</td>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-gray-900">{d.donor_name || '(no name)'}</div>
                      <div className="text-xs text-gray-500">{d.donor_email}</div>
                    </td>
                    <td className="py-3 pr-4 text-right font-semibold whitespace-nowrap">
                      {formatCents(d.amount_cents)}
                      {!d.livemode && <span className="ml-1 text-xs font-normal text-amber-700">test</span>}
                    </td>
                    <td className="py-3 pr-4">
                      <span className={`text-xs font-semibold px-2 py-1 rounded-full border ${DONATION_STATUS_STYLES[d.status]}`}>
                        {DONATION_STATUS_LABELS[d.status]}
                      </span>
                    </td>
                    <td className="py-3 text-gray-600">{d.receipt_sent ? `#${d.id} sent` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between mt-4 text-sm">
            <span className="text-gray-600">
              {data.total} donation{data.total === 1 ? '' : 's'} · page {data.page} of {pages}
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => setPage((p) => Math.max(p - 1, 1))}
                disabled={page <= 1}
                className="px-3 py-1 rounded-lg border border-gray-300 font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50"
              >
                Previous
              </button>
              <button
                onClick={() => setPage((p) => Math.min(p + 1, pages))}
                disabled={page >= pages}
                className="px-3 py-1 rounded-lg border border-gray-300 font-semibold disabled:opacity-40 disabled:cursor-not-allowed hover:bg-gray-50"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default DonationsAdmin;
