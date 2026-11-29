import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('./firebase-config', () => ({ auth: { currentUser: null } }));

let splitEasternDateTime: typeof import('./api')['splitEasternDateTime'];

beforeEach(async () => {
  ({ splitEasternDateTime } = await import('./api'));
});

describe('splitEasternDateTime', () => {
  it('converts a UTC timestamp to Eastern date and time', () => {
    // 15:00 UTC in December is 10:00 EST.
    expect(splitEasternDateTime('2026-12-05T15:00:00Z')).toEqual({
      date: '2026-12-05',
      time: '10:00:00',
    });
  });

  it('applies daylight saving time', () => {
    // 15:00 UTC in July is 11:00 EDT.
    expect(splitEasternDateTime('2026-07-05T15:00:00Z')).toEqual({
      date: '2026-07-05',
      time: '11:00:00',
    });
  });

  it('rolls the date back when the Eastern conversion crosses midnight', () => {
    expect(splitEasternDateTime('2026-12-05T02:00:00Z')).toEqual({
      date: '2026-12-04',
      time: '21:00:00',
    });
  });

  it.each([undefined, null, '', 'not-a-date', {}, NaN])(
    'returns empty strings rather than an undefined time for %s',
    (value) => {
      // The regression this guards: `toLocaleString` on an invalid date yields
      // the single string "Invalid Date", so destructuring left `time`
      // undefined. Callers then did `time.split(':')`, which threw during
      // render and unmounted the whole app.
      const result = splitEasternDateTime(value);

      expect(result).toEqual({ date: '', time: '' });
      expect(typeof result.time).toBe('string');
      expect(typeof result.date).toBe('string');
    }
  );
});
