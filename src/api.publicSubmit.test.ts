import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * The public submission routes exist so a nonprofit with no account can post an
 * opportunity. Two properties matter enough to pin down:
 *
 *   - No Firebase token is attached. A signed-in admin could be sitting in
 *     another tab; if these calls started picking up a token, the backend would
 *     treat the submission as authenticated and the no-account path would stop
 *     being exercised in testing.
 *   - The backend's own `message` reaches the caller. A 429 means "you have hit
 *     the rate limit, email us instead" and a 400 names the missing field;
 *     replacing either with a generic string strands the visitor.
 */

const getIdToken = vi.fn(async () => 'a-real-token');

vi.mock('./firebase-config', () => ({
  auth: {
    get currentUser() {
      return (globalThis as any).__fbUser ?? null;
    },
    authStateReady: async () => {},
  },
  signOut: async () => {},
}));

const ENDPOINT = 'http://127.0.0.1:8000';

type Call = {
  url: string;
  method?: string;
  headers: Record<string, string>;
  body: unknown;
};

/** Captures each request and replies with the given status/body. */
const stubFetch = (status: number, body: unknown) => {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: init?.method,
      headers: (init?.headers as Record<string, string> | undefined) ?? {},
      body: init?.body,
    });
    return {
      ok: status >= 200 && status < 300,
      status,
      statusText: String(status),
      headers: { get: () => 'application/json' },
      json: async () => body,
      text: async () => JSON.stringify(body),
    } as unknown as Response;
  });
  vi.stubGlobal('fetch', fn);
  return calls;
};

let api: typeof import('./api');

beforeEach(async () => {
  vi.stubEnv('VITE_ENDPOINT_URL', ENDPOINT);
  // A signed-in user is present on purpose: the public calls must ignore it.
  (globalThis as any).__fbUser = { getIdToken };
  getIdToken.mockClear();
  vi.resetModules();
  api = await import('./api');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  delete (globalThis as any).__fbUser;
});

const submission = () => {
  const form = new FormData();
  form.append('name', 'Food Bank Sorting');
  form.append('submitter_email', 'jane@foodbank.org');
  return form;
};

describe('public nonprofit submissions', () => {
  it('posts an opportunity without an Authorization header', async () => {
    const calls = stubFetch(201, { id: 7, approved: false });

    const created = await api.createPublicOpportunity(submission());

    expect(created).toEqual({ id: 7, approved: false });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(`${ENDPOINT}/api/public/opps`);
    expect(calls[0].method).toBe('POST');
    expect(calls[0].headers.Authorization).toBeUndefined();
    // Never ask Firebase for a token on this path.
    expect(getIdToken).not.toHaveBeenCalled();
  });

  it('posts a recurring opportunity to the public multiopp route', async () => {
    const calls = stubFetch(201, { multiopp: { id: 3 }, generated_opportunities: [] });

    await api.createPublicMultiOpportunity(submission());

    expect(calls[0].url).toBe(`${ENDPOINT}/api/public/multiopps`);
    expect(calls[0].headers.Authorization).toBeUndefined();
  });

  it('sends the form body untouched, so the browser sets the multipart boundary', async () => {
    const calls = stubFetch(201, { id: 1 });
    const form = submission();

    await api.createPublicOpportunity(form);

    expect(calls[0].body).toBe(form);
    // Setting Content-Type by hand here would omit the boundary and the
    // backend would parse no fields at all.
    expect(calls[0].headers['Content-Type']).toBeUndefined();
  });

  it('surfaces the rate-limit message rather than a generic failure', async () => {
    stubFetch(429, {
      message: 'Too many submissions from this network. Please try again later.',
    });

    await expect(api.createPublicOpportunity(submission())).rejects.toThrow(
      /Too many submissions/
    );
  });

  it('surfaces a validation message naming the missing field', async () => {
    stubFetch(400, { message: 'Please provide your contact email.' });

    await expect(api.createPublicOpportunity(submission())).rejects.toThrow(
      'Please provide your contact email.'
    );
  });

  it('falls back to a readable error when the body carries no message', async () => {
    stubFetch(503, {});

    await expect(api.createPublicOpportunity(submission())).rejects.toThrow(
      'Failed to submit opportunity'
    );
  });

  it('does not choke when the error body is not JSON at all', async () => {
    const fn = vi.fn(async () => ({
      ok: false,
      status: 502,
      statusText: 'Bad Gateway',
      headers: { get: () => 'text/html' },
      json: async () => {
        throw new Error('not json');
      },
      text: async () => '<html>nope</html>',
    } as unknown as Response));
    vi.stubGlobal('fetch', fn);

    await expect(api.createPublicOpportunity(submission())).rejects.toThrow(
      'Failed to submit opportunity'
    );
  });

  it('unwraps the org list for the visibility picker, unauthenticated', async () => {
    const calls = stubFetch(200, {
      organizations: [
        { id: 1, name: 'Alpha', type: 'Fraternity' },
        { id: 2, name: 'Beta', type: 'Club' },
      ],
    });

    const orgs = await api.getPublicOrgs();

    expect(orgs.map((o) => o.name)).toEqual(['Alpha', 'Beta']);
    expect(calls[0].url).toBe(`${ENDPOINT}/api/public/orgs`);
    expect(calls[0].headers.Authorization).toBeUndefined();
  });

  it('returns an empty list when the response has no organizations key', async () => {
    stubFetch(200, {});

    await expect(api.getPublicOrgs()).resolves.toEqual([]);
  });

  it('throws when the org list cannot be fetched, so the page can degrade', async () => {
    stubFetch(500, { message: 'boom' });

    await expect(api.getPublicOrgs()).rejects.toThrow('Failed to fetch organizations');
  });
});
