'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  listOpportunities,
  getOpportunity,
  approveOpportunityResponse,
  rejectOpportunityResponse,
  withdrawOpportunity,
  getOpportunityComparison,
  listDispatchGroups,
  createDispatchGroup,
  getGroupMembers,
  syncGroupEligibility,
  updateGroupMember,
  listGroupModels,
  setSupplierFavourite
} from '@/lib/api';
import { getStoredUser } from '@/lib/auth';
import { useDialogs } from '@/components/DialogProvider';
import { useLiveTick } from '@/lib/useLiveTick';

const panel: React.CSSProperties = { background: '#12171B', border: '1px solid #28313E', borderRadius: '10px', padding: '18px' };
const input: React.CSSProperties = { padding: '8px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px' };
const btn: React.CSSProperties = { padding: '6px 12px', background: '#1F2937', border: '1px solid #374151', color: '#F3F4F6', borderRadius: '6px', fontSize: '0.78rem', cursor: 'pointer' };
const gold: React.CSSProperties = { ...btn, background: '#D7B65D', color: '#0E1217', border: 'none', fontWeight: 700 };
const gbp = (p?: number | null) => (p == null ? '-' : `£${(p / 100).toFixed(2)}`);
const when = (v?: string | null) => (v ? new Date(v).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '-');

export default function MarketplacePage() {
  const dlg = useDialogs();
  const isAdmin = useMemo(() => !!getStoredUser()?.roles?.includes('admin'), []);
  const [tab, setTab] = useState<'opportunities' | 'groups'>('opportunities');
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const ok = (text: string) => setMessage({ type: 'ok', text });
  const err = (e: any) => setMessage({ type: 'err', text: e?.message || 'Something went wrong.' });

  // ---- opportunities
  const [status, setStatus] = useState('open');
  const [opps, setOpps] = useState<any[]>([]);
  const [open, setOpen] = useState<any | null>(null);
  const loadOpps = useCallback(async () => {
    try { setOpps(await listOpportunities(status || undefined)); } catch (e) { err(e); }
  }, [status]);
  const tick = useLiveTick();
  useEffect(() => { loadOpps(); }, [loadOpps, tick]);

  const [cmp, setCmp] = useState<any | null>(null);
  async function show(id: string) {
    try {
      const o = await getOpportunity(id);
      setOpen(o);
      setCmp(o.mode === 'fixed_rate' ? null : await getOpportunityComparison(id));
    } catch (e) { err(e); }
  }
  async function approve(o: any, q: any) {
    // A counter offer or a quotation is a judgement call: the rate is confirmed and the reason kept on record.
    const needsReason = o.mode !== 'fixed_rate' || q.is_counter;
    let agreedPence: number | undefined;
    if (q.is_counter) {
      const r = await dlg.prompt({ title: 'Confirm the agreed rate', message: `${q.business_name} asked for ${gbp(q.total_price_pence)}; you published ${gbp(o.offered_supplier_price_pence)}. The rate you confirm is what they are paid.`, inputLabel: 'Agreed rate (£)', defaultValue: (q.total_price_pence / 100).toFixed(2), type: 'number', multiline: false, required: true, confirmLabel: 'Next' });
      if (!r) return;
      agreedPence = Math.round(Number(r) * 100);
      if (!Number.isFinite(agreedPence) || agreedPence <= 0) { err({ message: 'Enter the rate in pounds, for example 130.00.' }); return; }
    }
    const reason = needsReason
      ? await dlg.prompt({ title: 'Award this job', message: `Award ${o.booking_reference} to ${q.business_name} for ${gbp(agreedPence ?? q.total_price_pence)}? The other suppliers are told straight away.`, inputLabel: 'Why is this the best overall choice? (kept on record)', required: true, confirmLabel: 'Award' })
      : 'Approved by dispatch';
    if (!reason) return;
    try { await approveOpportunityResponse(o.id, q.id, reason, agreedPence); ok('Awarded. The winner and the other suppliers have been told.'); await show(o.id); await loadOpps(); } catch (e) { err(e); }
  }
  async function reject(o: any, q: any) {
    const why = await dlg.prompt({ title: 'Reject this quotation', message: `Why reject ${q.business_name}?`, inputLabel: 'Reason', required: true, confirmLabel: 'Reject', danger: true });
    if (!why) return;
    try { await rejectOpportunityResponse(o.id, q.id, why); await show(o.id); } catch (e) { err(e); }
  }
  async function withdraw(o: any) {
    const why = await dlg.prompt({ title: 'Withdraw this opportunity', message: 'Suppliers stop seeing it at once.', inputLabel: 'Why is it being withdrawn?', required: true, confirmLabel: 'Withdraw', danger: true });
    if (!why) return;
    try { await withdrawOpportunity(o.id, why); ok('Withdrawn.'); setOpen(null); await loadOpps(); } catch (e) { err(e); }
  }

  // ---- groups
  const [groups, setGroups] = useState<any[]>([]);
  const [group, setGroup] = useState<any | null>(null);
  const [members, setMembers] = useState<any | null>(null);
  const [newGroup, setNewGroup] = useState({ name: '', vehicle_category: '', vehicle_make: '', vehicle_model: '', service_area: '' });
  const [models, setModels] = useState<any[]>([]);
  useEffect(() => { listGroupModels().then(setModels).catch(() => setModels([])); }, [groups.length]);
  const loadGroups = useCallback(async () => {
    try { setGroups(await listDispatchGroups()); } catch (e) { err(e); }
  }, []);
  useEffect(() => { loadGroups(); }, [loadGroups]);
  async function pickGroup(g: any) {
    setGroup(g);
    try { setMembers(await getGroupMembers(g.id)); } catch (e) { err(e); }
  }
  async function member(m: any, patch: Record<string, unknown>) {
    try { await updateGroupMember(group.id, m.provider_id, patch); setMembers(await getGroupMembers(group.id)); await loadGroups(); } catch (e) { err(e); }
  }
  async function suspend(m: any) {
    const why = await dlg.prompt({ title: 'Suspend this supplier', message: `${m.business_name} stops receiving new work from this group.`, inputLabel: 'Reason', required: true, confirmLabel: 'Suspend', danger: true });
    if (why) await member(m, { status: 'suspended', reason: why });
  }
  async function notes(m: any) {
    const text = await dlg.prompt({ title: 'Private note', message: 'Staff only. It is never shown to the supplier.', inputLabel: 'Note', defaultValue: m.private_notes || '', confirmLabel: 'Save note' });
    if (text !== null) await member(m, { private_notes: text });
  }
  async function sync() {
    try { const r = await syncGroupEligibility(group.id); ok(`${r.added} eligible supplier(s) added as pending. Approve them to include them.`); setMembers(await getGroupMembers(group.id)); await loadGroups(); } catch (e) { err(e); }
  }
  async function createGroup(e: React.FormEvent) {
    e.preventDefault();
    try {
      const body = Object.fromEntries(Object.entries(newGroup).filter(([, v]) => v));
      await createDispatchGroup(body);
      setNewGroup({ name: '', vehicle_category: '', vehicle_make: '', vehicle_model: '', service_area: '' });
      ok('Group created.');
      await loadGroups();
    } catch (e2) { err(e2); }
  }

  return (
    <div>
      <h1 style={{ fontFamily: 'Taviraj, serif', fontSize: '2rem', color: '#F3F4F6', margin: 0 }}>Supplier Marketplace</h1>
      <p style={{ color: '#9CA3AF', margin: '4px 0 18px 0' }}>
        Publish unassigned jobs to approved suppliers, approve who gets them, and manage dispatch groups and preferred suppliers. Publish a job from the Dispatch page.
      </p>
      {message && (
        <div role="status" style={{ padding: '10px 14px', borderRadius: '8px', marginBottom: '16px', border: `1px solid ${message.type === 'ok' ? '#10B981' : '#EF4444'}`, color: message.type === 'ok' ? '#6EE7B7' : '#FCA5A5', background: message.type === 'ok' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)' }}>
          {message.text}
        </div>
      )}
      <div role="tablist" style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
        {(['opportunities', 'groups'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} style={{ ...btn, borderColor: tab === t ? '#D7B65D' : '#374151', color: tab === t ? '#D7B65D' : '#E5E7EB' }}>
            {t === 'opportunities' ? 'Opportunities' : 'Groups and suppliers'}
          </button>
        ))}
      </div>

      {tab === 'opportunities' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) minmax(420px, 2.2fr)', gap: '18px' }}>
          <div style={panel}>
            <label style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>Status{' '}
              <select value={status} onChange={(e) => setStatus(e.target.value)} style={input}>
                <option value="">All</option><option value="open">Open</option><option value="awarded">Awarded</option><option value="expired">Expired</option><option value="withdrawn">Withdrawn</option>
              </select>
            </label>
            <div style={{ display: 'grid', gap: '8px', marginTop: '12px' }}>
              {opps.length === 0 && <div style={{ color: '#9CA3AF' }}>None.</div>}
              {opps.map((o) => (
                <button key={o.id} onClick={() => show(o.id)} style={{ ...btn, textAlign: 'left', padding: '10px', borderColor: open?.id === o.id ? '#D7B65D' : '#374151' }}>
                  <div><strong style={{ color: '#D7B65D' }}>{o.short_code}</strong> &middot; {o.booking_reference} &middot; {o.status}</div>
                  <div style={{ color: '#9CA3AF' }}>{o.group_name} &middot; {o.mode.replace(/_/g, ' ')} {o.offered_supplier_price_pence ? gbp(o.offered_supplier_price_pence) : ''}</div>
                  <div style={{ color: '#9CA3AF' }}>{o.recipients} suppliers, {o.viewed} viewed, {o.pending_responses} awaiting you</div>
                </button>
              ))}
            </div>
          </div>
          <div style={panel}>
            {!open ? <div style={{ color: '#9CA3AF' }}>Select an opportunity.</div> : (
              <div>
                <h2 style={{ color: '#F3F4F6', margin: '0 0 4px 0', fontSize: '1.1rem' }}>{open.short_code} &middot; {open.booking_reference}</h2>
                <div style={{ color: '#9CA3AF', fontSize: '0.85rem' }}>
                  {open.status.toUpperCase()} &middot; {(open.groups || []).map((g: { name: string }) => g.name).join(' + ') || open.group_name} &middot; {open.acceptance_method === 'first_accept' ? 'first eligible acceptance wins' : 'administrator approval'} &middot; deadline {when(open.quotation_deadline)}
                </div>
                {open.mode === 'fixed_rate' && (
                  <div style={{ color: '#E5E7EB', fontSize: '0.85rem' }}>
                    Published rate <strong style={{ color: '#81C784' }}>{gbp(open.offered_supplier_price_pence)}</strong>
                    {' '}&middot; included in the rate: {[open.included_charges?.congestionCharge && 'congestion charge', open.included_charges?.parking && 'parking', open.included_charges?.tolls && 'tolls'].filter(Boolean).join(', ') || 'nothing extra'}
                  </div>
                )}
                <div style={{ color: '#E5E7EB', margin: '8px 0' }}>
                  {open.public_summary?.pickupArea} &rarr; {open.public_summary?.destinationArea} &middot; {when(open.public_summary?.pickupAt)}
                </div>

                {cmp && cmp.quotations.length > 0 && (
                  <div style={{ marginTop: '14px', overflowX: 'auto' }}>
                    <h3 style={{ color: '#D7B65D', fontSize: '0.85rem', letterSpacing: '0.1em' }}>COMPARISON (VAT-INCLUSIVE TOTALS)</h3>
                    <p style={{ color: '#9CA3AF', fontSize: '0.78rem', margin: '0 0 8px 0' }}>{cmp.note}</p>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                      <thead>
                        <tr style={{ color: '#9CA3AF', textAlign: 'left' }}>
                          {['Supplier', 'Total', 'Vehicle', 'Availability', 'Track record', 'Conditions', ''].map((h) => <th key={h} style={{ padding: '6px', borderBottom: '1px solid #28313E' }}>{h}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {cmp.quotations.map((r: any) => (
                          <tr key={r.quotationId} style={{ verticalAlign: 'top', opacity: ['submitted', 'revised', 'accepted'].includes(r.status) ? 1 : 0.5 }}>
                            <td style={{ padding: '6px' }}><strong>{r.supplier}</strong>{r.preferred ? <span style={{ color: '#D7B65D' }}> ★ #{r.preferenceRank}</span> : ''}<div style={{ color: '#9CA3AF' }}>{r.status}, rev {r.revision}</div></td>
                            <td style={{ padding: '6px' }}>
                              <strong style={{ color: r.isLowest ? '#34D399' : '#F3F4F6' }}>{gbp(r.totalPricePence)}</strong>{r.isLowest ? ' (lowest)' : ''}
                              <div style={{ color: '#9CA3AF' }}>net {gbp(r.netPricePence)}, {r.vatNote}</div>
                              {r.differenceFromTargetPence != null && <div style={{ color: '#9CA3AF' }}>{r.differenceFromTargetPence > 0 ? '+' : ''}{gbp(r.differenceFromTargetPence)} vs target</div>}
                            </td>
                            <td style={{ padding: '6px' }}>
                              {r.vehicle ? <>{r.vehicle.name} ({r.vehicle.registration})<div style={{ color: r.vehicle.fitsPassengers && r.vehicle.fitsLuggage !== false ? '#34D399' : '#F87171' }}>{r.vehicle.seats} seats{r.vehicle.fitsPassengers ? ', fits' : ', too small'}{r.vehicle.fitsGroup === false ? ', not in group' : ''}</div></> : <span style={{ color: '#FBBF24' }}>not named</span>}
                              {r.proposedChauffeur ? <div style={{ color: '#9CA3AF' }}>driver named</div> : <div style={{ color: '#9CA3AF' }}>driver to be named</div>}
                            </td>
                            <td style={{ padding: '6px' }}>
                              {r.availabilityConfirmed ? 'Confirmed' : 'Not confirmed'}
                              {r.calendarFree === false && <div style={{ color: '#F87171' }}>calendar clash</div>}
                              {r.expiresAt && <div style={{ color: r.expired ? '#F87171' : '#9CA3AF' }}>{r.expired ? 'expired ' : 'valid to '}{when(r.expiresAt)}</div>}
                            </td>
                            <td style={{ padding: '6px' }}>
                              {r.rating.reviews ? `${r.rating.average}/5 (${r.rating.reviews})` : 'no reviews'}
                              <div style={{ color: '#9CA3AF' }}>{r.completedJobs} done, {r.cancelledJobs} cancelled, {r.declinedOrMissed} declined/missed</div>
                            </td>
                            <td style={{ padding: '6px', maxWidth: '200px' }}>
                              {r.conditions.includedWaitingMinutes != null && <div>{r.conditions.includedWaitingMinutes} min waiting</div>}
                              {r.conditions.includedDistanceOrHours && <div>{r.conditions.includedDistanceOrHours}</div>}
                              {r.conditions.additionalChargeConditions && <div style={{ color: '#FBBF24' }}>{r.conditions.additionalChargeConditions}</div>}
                              {r.conditions.notes && <div style={{ color: '#9CA3AF' }}>{r.conditions.notes}</div>}
                              {r.decisionReason && <div style={{ color: '#9CA3AF' }}>Reason: {r.decisionReason}</div>}
                            </td>
                            <td style={{ padding: '6px', whiteSpace: 'nowrap' }}>
                              {r.canAward && <button style={gold} onClick={() => approve(open, { id: r.quotationId, business_name: r.supplier, total_price_pence: r.totalPricePence })}>Award</button>}
                              {open.status === 'open' && ['submitted', 'revised'].includes(r.status) && <button style={{ ...btn, marginLeft: '4px' }} onClick={() => reject(open, { id: r.quotationId, business_name: r.supplier })}>Reject</button>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <h3 style={{ color: '#D7B65D', fontSize: '0.85rem', letterSpacing: '0.1em' }}>RESPONSES (STAFF ONLY)</h3>
                {open.quotations.length === 0 && <div style={{ color: '#9CA3AF' }}>No responses yet.</div>}
                {open.quotations.map((q: any) => (
                  <div key={q.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'center', padding: '8px 0', borderTop: '1px solid #28313E' }}>
                    <div><strong>{q.business_name}</strong> &middot; <span style={{ color: '#9CA3AF' }}>{q.status}</span>
                      <div style={{ fontSize: '0.82rem', color: '#E5E7EB' }}>
                        {open.mode === 'fixed_rate' && <>Published {gbp(q.published_rate_pence)} &middot; </>}
                        Asks <strong style={{ color: q.is_counter ? '#FBBF24' : '#81C784' }}>{gbp(q.requested_rate_pence ?? q.total_price_pence)}</strong>{q.is_counter ? ' (counter offer)' : ''}
                        {q.vehicle ? <> &middot; {q.vehicle.registration_plate} {q.vehicle.make} {q.vehicle.model}</> : ' · vehicle not named'}
                      </div>
                      {q.decision_reason && <div style={{ color: '#9CA3AF', fontSize: '0.78rem' }}>{q.decision_reason}</div>}
                    </div>
                    {open.status === 'open' && ['submitted', 'revised'].includes(q.status) && (
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <button style={gold} onClick={() => approve(open, q)}>Approve</button>
                        <button style={btn} onClick={() => reject(open, q)}>Reject</button>
                      </div>
                    )}
                  </div>
                ))}
                <h3 style={{ color: '#D7B65D', fontSize: '0.85rem', letterSpacing: '0.1em', marginTop: '14px' }}>SENT TO</h3>
                {open.recipients.map((r: any) => (
                  <div key={r.id} style={{ color: '#E5E7EB', fontSize: '0.85rem' }}>
                    {r.business_name} {r.source === 'preferred' ? '★' : ''} <span style={{ color: '#9CA3AF' }}>visible {when(r.visible_from)}{r.viewed_at ? `, viewed ${when(r.viewed_at)}` : ', not viewed'}</span>
                  </div>
                ))}
                {open.status === 'open' && <button style={{ ...btn, marginTop: '14px', borderColor: '#7F1D1D', color: '#F87171' }} onClick={() => withdraw(open)}>Withdraw opportunity</button>}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'groups' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) minmax(360px, 2fr)', gap: '18px' }}>
          <div style={panel}>
            <div style={{ display: 'grid', gap: '8px' }}>
              {groups.map((g) => (
                <button key={g.id} onClick={() => pickGroup(g)} style={{ ...btn, textAlign: 'left', padding: '10px', borderColor: group?.id === g.id ? '#D7B65D' : '#374151', opacity: g.is_active ? 1 : 0.6 }}>
                  <strong>{g.name}</strong>
                  <div style={{ color: '#9CA3AF' }}>{[g.vehicle_category, g.vehicle_make, g.vehicle_model, g.service_area].filter(Boolean).join(' / ') || 'Any vehicle'}</div>
                  <div style={{ color: '#9CA3AF' }}>{g.approved_members} approved, {g.pending_members} pending, {g.preferred_members} preferred</div>
                </button>
              ))}
            </div>
            {isAdmin && (
              <form onSubmit={createGroup} style={{ display: 'grid', gap: '6px', marginTop: '16px', borderTop: '1px solid #28313E', paddingTop: '12px' }}>
                <strong style={{ color: '#D7B65D', fontSize: '0.85rem' }}>New group</strong>
                <label style={{ color: '#9CA3AF', fontSize: '0.78rem' }}>Vehicle model (from the vehicle catalogue; one group per model)
                  <select
                    required
                    value={newGroup.vehicle_make && newGroup.vehicle_model ? `${newGroup.vehicle_make} ${newGroup.vehicle_model}` : ''}
                    onChange={(e) => {
                      const m = models.find((x) => x.name === e.target.value);
                      setNewGroup(m ? { ...newGroup, name: m.name, vehicle_make: m.make || '', vehicle_model: m.model || '', vehicle_category: '' } : { ...newGroup, name: '', vehicle_make: '', vehicle_model: '' });
                    }}
                    style={{ ...input, width: '100%' }}
                  >
                    <option value="">Choose a model...</option>
                    {models.map((m) => <option key={m.name} value={m.name} disabled={!!m.groupId}>{m.name}{m.groupId ? ' (has a group)' : ''}</option>)}
                  </select>
                </label>
                <input required placeholder="Group name" value={newGroup.name} onChange={(e) => setNewGroup({ ...newGroup, name: e.target.value })} style={input} />
                <input placeholder="Service area (optional)" value={newGroup.service_area} onChange={(e) => setNewGroup({ ...newGroup, service_area: e.target.value })} style={input} />
                <button style={gold} type="submit">Create group</button>
              </form>
            )}
          </div>
          <div style={panel}>
            {!members ? <div style={{ color: '#9CA3AF' }}>Select a group.</div> : (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <h2 style={{ margin: 0, color: '#F3F4F6', fontSize: '1.1rem' }}>{members.group.name}</h2>
                  <button style={btn} onClick={sync}>Find eligible suppliers</button>
                </div>
                <p style={{ color: '#9CA3AF', fontSize: '0.8rem' }}>
                  Suppliers need an approved, in-date vehicle that fits the group. Found suppliers start as pending until you approve them. Being preferred never skips these checks.
                </p>
                {members.members.length === 0 && <div style={{ color: '#9CA3AF' }}>No suppliers yet.</div>}
                {members.members.map((m: any) => (
                  <div key={m.id} style={{ borderTop: '1px solid #28313E', padding: '10px 0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                      <div>
                        <strong>{m.business_name}</strong> {m.is_favourite && <span style={{ color: '#D7B65D' }}>♥ favourite </span>}{m.is_preferred && <span style={{ color: '#D7B65D' }}>★ preferred{m.preference_rank ? ` #${m.preference_rank}` : ''}</span>}
                        <div style={{ color: m.status === 'approved' ? '#34D399' : '#FBBF24', fontSize: '0.8rem' }}>
                          {m.status}{m.suspended_reason ? `: ${m.suspended_reason}` : ''} &middot; {m.matching_vehicles} fitting vehicle(s)
                        </div>
                        {!m.eligible && <div style={{ color: '#F87171', fontSize: '0.78rem' }}>{m.eligibility_reasons.join('; ')}</div>}
                        {m.private_notes && <div style={{ color: '#9CA3AF', fontSize: '0.78rem' }}>Note: {m.private_notes}</div>}
                      </div>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'flex-start' }}>
                        {m.status !== 'approved' && m.status !== 'removed' && <button style={gold} onClick={() => member(m, { status: 'approved' })}>Approve</button>}
                        {m.status === 'approved' && !m.is_preferred && <button style={btn} onClick={() => member(m, { is_preferred: true, preference_rank: (members.members.filter((x: any) => x.is_preferred).length || 0) + 1 })}>Make preferred</button>}
                        {m.is_preferred && <button style={btn} onClick={() => member(m, { is_preferred: false })}>Not preferred</button>}
                        {m.is_preferred && <button style={btn} onClick={async () => { const r = await dlg.prompt({ title: 'Preference order', message: 'The supplier with order 1 is offered work first.', inputLabel: 'Order', defaultValue: String(m.preference_rank || 1), type: 'number', multiline: false, required: true, confirmLabel: 'Save order' }); if (r) member(m, { preference_rank: Number(r) }); }}>Order</button>}
                        <button style={btn} onClick={async () => { try { await setSupplierFavourite(m.provider_id, !m.is_favourite); setMembers(await getGroupMembers(group.id)); ok(m.is_favourite ? 'No longer a favourite.' : 'Marked as a favourite: they see new jobs first in every group they qualify for.'); } catch (e) { err(e); } }}>{m.is_favourite ? 'Remove favourite' : 'Favourite'}</button>
                        <button style={btn} onClick={() => notes(m)}>Note</button>
                        {m.status === 'approved' && <button style={{ ...btn, color: '#F87171' }} onClick={() => suspend(m)}>Suspend</button>}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
