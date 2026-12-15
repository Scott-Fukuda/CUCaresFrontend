import { Opportunity } from '../types';

/**
 * One row of the admin's unapproved-opportunities table.
 *
 * `occurrences` is every opportunity the row stands for: a single-date event
 * has exactly one, a recurring series has one per date. `representative` is
 * the occurrence the shared columns (organization, creator, submitter) are
 * read from -- they are identical across a series, since the whole series was
 * submitted in one go.
 */
export interface UnapprovedReviewRow {
  key: string;
  representative: Opportunity;
  occurrences: Opportunity[];
  /** Set only for a series: the name of the series itself. */
  seriesName?: string;
}

/** What to call a review row in headings, confirmations and the table. */
export const reviewRowName = (row: UnapprovedReviewRow): string =>
  row.seriesName ?? row.representative.name;

/**
 * Collapses unapproved opportunities into one row per *event*.
 *
 * A recurring submission is stored as one opportunity per date, all
 * unapproved, so a weekly event for a term filled the review table with a
 * dozen identical-looking rows that had to be ticked and approved one by one.
 *
 * This is presentation only. The caller still selects, approves and deletes by
 * individual opportunity id, so nothing downstream has to learn about series;
 * a series row simply stands for all of its occurrence ids at once.
 *
 * Input order is preserved, so the table does not reshuffle when a row is
 * removed. Occurrences within a series are sorted by date, since the range the
 * Date column shows has to be the real first and last.
 */
export const groupUnapprovedForReview = (
  opportunities: Opportunity[]
): UnapprovedReviewRow[] => {
  const rows: UnapprovedReviewRow[] = [];
  const seriesRowByMultioppId = new Map<number, UnapprovedReviewRow>();

  for (const opp of opportunities) {
    const seriesId = opp.multiopp_id ?? opp.multiopp?.id ?? null;

    if (seriesId === null) {
      rows.push({ key: `opp-${opp.id}`, representative: opp, occurrences: [opp] });
      continue;
    }

    const existing = seriesRowByMultioppId.get(seriesId);
    if (existing) {
      existing.occurrences.push(opp);
      continue;
    }

    const row: UnapprovedReviewRow = {
      key: `multiopp-${seriesId}`,
      representative: opp,
      occurrences: [opp],
      // The series name when the backend sent the nested record; otherwise the
      // occurrence's own name, which is what it was created from.
      seriesName: opp.multiopp?.name ?? opp.name,
    };
    seriesRowByMultioppId.set(seriesId, row);
    rows.push(row);
  }

  for (const row of rows) {
    if (row.occurrences.length > 1) {
      row.occurrences.sort((a, b) => a.date.localeCompare(b.date));
    }
  }

  return rows;
};
