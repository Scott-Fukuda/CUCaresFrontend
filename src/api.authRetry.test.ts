import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const getIdToken = vi.fn(async (force?: boolean) => (force ? 'fresh-token' : 'cached-token'));
const signOut = vi.fn(async () => {});
const authStateReady = vi.fn(async () => {});

vi.mock('./firebase-config', () => ({
  auth: {
    get currentUser() {
      return (globalThis as any).__fbUser ?? null;
    },
    authStateReady,
  },
  signOut,
}));

const ENDPOINT = 'http://127.0.0.1:8000';

/** The 401 body the backend actually sends for a missing or expired token. */
const UNAUTHORIZED = {
  error: 'Authorization header is required',
  message: 'Please provide a valid Firebase ID token',
};

type Reply = { ok: boolean; status?: number; body?: unknown };

/** Records the Authorization header of every call so retries are visible. */
const stubFetch = (replies: (auth: string | undefined) => Reply) => {
  const sent: Array<string | undefined> = [];
  const fn = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
    sent.push(auth);
    const { ok, status = ok ? 200 : 401, body = ok ? { users: [] } : UNAUTHORIZED } = replies(auth);
    return {
      ok,
      status,
      statusText: ok ? 'OK' : 'Unauthorized',
      headers: { get: () => 'application/json' },
      json: async () => body,
      text: async () => JSON.stringify(body),
    } as unknown as Response;
  });
  vi.stubGlobal('fetch', fn);
  return sent;
};

let api: typeof import('./api');

beforeEach(async () => {
  vi.stubEnv('VITE_ENDPOINT_URL', ENDPOINT);
  getIdToken.mockClear();
  signOut.mockClear();
  authStateReady.mockClear();
  getIdToken.mockImplementation(async (force?: boolean) => (force ? 'fresh-token' : 'cached-token'));
  (globalThis as any).__fbUser = { getIdToken };
  api = await import('./api');
});

afterEach(() => {
  delete (globalThis as any).__fbUser;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('authenticated requests with a stale token', () => {
  it('retries once with a freshly minted token after a 401', async () => {
    // The regression this covers: a 401 used to surface the backend's own
    // wording — "Please provide a valid Firebase ID token" — straight to the
    // user, with no attempt to renew anything.
    const sent = stubFetch((auth) => ({ ok: auth === 'Bearer fresh-token' }));

    await expect(api.getUsersMinimal()).resolves.toEqual([]);

    expect(sent).toEqual(['Bearer cached-token', 'Bearer fresh-token']);
    expect(getIdToken).toHaveBeenNthCalledWith(1, false);
    expect(getIdToken).toHaveBeenNthCalledWith(2, true); // forced, not cached
    expect(signOut).not.toHaveBeenCalled();
  });

  it('signs out and reports an expired session when the fresh token is also refused', async () => {
    const sent = stubFetch(() => ({ ok: false }));

    await expect(api.getUsersMinimal()).rejects.toThrow(api.EXPIRED_SESSION_MESSAGE);

    // Exactly one retry, not a loop.
    expect(sent).toHaveLength(2);
    // Firebase still thinks the user is signed in, so this is what puts them
    // back on the sign-in page instead of a permanently failing one.
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('does not retry a failure that is not an auth problem', async () => {
    const sent = stubFetch(() => ({ ok: false, status: 500, body: { message: 'Server exploded' } }));

    await expect(api.getUsersMinimal()).rejects.toThrow('Server exploded');

    expect(sent).toHaveLength(1);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('waits for Firebase to restore the session before sending', async () => {
    // Firebase populates `currentUser` asynchronously on load. Requests that
    // fired in that window used to go out with no Authorization header at all,
    // which is what produced the 401 in the first place.
    (globalThis as any).__fbUser = null;
    authStateReady.mockImplementation(async () => {
      (globalThis as any).__fbUser = { getIdToken };
    });
    const sent = stubFetch(() => ({ ok: true }));

    await api.getUsersMinimal();

    expect(authStateReady).toHaveBeenCalled();
    expect(sent).toEqual(['Bearer cached-token']);
  });

  it('still sends, unauthenticated, when there is genuinely no user', async () => {
    (globalThis as any).__fbUser = null;
    const sent = stubFetch(() => ({ ok: true }));

    await api.getUsersMinimal();

    expect(sent).toEqual([undefined]);
  });

  it('surfaces the status on the error so callers can tell a 401 from a 500', async () => {
    stubFetch(() => ({ ok: false, status: 404, body: { message: 'Nope' } }));

    const error = await api.getUsersMinimal().catch((e) => e);

    expect(error).toBeInstanceOf(api.ApiError);
    expect(error.status).toBe(404);
  });
});
