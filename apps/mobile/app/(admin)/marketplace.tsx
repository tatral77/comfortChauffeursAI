import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Chips, Empty, Field, Notice, Pill, PromptModal, Row, SectionTitle, label, useAction, useLoad } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';

/**
 * Dispatch groups and preferred suppliers. Being preferred never skips the checks: a supplier still needs an approved,
 * in-date vehicle that fits the group.
 */
export default function AdminMarketplaceScreen() {
  const groups = useLoad(() => adminApi.groups());
  const [sel, setSel] = useState('');
  const members = useLoad(() => (sel ? adminApi.groupMembers(sel) : Promise.resolve(null)), [sel]);
  const act = useAction(() => { groups.reload(); members.reload(); });
  const [suspend, setSuspend] = useState<string | null>(null);
  const [note, setNote] = useState<{ id: string; text: string } | null>(null);
  const m = members.data;

  return (
    <AdminScreen title="Supplier groups" subtitle="Approve suppliers and set the preferred order" back onRefresh={() => { groups.pull(); members.reload(); }} refreshing={groups.refreshing} loading={groups.loading && !groups.data} error={groups.error} onRetry={groups.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      <Chips options={(groups.data || []).map((g: any) => ({ value: g.id, label: `${g.name} (${g.approved_members})` }))} value={sel} onChange={setSel} />
      {!sel && <Empty text="Choose a group." />}
      {sel && m && (
        <>
          <Btn title="Find eligible suppliers" variant="secondary" loading={act.busy === 'sync'} onPress={() => act.run('sync', async () => { const r = await adminApi.syncGroup(sel); act.setNotice({ type: 'success', text: `${r.added} supplier(s) added as pending. Approve them below.` }); }, 'Checked.')} />
          <SectionTitle>Suppliers</SectionTitle>
          {m.members.length === 0 && <Empty text="No suppliers in this group yet." />}
          {m.members.map((x: any) => (
            <Card key={x.id} accent={x.status === 'approved' ? '#34D399' : x.status === 'pending' ? '#FBBF24' : '#F87171'}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.white, fontWeight: '700' }}>{x.business_name}{x.is_preferred ? ` ★ #${x.preference_rank || ''}` : ''}</Text>
                <Pill text={label(x.status)} tone={x.status === 'approved' ? 'good' : x.status === 'pending' ? 'warn' : 'bad'} />
              </View>
              <Row k="Fitting vehicles" v={String(x.matching_vehicles)} />
              {!x.eligible && <Text style={{ color: '#F87171', fontSize: 12 }}>{x.eligibility_reasons.join('; ')}</Text>}
              {!!x.private_notes && <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Note: {x.private_notes}</Text>}
              <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
                {x.status !== 'approved' && x.status !== 'removed' && <Btn title="Approve" small variant="good" loading={act.busy === `a${x.id}`} onPress={() => act.run(`a${x.id}`, () => adminApi.updateGroupMember(sel, x.provider_id, { status: 'approved' }), 'Approved.')} />}
                {x.status === 'approved' && !x.is_preferred && <Btn title="Make preferred" small variant="secondary" onPress={() => act.run(`p${x.id}`, () => adminApi.updateGroupMember(sel, x.provider_id, { is_preferred: true, preference_rank: m.members.filter((y: any) => y.is_preferred).length + 1 }), 'Now preferred.')} />}
                {x.is_preferred && <Btn title="Not preferred" small variant="secondary" onPress={() => act.run(`p${x.id}`, () => adminApi.updateGroupMember(sel, x.provider_id, { is_preferred: false }), 'No longer preferred.')} />}
                {x.is_preferred && <Btn title="Move up" small variant="secondary" disabled={(x.preference_rank || 1) <= 1} onPress={() => act.run(`u${x.id}`, () => adminApi.updateGroupMember(sel, x.provider_id, { preference_rank: Math.max(1, (x.preference_rank || 2) - 1) }), 'Moved up.')} />}
                <Btn title="Note" small variant="secondary" onPress={() => setNote({ id: x.provider_id, text: x.private_notes || '' })} />
                {x.status === 'approved' && <Btn title="Suspend" small variant="danger" onPress={() => setSuspend(x.provider_id)} />}
              </View>
            </Card>
          ))}
          {m.preferred_chauffeurs.length > 0 && (
            <>
              <SectionTitle>Preferred company chauffeurs</SectionTitle>
              {m.preferred_chauffeurs.map((c: any) => <Text key={c.id} style={{ color: colors.white }}>#{c.preference_rank} {c.callsign} {c.full_name}</Text>)}
            </>
          )}
        </>
      )}
      <PromptModal visible={!!suspend} title="Suspend this supplier?" message="They stop receiving new work from this group." inputLabel="Reason" required confirmLabel="Suspend" danger onCancel={() => setSuspend(null)}
        onConfirm={async (t) => { const id = suspend!; setSuspend(null); await act.run('s', () => adminApi.updateGroupMember(sel, id, { status: 'suspended', reason: t }), 'Suspended.'); }} />
      <PromptModal visible={!!note} title="Private note" message="Staff only. Suppliers never see it." inputLabel="Note" initial={note?.text} confirmLabel="Save" onCancel={() => setNote(null)}
        onConfirm={async (t) => { const n = note!; setNote(null); await act.run('n', () => adminApi.updateGroupMember(sel, n.id, { private_notes: t }), 'Saved.'); }} />
    </AdminScreen>
  );
}
