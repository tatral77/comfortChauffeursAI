import React from 'react';

/**
 * Marks an explanation as provisional wording, with an id so it can be found, changed or removed by id.
 * The id is shown in the label and is also in the page as data-temp-note.
 *
 * Register of temporary notes:
 *   TN-01  /services/airport-transfers  how the airport reference rates are worked out (above the table)
 *   TN-02  /services/airport-transfers  car park and drop-off charges note (under the table)
 *   TN-03  /airports/[airport]          note under the airport rate table (all airport pages)
 *   TN-04  /services/hourly-hire        note under the hourly rate table
 *   TN-05  /our-fleet/[slug]            "Reference rates as published" line above the rates schedule
 *   TN-06  /our-fleet/[slug]            FAQ answer "How is the price worked out?" (plain text, same page)
 */
export function TempNote({ id }: { id: string }) {
  return (
    <strong data-temp-note={id} style={{ color: 'var(--color-gold)', fontWeight: 700 }}>
      Temporary note [{id}]:{' '}
    </strong>
  );
}
