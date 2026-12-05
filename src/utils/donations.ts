import { DonationStatus } from '../types';

/** 2500 -> "$25.00". Whole dollars drop the cents when `compact` is set: 2500 -> "$25". */
export const formatCents = (cents: number, { compact = false }: { compact?: boolean } = {}): string => {
  const wholeDollars = cents % 100 === 0;
  return (cents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: compact && wholeDollars ? 0 : 2,
    maximumFractionDigits: 2,
  });
};

/**
 * What a donor typed into the custom amount box, in integer cents.
 *
 * Returns null for anything that is not a plain dollar amount with at most two
 * decimal places. Parsing the digits as strings rather than multiplying a float
 * by 100 avoids answers like 19.99 * 100 = 1998.9999999999998.
 */
export const parseDollarsToCents = (input: string): number | null => {
  const cleaned = input.trim().replace(/^\$/, '').replace(/,/g, '');
  const match = cleaned.match(/^(\d+)(?:\.(\d{0,2}))?$/);
  if (!match) return null;
  const dollars = Number.parseInt(match[1], 10);
  const cents = Number.parseInt((match[2] || '').padEnd(2, '0'), 10);
  const total = dollars * 100 + cents;
  return Number.isSafeInteger(total) ? total : null;
};

export const DONATION_STATUS_LABELS: Record<DonationStatus, string> = {
  pending: 'Pending',
  succeeded: 'Completed',
  failed: 'Failed',
  expired: 'Abandoned',
  refunded: 'Refunded',
};

export const DONATION_STATUS_STYLES: Record<DonationStatus, string> = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  succeeded: 'bg-green-50 text-green-800 border-green-200',
  failed: 'bg-red-50 text-red-800 border-red-200',
  expired: 'bg-gray-50 text-gray-600 border-gray-200',
  refunded: 'bg-blue-50 text-blue-800 border-blue-200',
};

/** "2026-12-05T20:01:10" (UTC from the backend) -> "Dec 5, 2026" in the viewer's time zone. */
export const formatDonationDate = (iso: string | null): string => {
  if (!iso) return '';
  // The backend sends naive UTC timestamps; mark them as UTC before parsing.
  const date = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};
