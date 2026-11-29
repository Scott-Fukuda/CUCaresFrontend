import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const getIdToken = vi.fn(
  async (force?: boolean): Promise<string | null> => (force ? 'fresh-token' : 'cached-token')
);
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

  it('does not end the session when a signed-out request is refused', async () => {
    /*
     * The regression: signed out, every authenticated request goes out with no
     * token and comes back 401, and this path used to read that as a session
     * going stale. It signed Firebase out and raised "please refresh this
     * page" -- on a visitor who had never signed in. Worst case it fired while
     * a popup sign-in was still in flight and cancelled the session the user
     * was in the middle of establishing, which is why the app showed an error
     * immediately after a successful login and was fine after a refresh.
     */
    (globalThis as any).__fbUser = null;
    const sent = stubFetch(() => ({ ok: false }));

    const error = await api.getUsersMinimal().catch((e) => e);

    // The backend's own 401, not a claim about the session being over.
    expect(error.message).not.toBe(api.EXPIRED_SESSION_MESSAGE);
    expect(error.status).toBe(401);
    // Nothing to sign out of, and signing out here is what broke the login.
    expect(signOut).not.toHaveBeenCalled();
    // Still exactly one retry, in case the session was mid-restore.
    expect(sent).toEqual([undefined, undefined]);
  });

  it('still ends the session when a real token is refused twice', async () => {
    // The flip side: the user IS signed in, so a refused fresh token does mean
    // the session is over and signing out is correct.
    const sent = stubFetch(() => ({ ok: false }));

    await expect(api.getUsersMinimal()).rejects.toThrow(api.EXPIRED_SESSION_MESSAGE);

    expect(sent).toEqual(['Bearer cached-token', 'Bearer fresh-token']);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('does not sign out again when the session vanishes between the attempts', async () => {
    // Signed in on the first attempt, gone by the retry. Judged on what the
    // retry actually carried: it went out anonymously, so there is no live
    // session left to end and the backend's 401 is the honest answer.
    const sent = stubFetch(() => ({ ok: false }));
    getIdToken.mockImplementation(async (force?: boolean) => {
      if (force) {
        (globalThis as any).__fbUser = null;
        return null;
      }
      return 'cached-token';
    });

    const error = await api.getUsersMinimal().catch((e) => e);

    expect(sent).toEqual(['Bearer cached-token', undefined]);
    expect(error.message).not.toBe(api.EXPIRED_SESSION_MESSAGE);
    expect(signOut).not.toHaveBeenCalled();
  });

  it('signs out when Firebase refuses to mint a token for a user it still holds', async () => {
    /*
     * A revoked, disabled or deleted account: `auth.currentUser` is still
     * there, but getIdToken throws, so the request goes out bare and is
     * refused. Judging only on "did we send a token" would read this as an
     * anonymous request and leave the user sitting in a signed-in looking app
     * where every request fails.
     */
    getIdToken.mockImplementation(async () => {
      throw new Error('auth/user-token-expired');
    });
    const sent = stubFetch(() => ({ ok: false }));

    await expect(api.getUsersMinimal()).rejects.toThrow(api.EXPIRED_SESSION_MESSAGE);

    expect(sent).toEqual([undefined, undefined]);
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('surfaces the status on the error so callers can tell a 401 from a 500', async () => {
    stubFetch(() => ({ ok: false, status: 404, body: { message: 'Nope' } }));

    const error = await api.getUsersMinimal().catch((e) => e);

    expect(error).toBeInstanceOf(api.ApiError);
    expect(error.status).toBe(404);
  });
});
