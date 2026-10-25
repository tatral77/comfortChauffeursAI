import React, { useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { api } from '../api/client';
import { AdminScreen, Btn, Card, Empty, Field, Notice, Pill, Row, SectionTitle, fmtDate, label, statusTone, useAction, useLoad } from '../admin/ui';
import { PickedFile, pickDocument, uploadComplianceDocument } from '../uploads';
import { colors, spacing } from '../theme/tokens';

const show = (v: unknown) => (v === null || v === undefined || v === '' ? 'not set' : String(v));

/**
 * My details for an approved partner. The details are locked; to change one the partner ticks it, types the new value, says why and
 * attaches proof. Our team approves or rejects. Same rules as the website.
 */
export function PartnerDetails() {
  const q = useLoad(() => api.request<any>('/api/v1/supplier/changes'));
  const act = useAction(() => q.reload());
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [fileError, setFileError] = useState('');
  const d = q.data;
  const waiting = (d?.requests || []).find((r: any) => r.status === 'pending');
  const changedKeys = Object.keys(picked).filter((k) => String(picked[k] ?? '').trim() !== String(d?.details?.[k] ?? '').trim());

  const reset = () => { setOpen(false); setPicked({}); setReason(''); setFiles([]); setFileError(''); };

  const addFile = async () => {
    setFileError('');
    try {
      const f = await pickDocument();
      if (f) setFiles((p) => [...p, f].slice(0, 5));
    } catch (e: any) {
      setFileError(e?.message || 'Could not open that file.');
    }
  };

  const send = () =>
    act.run('send', async () => {
      if (!changedKeys.length) throw new Error('Choose a detail and type its new value.');
      if (reason.trim().length < 10) throw new Error('Tell us why it is changing (at least 10 characters).');
      if (!files.length) throw new Error('Attach at least one proof document.');
      const ids: string[] = [];
      for (const f of files) {
        const up = await uploadComplianceDocument(f, { documentType: 'change_proof', documentName: f.name });
        ids.push(up.id);
      }
      const changes: Record<string, string> = {};
      for (const k of changedKeys) changes[k] = picked[k];
      await api.request('/api/v1/supplier/changes', { method: 'POST', body: JSON.stringify({ changes, reason: reason.trim(), documentIds: ids }) });
      reset();
    }, 'Sent. Our team will check your proof and tell you the result.');

  const withdraw = (id: string) =>
    Alert.alert('Withdraw this request?', 'Our team will stop reviewing it. You can send a new one afterwards.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Withdraw', style: 'destructive', onPress: () => act.run('w', () => api.request(`/api/v1/supplier/changes/${id}`, { method: 'DELETE' }), 'Request withdrawn.') }
    ]);

  return (
    <AdminScreen title="My details" subtitle="Locked after approval" back onRefresh={q.pull} refreshing={q.refreshing} loading={q.loading && !d} error={q.error} onRetry={q.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      {d && (
        <>
          <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
            Your details were approved by Comfort Chauffeurs, so they are locked. To change one, send a request with proof.
          </Text>
          {waiting && <Notice type="success" text={`A request sent on ${fmtDate(waiting.created_at)} is waiting for review. You can send another once it has been decided.`} />}
          {!open && <Btn title="Request a change" disabled={!!waiting || d.status !== 'active'} onPress={() => setOpen(true)} />}

          {!open && (
            <>
              <SectionTitle>Details on your account</SectionTitle>
              <Card>{d.fields.map((f: any) => <Row key={f.key} k={f.label} v={show(d.details[f.key])} />)}</Card>
            </>
          )}

          {open && (
            <>
              <SectionTitle right={<Btn title="Cancel" small variant="secondary" onPress={reset} />}>Request a change</SectionTitle>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>Tap what is changing, then type the new value.</Text>
              {d.fields.map((f: any) => {
                const on = f.key in picked;
                return (
                  <Card key={f.key}>
                    <TouchableOpacity onPress={() => setPicked((p) => { const n = { ...p }; if (on) delete n[f.key]; else n[f.key] = d.details[f.key] ?? ''; return n; })} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={f.label}>
                      <Text style={{ color: colors.white, fontWeight: '700' }}>{on ? '☑' : '☐'} {f.label}</Text>
                      <Text style={{ color: colors.textSecondary, fontSize: 12 }}>now: {show(d.details[f.key])}</Text>
                    </TouchableOpacity>
                    {on && <Field label={`New ${f.label}${f.date ? ' (2026-12-01)' : ''}`} value={picked[f.key] ?? ''} onChangeText={(x) => setPicked((p) => ({ ...p, [f.key]: x }))} maxLength={f.max || undefined} autoCapitalize="none" />}
                  </Card>
                );
              })}
              <Card>
                <Field label="Why is it changing? *" value={reason} onChangeText={setReason} multiline placeholder="For example: I moved house in May; the new address is on the attached bill." />
                <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: spacing.sm }}>Proof: a licence, certificate, utility bill or official letter that shows the new details (PDF, JPEG or PNG, up to 10 MB, up to 5 files).</Text>
                {files.map((f, i) => (
                  <View key={`${f.name}-${i}`} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 }}>
                    <Text style={{ color: colors.white, fontSize: 13, flexShrink: 1 }}>📎 {f.name}</Text>
                    <Btn title="Remove" small variant="secondary" onPress={() => setFiles((p) => p.filter((_, n) => n !== i))} />
                  </View>
                ))}
                {!!fileError && <Text style={{ color: '#F87171', fontSize: 13 }}>{fileError}</Text>}
                <Btn title={files.length ? 'Add another file' : 'Attach proof'} variant="secondary" disabled={files.length >= 5} onPress={addFile} />
                <View style={{ height: spacing.sm }} />
                <Btn title="Send for review" loading={act.busy === 'send'} onPress={send} />
              </Card>
            </>
          )}

          <SectionTitle>Your requests</SectionTitle>
          {(d.requests || []).length === 0 && <Empty text="You have not asked for any changes." />}
          {(d.requests || []).map((r: any) => (
            <Card key={r.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.white, fontWeight: '700' }}>{fmtDate(r.created_at)}</Text>
                <Pill text={label(r.status)} tone={statusTone(r.status)} />
              </View>
              {Object.values(r.changes || {}).map((c: any) => (
                <Text key={c.label} style={{ color: colors.textSecondary, fontSize: 13 }}>{c.label}: {show(c.from)} → {show(c.to)}</Text>
              ))}
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>{r.reason}</Text>
              {r.review_note ? <Text style={{ color: r.status === 'rejected' ? '#FCA5A5' : colors.textSecondary, fontSize: 12 }}>Our team: {r.review_note}</Text> : null}
              {r.status === 'pending' && <Btn title="Withdraw" small variant="secondary" onPress={() => withdraw(r.id)} />}
            </Card>
          ))}
        </>
      )}
    </AdminScreen>
  );
}
