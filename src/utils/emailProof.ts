/**
 * Whether a sign-in proves the user controls the email address it carries.
 *
 * This is pure policy and deliberately has no Firebase dependency, so it can
 * be read and tested on its own: `firebase-config` initializes an app at
 * import time, and anything importing it has to be mocked.
 */

/**
 * Providers that establish ownership of the address as part of signing in, by
 * handing us an address they authenticate themselves.
 *
 * A domain can only be read as proof of affiliation for these. With any other
 * provider the address is self-asserted, so `someone@cornell.edu` means no
 * more than that the user typed it into a box. Adding a provider here is a
 * claim that it authenticates the address — not merely that it is federated.
 */
export const EMAIL_VOUCHING_PROVIDERS = new Set(['google.com']);

/** The parts of a signed-in user this decision actually rests on. */
export interface EmailProofSubject {
  providerId: string;
  emailVerified: boolean;
}

/**
 * True for a vouching provider, and for any provider once Firebase has seen
 * the address verified — which is how an email-link sign-in, or a password
 * account that completed verification, qualifies.
 */
export const hasProvenEmail = ({ providerId, emailVerified }: EmailProofSubject): boolean =>
  EMAIL_VOUCHING_PROVIDERS.has(providerId) || emailVerified === true;
