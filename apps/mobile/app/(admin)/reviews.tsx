import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { adminApi } from '../../src/admin/adminApi';
import { AdminScreen, Btn, Card, Empty, Notice, Pill, PromptModal, Row, label, useAction, useLoad } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';

export default function AdminReviewsScreen() {
  const list = useLoad(() => adminApi.testimonials());
  const act = useAction(list.reload);
  const [confirm, setConfirm] = useState<any | null>(null);
  const rows = list.data || [];

  return (
    <AdminScreen title="Website reviews" subtitle={`${rows.filter((r: any) => r.isPublished).length} of ${rows.length} published`} back onRefresh={list.pull} refreshing={list.refreshing} loading={list.loading && !list.data} error={list.error} onRetry={list.reload}>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 18 }}>
        A review can go on the website only when you confirm it is genuine and the customer agreed. Add, edit or delete reviews in the website admin.
      </Text>
      {!list.loading && rows.length === 0 && <Empty text="No reviews yet." />}
      {rows.map((r: any) => (
        <Card key={r.id} accent={r.isPublished ? '#34D399' : undefined}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: colors.white, fontWeight: '700' }}>{r.authorName}{r.rating ? `  ${'★'.repeat(r.rating)}` : ''}</Text>
            <Pill text={r.isPublished ? 'Published' : 'Draft'} tone={r.isPublished ? 'good' : 'neutral'} />
          </View>
          <Text style={{ color: colors.textSecondary, lineHeight: 20 }}>{r.body}</Text>
          <Row k="Source" v={label(r.source)} />
          <Row k="Consent" v={r.consentConfirmed ? 'Confirmed' : 'Not confirmed'} vColor={r.consentConfirmed ? '#34D399' : '#FBBF24'} />
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {r.isPublished ? (
              <Btn title="Hide from website" small variant="secondary" loading={act.busy === r.id} onPress={() => act.run(r.id, () => adminApi.updateTestimonial(r.id, { isPublished: false }), 'Review hidden.')} />
            ) : r.consentConfirmed ? (
              <Btn title="Publish" small variant="good" loading={act.busy === r.id} onPress={() => act.run(r.id, () => adminApi.updateTestimonial(r.id, { isPublished: true }), 'Review published.')} />
            ) : (
              <Btn title="Confirm and publish" small variant="good" onPress={() => setConfirm(r)} />
            )}
          </View>
        </Card>
      ))}

      <PromptModal
        visible={!!confirm}
        title="Publish this review?"
        message={`By continuing you confirm that the review from ${confirm?.authorName || 'this customer'} is genuine and that the customer agreed to it being shown on the website.`}
        confirmLabel="I confirm, publish"
        onCancel={() => setConfirm(null)}
        onConfirm={async () => { const r = confirm; setConfirm(null); await act.run(r.id, () => adminApi.updateTestimonial(r.id, { consentConfirmed: true, isPublished: true }), 'Review published.'); }}
      />
    </AdminScreen>
  );
}
