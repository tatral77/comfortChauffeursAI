import React from 'react';

/** Marks an explanation as provisional wording. Remove the label (or this component) when the final text is agreed. */
export function TempNote() {
  return <strong style={{ color: 'var(--color-gold)', fontWeight: 700 }}>Temporary note: </strong>;
}
