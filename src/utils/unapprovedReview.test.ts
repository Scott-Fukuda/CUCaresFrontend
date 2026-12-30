import { describe, it, expect } from 'vitest';
import { groupUnapprovedForReview, reviewRowName } from './unapprovedReview';
import { Opportunity, MultiOpp } from '../types';

const opp = (over: Partial<Opportunity> & { id: number }): Opportunity =>
  ({ name: `opp${over.id}`, description: '', date: '2026-08-20', time: '12:00:00',
     duration: 1, total_slots: 10, imageUrl: '', points: 10, causes: [], tags: [],
     address: '', comments: [], qualifications: [], visibility: [], approved: false,
     allow_carpool: false, carpool_id: '', involved_users: [], ...over } as Opportunity);

const series = (over: Partial<MultiOpp> & { id: number }): MultiOpp =>
  ({ name: `series${over.id}`, date: '2026-08-20', time: '12:00:00', days_of_week: [],
     week_recurrences: 1, visibility: [], opportunities: [], approved: false,
     ...over } as MultiOpp);

const shape = (rows: ReturnType<typeof groupUnapprovedForReview>) =>
  rows.map((r) => ({ key: r.key, ids: r.occurrences.map((o) => o.id) }));

describe('grouping unapproved opportunities for review', () => {
  it('leaves a standalone opportunity as its own row', () => {
    expect(shape(groupUnapprovedForReview([opp({ id: 1 }), opp({ id: 2 })]))).toEqual([
      { key: 'opp-1', ids: [1] },
      { key: 'opp-2', ids: [2] },
    ]);
  });

  it('collapses every date of a series into one row', () => {
    const rows = groupUnapprovedForReview([
      opp({ id: 1, multiopp_id: 9 }),
      opp({ id: 2, multiopp_id: 9 }),
      opp({ id: 3, multiopp_id: 9 }),
    ]);
    expect(shape(rows)).toEqual([{ key: 'multiopp-9', ids: [1, 2, 3] }]);
  });

  it('keeps separate series apart, and apart from standalone events', () => {
    const rows = groupUnapprovedForReview([
      opp({ id: 1, multiopp_id: 9 }),
      opp({ id: 2 }),
      opp({ id: 3, multiopp_id: 10 }),
      opp({ id: 4, multiopp_id: 9 }),
    ]);
    expect(shape(rows)).toEqual([
      { key: 'multiopp-9', ids: [1, 4] },
      { key: 'opp-2', ids: [2] },
      { key: 'multiopp-10', ids: [3] },
    ]);
  });

  it('groups on the nested series record when there is no multiopp_id', () => {
    const rows = groupUnapprovedForReview([
      opp({ id: 1, multiopp: series({ id: 9 }) }),
      opp({ id: 2, multiopp: series({ id: 9 }) }),
    ]);
    expect(shape(rows)).toEqual([{ key: 'multiopp-9', ids: [1, 2] }]);
  });

  it('orders a series by date whatever order the backend sent', () => {
    const rows = groupUnapprovedForReview([
      opp({ id: 1, multiopp_id: 9, date: '2026-09-15' }),
      opp({ id: 2, multiopp_id: 9, date: '2026-08-01' }),
      opp({ id: 3, multiopp_id: 9, date: '2026-08-22' }),
    ]);
    expect(rows[0].occurrences.map((o) => o.date)).toEqual([
      '2026-08-01',
      '2026-08-22',
      '2026-09-15',
    ]);
  });

  // The row order is what the table renders, so it must not depend on which
  // rows happen to be series -- otherwise approving one reshuffles the rest.
  it('preserves the order the opportunities arrived in', () => {
    const rows = groupUnapprovedForReview([
      opp({ id: 5 }),
      opp({ id: 6, multiopp_id: 9 }),
      opp({ id: 7 }),
    ]);
    expect(rows.map((r) => r.key)).toEqual(['opp-5', 'multiopp-9', 'opp-7']);
  });

  it('names a series by the series, and a standalone event by itself', () => {
    const [withRecord, withoutRecord, standalone] = groupUnapprovedForReview([
      opp({ id: 1, multiopp_id: 9, multiopp: series({ id: 9, name: 'Soup Kitchen Fridays' }) }),
      opp({ id: 2, multiopp_id: 10, name: 'Tutoring' }),
      opp({ id: 3, name: 'Park Cleanup' }),
    ]);
    expect(reviewRowName(withRecord)).toBe('Soup Kitchen Fridays');
    expect(reviewRowName(withoutRecord)).toBe('Tutoring');
    expect(reviewRowName(standalone)).toBe('Park Cleanup');
  });

  it('has no rows for an empty queue', () => {
    expect(groupUnapprovedForReview([])).toEqual([]);
  });
});
