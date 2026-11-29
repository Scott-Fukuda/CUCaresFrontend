import React from 'react';

/**
 * A card-shaped placeholder for the opportunities feed.
 *
 * The feed used to show a centred "Loading..." line, which gave no sense of
 * what was about to appear and made the page jump once it did. These occupy
 * roughly the space a real card will, so the layout settles instead of
 * reflowing.
 */
const OpportunityCardSkeleton: React.FC = () => (
  <div
    className="bg-white rounded-2xl shadow-lg overflow-hidden animate-pulse"
    aria-hidden="true"
  >
    <div className="h-40 bg-gray-200" />
    <div className="p-5 space-y-3">
      <div className="h-3 w-1/3 rounded bg-gray-200" />
      <div className="h-5 w-4/5 rounded bg-gray-200" />
      <div className="h-3 w-2/3 rounded bg-gray-200" />
      <div className="h-3 w-1/2 rounded bg-gray-200" />
      <div className="flex items-center gap-2 pt-2">
        <div className="h-8 w-8 rounded-full bg-gray-200" />
        <div className="h-8 w-8 rounded-full bg-gray-200" />
        <div className="h-8 w-8 rounded-full bg-gray-200" />
      </div>
      <div className="h-10 w-full rounded-lg bg-gray-200" />
    </div>
  </div>
);

/** `count` skeleton cards, for a feed whose length isn't known yet. */
export const OpportunityCardSkeletonGrid: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <>
    {Array.from({ length: count }, (_, i) => (
      <OpportunityCardSkeleton key={`skeleton-${i}`} />
    ))}
  </>
);

export default OpportunityCardSkeleton;
