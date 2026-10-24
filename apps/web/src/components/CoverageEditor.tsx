'use client';

import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Save } from 'lucide-react';

interface Area { areaName: string; postcodes: string }

/** Edit the list of areas a partner covers (area name plus postcode starts such as TW6, W1, SW11). Groups with a service area use it. */
export default function CoverageEditor({ areas, onSave, readOnly }: { areas: Array<{ areaName: string; postcodes: string[] }>; onSave: (areas: Array<{ areaName: string; postcodes: string[] }>) => Promise<void>; readOnly?: boolean }) {
  const [rows, setRows] = useState<Area[]>([]);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setRows(areas.map((a) => ({ areaName: a.areaName, postcodes: (a.postcodes || []).join(', ') })));
    setDirty(false);
  }, [areas]);

  const edit = (i: number, k: keyof Area, v: string) => {
    setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
    setDirty(true);
  };

  const save = async () => {
    setBusy(true);
    try {
      await onSave(rows.filter((r) => r.areaName.trim()).map((r) => ({ areaName: r.areaName.trim(), postcodes: r.postcodes.split(',').map((c) => c.trim()).filter(Boolean) })));
      setDirty(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pm-cov">
      {rows.length === 0 && <p className="pm-empty">No areas set yet. Groups that name a service area (for example Heathrow) need a matching area here.</p>}
      {rows.map((r, i) => (
        <div key={i} className="pm-cov-row">
          <label className="pm-field"><span>Area name</span><input value={r.areaName} disabled={readOnly} onChange={(e) => edit(i, 'areaName', e.target.value)} placeholder="e.g. Heathrow Airport" /></label>
          <label className="pm-field"><span>Postcode starts (comma separated)</span><input value={r.postcodes} disabled={readOnly} onChange={(e) => edit(i, 'postcodes', e.target.value)} placeholder="TW6, TW14" /></label>
          {!readOnly && <button type="button" className="icon-btn icon-btn-danger pm-cov-del" aria-label={`Remove ${r.areaName || 'this area'}`} onClick={() => { setRows((x) => x.filter((_, j) => j !== i)); setDirty(true); }}><Trash2 size={16} aria-hidden="true" /></button>}
        </div>
      ))}
      {!readOnly && (
        <div className="pm-actions" style={{ justifyContent: 'flex-start' }}>
          <button type="button" className="btn btn-outline pm-btn" onClick={() => { setRows((x) => [...x, { areaName: '', postcodes: '' }]); setDirty(true); }}><Plus size={14} aria-hidden="true" /> Add an area</button>
          <button type="button" className="btn btn-primary pm-btn" disabled={!dirty || busy} onClick={save}><Save size={14} aria-hidden="true" /> {busy ? 'Saving...' : 'Save areas'}</button>
        </div>
      )}
    </div>
  );
}
