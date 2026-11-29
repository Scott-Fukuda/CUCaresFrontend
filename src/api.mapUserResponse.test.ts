import { describe, it, expect, vi, beforeEach } from 'vitest';

// api.ts touches Firebase at import time; nothing here needs a real one.
vi.mock('./firebase-config', () => ({ auth: { currentUser: null } }));

let mapUserResponse: typeof import('./api')['mapUserResponse'];

beforeEach(async () => {
  ({ mapUserResponse } = await import('./api'));
});

/** A user exactly as the backend sends it. */
const backendUser = {
  id: 7,
  name: 'Ada Lovelace',
  email: 'ada@cornell.edu',
  phone: '555-0100',
  points: 120,
  profile_image: null,
  bio: 'Analytical engines.',
  // The backend's names for these differ from the app's.
  friends: [8, 9],
  organizations: [{ id: 1, name: 'Loaves & Fishes' }, { id: 2, name: 'Second Wind' }],
  interests: ['Education'],
  admin: false,
  gender: 'female',
  graduation_year: '2027',
  academic_level: 'Junior',
  major: 'Computer Science',
  birthday: '2004-12-10',
  car_seats: 4,
  carpool_waiver_signed: true,
  subscribed: true,
  heard_about: 'Friend',
};

describe('mapUserResponse', () => {
  it('renames the backend fields the app spells differently', () => {
    const user = mapUserResponse(backendUser);

    expect(user.friendIds).toEqual([8, 9]);
    expect(user.organizationIds).toEqual([1, 2]);
    expect(user.graduationYear).toBe('2027');
    expect(user.academicLevel).toBe('Junior');
  });

  it('never leaves the collection fields undefined', () => {
    // The regression this guards: `getUserByEmail` returned the raw payload,
    // so the signed-in user had no `friendIds`, and ProfilePage's
    // `user.friendIds.length` threw as soon as it rendered.
    const sparse = mapUserResponse({ id: 7, name: 'Ada', email: 'ada@cornell.edu' });

    expect(sparse.friendIds).toEqual([]);
    expect(sparse.organizationIds).toEqual([]);
    expect(sparse.interests).toEqual([]);
    expect(sparse.points).toBe(0);
    expect(sparse.bio).toBe('');
  });

  it('carries through the fields /users/minimal cannot supply', () => {
    const user = mapUserResponse(backendUser);

    expect(user.interests).toEqual(['Education']);
    expect(user.major).toBe('Computer Science');
    expect(user.birthday).toBe('2004-12-10');
    expect(user.bio).toBe('Analytical engines.');
  });

  it('accepts a payload that already uses the app spellings', () => {
    const user = mapUserResponse({
      id: 7,
      name: 'Ada',
      email: 'ada@cornell.edu',
      friendIds: [8],
      organizationIds: [3],
      graduationYear: '2027',
      academicLevel: 'Junior',
    });

    expect(user.friendIds).toEqual([8]);
    expect(user.organizationIds).toEqual([3]);
    expect(user.graduationYear).toBe('2027');
    expect(user.academicLevel).toBe('Junior');
  });
});
