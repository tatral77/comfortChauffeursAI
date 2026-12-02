'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Star } from 'lucide-react';
import { checkPartnerGroups, dispatchRequest, getPartnerGroups, updateGroupMember } from '@/lib/api';
import { useDialogs } from '@/components/DialogProvider';
import { LoadingState } from '@/components/LoadingState';

/**
 * Supplier groups for one partner: every group, whether the partner qualifies (and why not), and the staff actions. A partner
 * cannot be added until an approved, in-date vehicle of theirs fits the group; the server enforces this, not just this screen.
 */
export default function PartnerGroupsPanel({ providerId, partnerName, canEdit, onChanged }: { providerId: string; partnerName: string; canEdit: boolean; onChanged?: () => void }) {
  const dlg = useDialogs();
  const [rows, setRows] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      setRows((await getPartnerGroups(providerId)) as any[]);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load the groups.');
    }
  }, [providerId]);

  useEffect(() => { load(); }, [load]);

  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try {
      await fn();
      dlg.notify(done, 'success');
      await load();
      onChanged?.();
    } catch (e: any) {
      dlg.notify(e?.message || 'That did not work.', 'error');
    } finally {
      setBusy('');
    }
  };

  const check = async () => {
    setBusy('check');
    try {
      const r: any = await checkPartnerGroups(providerId);
      dlg.notify(r.joined.length ? `Added to: ${r.joined.join(', ')}.` : r.eligible.length ? `Eligible for: ${r.eligible.join(', ')}. Auto-join is ${r.mode === 'off' ? 'off' : 'on, but the group may have opted out'}.` : 'No new groups fit this partner yet.', 'info');
      await load();
      onChanged?.();
    } catch (e: any) {
      dlg.notify(e?.message || 'Could not check.', 'error');
    } finally {
      setBusy('');
    }
  };

  if (error) return <div role="alert" className="pm-error">{error}</div>;
  if (!rows) return <LoadingState message="Loading groups..." />;

  const remove = async (g: any) => {
    const reason = await dlg.prompt({ title: `Remove ${partnerName} from ${g.name}`, inputLabel: 'Reason (kept in the history)', required: true, minLength: 5, confirmLabel: 'Remove', danger: true });
    if (!reason) return;
    run(`rm${g.groupId}`, () => updateGroupMember(g.groupId, providerId, { status: 'removed', reason }), 'Removed from the group.');
  };

  return (
    <div>
      <div className="pm-card-head">
        <p className="pm-sub" style={{ margin: 0 }}>A partner can only join a group once an approved, in-date vehicle of theirs fits it.</p>
        {canEdit && <button type="button" className="btn btn-outline pm-btn" onClick={check} disabled={busy === 'check'}><RefreshCw size={14} aria-hidden="true" /> {busy === 'check' ? 'Checking...' : 'Check groups now'}</button>}
      </div>
      {rows.length === 0 && <p className="pm-empty">There are no active supplier groups yet. Create them in Supplier Marketplace.</p>}
      <div className="pm-table-wrap">
        {rows.length > 0 && (
          <table className="pm-table">
            <thead><tr><th>Group</th><th>Needs</th><th>Partner</th><th>Actions</th></tr></thead>
            <tbody>
              {rows.map((g) => {
                const m = g.membership;
                const inGroup = m && (m.status === 'approved' || m.status === 'pending');
                return (
                  <tr key={g.groupId}>
                    <td><strong>{g.name}</strong>{!g.autoMembership && <div className="pm-sub">manual joining only</div>}</td>
                    <td className="pm-sub">{[g.vehicleCategory, g.vehicleMake, g.vehicleModel].filter(Boolean).join(' ') || 'any vehicle'}{g.serviceArea ? ` · ${g.serviceArea}` : ''}</td>
                    <td>
                      {m ? <span className={`pm-chip pm-${m.status === 'approved' ? 'good' : m.status === 'pending' ? 'warn' : 'bad'}`}>{m.status}</span> : <span className="pm-sub">not in group</span>}
                      {m?.isPreferred && <span className="pm-chip pm-gold"><Star size={11} aria-hidden="true" /> preferred</span>}
                      {m?.status === 'removed' || m?.status === 'suspended' ? <div className="pm-sub">{m.reason}</div> : null}
                      {!g.eligible && <ul className="pm-gaps">{g.reasons.map((r: string) => <li key={r}>{r}</li>)}</ul>}
                      {g.eligible && !inGroup && <div className="pm-sub pm-good-text">Eligible ({g.matchingVehicles} vehicle{g.matchingVehicles === 1 ? '' : 's'})</div>}
                    </td>
                    <td>
                      {canEdit && (
                        <div className="pm-vact">
                          {!inGroup && g.eligible && <button type="button" className="btn btn-primary pm-btn" disabled={!!busy} onClick={() => run(`add${g.groupId}`, () => dispatchRequest('POST', `/admin/dispatch-groups/${g.groupId}/members`, { provider_id: providerId }), 'Added and approved.')}>Add to group</button>}
                          {m?.status === 'pending' && <button type="button" className="btn btn-primary pm-btn" disabled={!!busy || !g.eligible} onClick={() => run(`ap${g.groupId}`, () => updateGroupMember(g.groupId, providerId, { status: 'approved' }), 'Approved.')}>Approve</button>}
                          {m?.status === 'approved' && <button type="button" className="btn btn-outline pm-btn" disabled={!!busy} onClick={() => run(`pf${g.groupId}`, () => updateGroupMember(g.groupId, providerId, m.isPreferred ? { is_preferred: false } : { is_preferred: true, preference_rank: m.rank || 10 }), m.isPreferred ? 'No longer preferred.' : 'Marked preferred.')}>{m.isPreferred ? 'Not preferred' : 'Prefer'}</button>}
                          {inGroup && <button type="button" className="btn btn-outline pm-btn pm-danger" disabled={!!busy} onClick={() => remove(g)}>Remove</button>}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
