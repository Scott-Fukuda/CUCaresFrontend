import { useQuery } from '@tanstack/react-query';
import { getDonationConfig } from '../api';

export const DONATION_CONFIG_QUERY_KEY = ['donation-config'] as const;

/**
 * The donation config, shared by the nav link and the donation page.
 *
 * The backend decides whether donations are open (Stripe keys present, and for
 * real money, launch approval switched on), so the nav link appears and
 * disappears with it and nothing in the frontend has to change at launch.
 */
export const useDonationConfig = () =>
  useQuery({
    queryKey: DONATION_CONFIG_QUERY_KEY,
    queryFn: getDonationConfig,
    staleTime: 5 * 60 * 1000,
    // A failure here only hides the Donate link; don't hammer the server.
    retry: 1,
  });
