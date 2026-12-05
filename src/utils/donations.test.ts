import { describe, it, expect } from 'vitest';
import { formatCents, formatDonationDate, parseDollarsToCents } from './donations';

describe('parsing a custom donation amount', () => {
  it('reads whole dollars', () => {
    expect(parseDollarsToCents('25')).toBe(2500);
  });

  it('reads dollars and cents without float rounding errors', () => {
    expect(parseDollarsToCents('19.99')).toBe(1999);
    expect(parseDollarsToCents('0.29')).toBe(29);
    expect(parseDollarsToCents('1.1')).toBe(110);
  });

  it('accepts a dollar sign, commas and surrounding spaces', () => {
    expect(parseDollarsToCents(' $1,250.50 ')).toBe(125050);
  });

  it('accepts a trailing decimal point while the donor is still typing', () => {
    expect(parseDollarsToCents('5.')).toBe(500);
  });

  it('rejects anything that is not a plain amount', () => {
    for (const bad of ['', 'abc', '-5', '5.999', '1e3', '5 dollars', '.', '$']) {
      expect(parseDollarsToCents(bad)).toBeNull();
    }
  });
});

describe('formatting cents', () => {
  it('always shows cents by default', () => {
    expect(formatCents(2500)).toBe('$25.00');
    expect(formatCents(1999)).toBe('$19.99');
  });

  it('drops .00 on whole dollars when compact', () => {
    expect(formatCents(2500, { compact: true })).toBe('$25');
    expect(formatCents(1999, { compact: true })).toBe('$19.99');
  });

  it('groups thousands', () => {
    expect(formatCents(1_000_000)).toBe('$10,000.00');
  });
});

describe('formatting donation dates', () => {
  it('treats the backend\'s naive timestamps as UTC', () => {
    // 2am UTC on the 6th is still the 5th in every US time zone.
    expect(formatDonationDate('2026-12-06T02:00:00')).toBe(
      new Date('2026-12-06T02:00:00Z').toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric',
      })
    );
  });

  it('is empty for a missing or unreadable date', () => {
    expect(formatDonationDate(null)).toBe('');
    expect(formatDonationDate('not a date')).toBe('');
  });
});
