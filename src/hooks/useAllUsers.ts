import { useQuery } from '@tanstack/react-query';
import * as api from '../api';
import { User } from '../types';

/**
 * Cache key for `GET /api/users/minimal`.
 *
 * Shared so every caller lands on the same entry: React Query then makes one
 * request no matter how many components ask, and the optimistic cache writes
 * in AppContent reach all of them.
 */
export const USERS_MINIMAL_KEY = ['usersMinimal'] as const;

/**
 * The whole user table.
 *
 * This is the one request in the app that grows without bound — every signed-up
 * user, every time it runs — so it is deliberately not fetched up front. Each
 * place that genuinely needs the full list asks for it here, which means it
 * only goes out when one of those is actually on screen:
 *
 *  - the admin user table
 *  - the leaderboard ranking
 *  - the attendee/host pickers on an opportunity
 *  - a group's member list
 *  - people search, and only once the search box has been used
 *
 * Pass `enabled: false` to hold it back until it is really wanted; the query is
 * shared, so a caller that is already holding the data serves it immediately.
 */
export const useAllUsers = (enabled: boolean = true) => {
  const { data, isLoading, error } = useQuery<User[]>({
    queryKey: USERS_MINIMAL_KEY,
    queryFn: api.getUsersMinimal,
    enabled,
  });

  return { allUsers: data ?? [], isLoading, error };
};
