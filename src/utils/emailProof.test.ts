import { describe, it, expect } from 'vitest';
import { hasProvenEmail } from './emailProof';

describe('hasProvenEmail', () => {
  it('trusts a Google sign-in even before Firebase marks the address verified', () => {
    // Google authenticates the address itself, so the unverified flag that
    // comes back on some federated accounts is not evidence of anything.
    expect(hasProvenEmail({ providerId: 'google.com', emailVerified: false })).toBe(true);
  });

  it('rejects a self-asserted address from a non-vouching provider', () => {
    // The case the domain shortcut used to wave through: anyone could type a
    // campus address at a password prompt and be approved by its domain.
    expect(hasProvenEmail({ providerId: 'password', emailVerified: false })).toBe(false);
  });

  it('accepts a non-vouching provider once the address is verified', () => {
    // How an email-link sign-in, or a password account that completed
    // verification, earns the same trust.
    expect(hasProvenEmail({ providerId: 'password', emailVerified: true })).toBe(true);
  });

  it('rejects a missing provider rather than failing open', () => {
    // providerData can be empty; an unknown provider must not be trusted.
    expect(hasProvenEmail({ providerId: '', emailVerified: false })).toBe(false);
  });
});
