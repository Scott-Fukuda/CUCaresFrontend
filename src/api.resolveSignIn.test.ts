import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import type { User } from './types';

// api.ts initializes Firebase at import time, which needs neither credentials
// nor a network here — only `auth.currentUser`, consulted when a request has
// no token of its own. resolveSignIn always passes one explicitly.
vi.mock('./firebase-config', () => ({
  auth: { currentUser: null },
}));

const ENDPOINT = 'http://127.0.0.1:8000';

type Handler = (url: string) => { ok: boolean; body?: unknown; json?: boolean };

/** Routes the three calls resolveSignIn makes, and records their order. */
const mockFetch = (handler: Handler, calls: string[]) =>
  vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const { ok, body = {}, json = true } = handler(url);
    return {
      ok,
      status: ok ? 200 : 404,
      statusText: ok ? 'OK' : 'Not Found',
      headers: { get: () => (json ? 'application/json' : 'text/html') },
      json: async () => body,
      text: async () => JSON.stringify(body),
    } as unknown as Response;
  });

const authenticated = { status: 'authenticated', user: { id: 7 } };

const route = (overrides: Partial<Record<'protected' | 'check' | 'email', ReturnType<Handler>>>): Handler =>
  (url) => {
    if (url.includes('/api/protected')) return overrides.protected ?? { ok: true, body: authenticated };
    if (url.includes('/api/users/check/')) return overrides.check ?? { ok: true, body: { exists: true } };
    if (url.includes('/api/users/email/')) return overrides.email ?? { ok: true, body: { id: 7, name: 'Ada' } };
    throw new Error(`unexpected request: ${url}`);
  };

let calls: string[];
let api: typeof import('./api');

beforeEach(async () => {
  vi.stubEnv('VITE_ENDPOINT_URL', ENDPOINT);
  calls = [];
  api = await import('./api');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('resolveSignIn', () => {
  it('returns the existing user, mapped into the app\'s shape', async () => {
    vi.stubGlobal('fetch', mockFetch(route({}), calls));

    const result = await api.resolveSignIn('ada@cornell.edu', 'tok');

    expect(result.status).toBe('authenticated');
    expect(result).toMatchObject({ user: { id: 7, name: 'Ada' } });
    // `getUserByEmail` runs the payload through `mapUserResponse`, so the
    // signed-in user arrives with the collection fields populated rather than
    // undefined.
    expect((result as { user: User }).user.friendIds).toEqual([]);
    expect((result as { user: User }).user.organizationIds).toEqual([]);
  });

  it('issues all three requests together rather than in series', async () => {
    // Each handler resolves on a later microtask tick. If the calls were still
    // chained, the second would not have been made until the first settled —
    // so all three appearing before any settles is the thing being asserted.
    const inFlight: Array<() => void> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        await new Promise<void>((resolve) => inFlight.push(resolve));
        const { ok, body } = route({})(url);
        return {
          ok,
          status: 200,
          statusText: 'OK',
          headers: { get: () => 'application/json' },
          json: async () => body,
          text: async () => JSON.stringify(body),
        } as unknown as Response;
      })
    );

    const pending = api.resolveSignIn('ada@cornell.edu', 'tok');
    // Let the synchronous part of all three requests run.
    await Promise.resolve();
    await Promise.resolve();

    expect(calls).toHaveLength(3);
    inFlight.forEach((resolve) => resolve());
    await pending;
  });

  it('sends a brand-new account to registration', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch(
        route({ check: { ok: true, body: { exists: false } }, email: { ok: false } }),
        calls
      )
    );

    await expect(api.resolveSignIn('new@cornell.edu', 'tok')).resolves.toEqual({
      status: 'needs-registration',
    });
  });

  it('rejects when the token does not verify, whatever the other two say', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch(route({ protected: { ok: true, body: { status: 'error', error: 'Invalid token' } } }), calls)
    );

    await expect(api.resolveSignIn('ada@cornell.edu', 'bad')).rejects.toThrow(
      /Token is invalid or expired/
    );
  });

  it('retries rather than re-registering a user the existence check vouches for', async () => {
    // getUserByEmail swallows failures and returns null, which is
    // indistinguishable from "no such user" — the retry is what keeps a
    // transient blip from pushing an established user into the signup form.
    let emailCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        if (url.includes('/api/users/email/')) {
          emailCalls += 1;
          const ok = emailCalls > 1;
          return {
            ok,
            status: ok ? 200 : 500,
            statusText: ok ? 'OK' : 'Server Error',
            headers: { get: () => 'application/json' },
            json: async () => ({ id: 7, name: 'Ada' }),
            text: async () => '',
          } as unknown as Response;
        }
        const { ok, body } = route({})(url);
        return {
          ok,
          status: 200,
          statusText: 'OK',
          headers: { get: () => 'application/json' },
          json: async () => body,
          text: async () => JSON.stringify(body),
        } as unknown as Response;
      })
    );

    const result = await api.resolveSignIn('ada@cornell.edu', 'tok');

    expect(emailCalls).toBe(2);
    expect(result.status).toBe('authenticated');
    expect(result).toMatchObject({ user: { id: 7, name: 'Ada' } });
  });

  it('does not strand a user when the existence check itself fails', async () => {
    vi.stubGlobal('fetch', mockFetch(route({ check: { ok: false } }), calls));

    // The user fetch succeeded, so the failed existence check is irrelevant.
    await expect(api.resolveSignIn('ada@cornell.edu', 'tok')).resolves.toMatchObject({
      status: 'authenticated',
      user: { id: 7, name: 'Ada' },
    });
  });
});
