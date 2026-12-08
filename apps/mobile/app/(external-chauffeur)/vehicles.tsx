import React, { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { colors, layout, spacing, typography } from '../../src/theme/tokens';
import { BrandHeader } from '../../src/components/BrandHeader';
import { PrimaryButton } from '../../src/components/PrimaryButton';
import { SecondaryButton } from '../../src/components/SecondaryButton';
import { PickerField } from '../../src/components/PickerField';
import { api } from '../../src/api/client';
import { DocumentUploadCard } from '../../src/components/DocumentUploadCard';

const EMPTY = { category: '', make: '', model: '', year: String(new Date().getFullYear()), colour: '', registrationPlate: '', seatingCapacity: '4', motExpiryDate: '', insuranceExpiryDate: '', phvLicenceNumber: '', phvLicenceExpiryDate: '' };
type Form = typeof EMPTY;

const STATUS: Record<string, { text: string; color: string }> = {
  approved: { text: 'Approved', color: '#34D399' },
  pending_compliance: { text: 'With our team', color: '#FBBF24' },
  rejected: { text: 'Needs attention', color: '#F87171' },
  suspended: { text: 'Suspended', color: '#F87171' }
};
const d10 = (v: unknown) => (v ? String(v).slice(0, 10) : '');
const dmy = (v: unknown) => (v ? new Date(String(v)).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');

/**
 * A freelance chauffeur's vehicles: add one, see whether it is approved, what documents are missing and which supplier groups they
 * qualify for. Every change goes back to our team for approval. Documents are uploaded from the partner console on the website.
 */
export default function ExternalVehiclesScreen() {
  const [meta, setMeta] = useState<any | null>(null);
  const [data, setData] = useState<any | null>(null);
  const [elig, setElig] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState<{ id: string | null; f: Form } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [uploading, setUploading] = useState<{ vehicleId: string; type: string; label: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [m, l, e] = await Promise.all([
        api.request<any>('/supplier/vehicles/meta'),
        api.request<any>('/supplier/vehicles'),
        api.request<any[]>('/supplier/vehicles/eligibility').catch(() => [])
      ]);
      setMeta(m);
      setData(l);
      setElig(e);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Could not load your vehicles.');
    } finally {
      setRefreshing(false); setLoaded(true);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const open = (v?: any) => {
    setFormError('');
    setForm({
      id: v?.id || null,
      f: v
        ? { category: v.category || '', make: v.make, model: v.model, year: String(v.year), colour: v.colour, registrationPlate: v.registration_plate, seatingCapacity: String(v.seating_capacity), motExpiryDate: d10(v.mot_expiry_date), insuranceExpiryDate: d10(v.insurance_expiry_date), phvLicenceNumber: v.phv_licence_number || '', phvLicenceExpiryDate: d10(v.phv_licence_expiry_date) }
        : { ...EMPTY, category: meta?.categories?.[0] || '' }
    });
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    setFormError('');
    try {
      const body = { ...form.f, year: Number(form.f.year), seatingCapacity: Number(form.f.seatingCapacity) };
      if (form.id) await api.request(`/supplier/vehicles/${form.id}`, { method: 'PUT', body: JSON.stringify(body) });
      else await api.request('/supplier/vehicles', { method: 'POST', body: JSON.stringify(body) });
      setForm(null);
      await load();
    } catch (e: any) {
      setFormError(e?.message || 'Could not save the vehicle.');
    } finally {
      setSaving(false);
    }
  };

  const remove = (v: any) =>
    Alert.alert('Remove this vehicle?', `${v.registration_plate} is removed from your list and from any supplier group.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.request(`/supplier/vehicles/${v.id}`, { method: 'DELETE' });
            await load();
          } catch (e: any) {
            Alert.alert('Could not remove it', e?.message || 'Please try again.');
          }
        }
      }
    ]);

  const set = (k: keyof Form, v: string) => setForm((c) => (c ? { ...c, f: { ...c.f, [k]: v } } : c));
  const providerOk = data?.providerStatus === 'active';

  const field = (label: string, k: keyof Form, props: any = {}) => (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} value={form!.f[k]} onChangeText={(t) => set(k, t)} placeholderTextColor={colors.textSecondary} {...props} />
    </View>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <BrandHeader title="My vehicles" subtitle="Add your vehicle and join supplier groups" showRoleBadge />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.gold} onRefresh={() => { setRefreshing(true); load(); }} />}
        >
          {!loaded && !error && <ActivityIndicator color={colors.gold} size="large" style={{ marginTop: 40 }} accessibilityLabel="Loading" />}
        {!!error && <Text style={styles.error}>{error}</Text>}

          {data?.partnerGaps?.length > 0 && (
            <View style={[styles.card, styles.warn]}>
              <Text style={styles.warnTitle}>Your own documents are needed first</Text>
              <Text style={styles.small}>{data.partnerGaps.join('; ')}. Upload them from My documents in your account.</Text>
            </View>
          )}
          <View style={styles.card}>
            <Text style={styles.small}>Staff approve every vehicle, and again after any change. Each vehicle needs four approved, in-date documents: {meta?.vehicleDocuments?.map((d: any) => d.label).join(', ')}. Upload each one below its vehicle.</Text>
          </View>

          {!form && providerOk && <PrimaryButton title="ADD A VEHICLE" onPress={() => open()} style={{ marginBottom: spacing.md }} />}
          {data && !providerOk && <Text style={styles.error}>Your account is {data.providerStatus}, so vehicles cannot be changed. Please contact us.</Text>}

          {form && (
            <View style={styles.card}>
              <Text style={styles.title}>{form.id ? 'Edit vehicle' : 'Add a vehicle'}</Text>
              <Text style={styles.label}>Vehicle type</Text>
              <View style={styles.chips}>
                {(meta?.categories || []).map((c: string) => (
                  <TouchableOpacity key={c} onPress={() => set('category', c)} style={[styles.chip, form.f.category === c && styles.chipOn]}>
                    <Text style={[styles.chipText, form.f.category === c && styles.chipTextOn]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {field('Make', 'make', { placeholder: 'e.g. Mercedes-Benz' })}
              {field('Model', 'model', { placeholder: 'e.g. S-Class' })}
              {field('Year', 'year', { keyboardType: 'number-pad' })}
              {field('Colour', 'colour')}
              {field('Registration', 'registrationPlate', { autoCapitalize: 'characters', placeholder: 'AB12 CDE' })}
              {field('Passenger seats', 'seatingCapacity', { keyboardType: 'number-pad' })}
              <Text style={styles.label}>MOT expiry</Text>
              <PickerField mode="date" value={form.f.motExpiryDate} onChange={(v) => set('motExpiryDate', v)} minimumDate={new Date()} placeholder="Choose a date" />
              <Text style={styles.label}>Insurance expiry</Text>
              <PickerField mode="date" value={form.f.insuranceExpiryDate} onChange={(v) => set('insuranceExpiryDate', v)} minimumDate={new Date()} placeholder="Choose a date" />
              {field('PHV vehicle licence number', 'phvLicenceNumber')}
              <Text style={styles.label}>PHV vehicle licence expiry</Text>
              <PickerField mode="date" value={form.f.phvLicenceExpiryDate} onChange={(v) => set('phvLicenceExpiryDate', v)} minimumDate={new Date()} placeholder="Choose a date" />
              {!!formError && <Text style={styles.error} accessibilityRole="alert">{formError}</Text>}
              <PrimaryButton title={saving ? 'SAVING...' : form.id ? 'SAVE CHANGES' : 'ADD VEHICLE'} onPress={save} disabled={saving} style={{ marginTop: spacing.md }} />
              <SecondaryButton title="CANCEL" onPress={() => setForm(null)} style={{ marginTop: spacing.sm }} />
            </View>
          )}

          {data?.vehicles?.length === 0 && !form && <Text style={styles.small}>You have not added a vehicle yet.</Text>}
          {(data?.vehicles || []).map((v: any) => {
            const st = STATUS[v.link_status] || STATUS.pending_compliance;
            return (
              <View key={v.id} style={styles.card}>
                <View style={styles.row}>
                  <Text style={styles.title}>{v.make} {v.model} {v.year}</Text>
                  <Text style={[styles.status, { color: st.color }]}>{st.text}</Text>
                </View>
                <Text style={styles.plate}>{v.registration_plate}</Text>
                <Text style={styles.small}>{v.category || 'No type'} · {v.colour} · {v.seating_capacity} seats</Text>
                <Text style={styles.small}>MOT {dmy(v.mot_expiry_date)} · Insurance {dmy(v.insurance_expiry_date)} · PHV {dmy(v.phv_licence_expiry_date)}</Text>
                {!!v.review_note && <Text style={styles.noteText}>Note from our team: {v.review_note}</Text>}
                <View style={{ marginTop: spacing.sm }}>
                  {(meta?.vehicleDocuments || []).map((dt: any) => {
                    const gap = (v.gaps || []).find((g: string) => g.startsWith(dt.label));
                    const waiting = !!gap && /waiting/.test(gap);
                    const latest = (v.documents || []).find((x: any) => x.document_type === dt.type);
                    const ok = !gap;
                    return (
                      <View key={dt.type} style={styles.docRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.docName}>{ok ? '✓' : waiting ? '⏳' : '⚠'} {dt.label}</Text>
                          <Text style={[styles.small, { color: ok ? '#34D399' : '#FBBF24' }]}>
                            {ok ? `Approved${latest?.expiry_date ? `, expires ${dmy(latest.expiry_date)}` : ''}` : String(gap).replace(`${dt.label}: `, '')}
                          </Text>
                        </View>
                        {providerOk && !waiting && (
                          <TouchableOpacity onPress={() => setUploading({ vehicleId: v.id, type: dt.type, label: dt.label })} accessibilityRole="button" accessibilityLabel={`${ok ? 'Replace' : 'Upload'} ${dt.label}`}>
                            <Text style={styles.uploadLink}>{ok ? 'Replace' : 'Upload'}</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })}
                  {uploading && uploading.vehicleId === v.id && (
                    <DocumentUploadCard
                      type={uploading.type}
                      label={uploading.label}
                      vehicleId={v.id}
                      onCancel={() => setUploading(null)}
                      onDone={(m) => { setUploading(null); Alert.alert('Uploaded', m); load(); }}
                    />
                  )}
                </View>
                {providerOk && (
                  <View style={styles.actions}>
                    <SecondaryButton title="EDIT" onPress={() => open(v)} style={{ flex: 1 }} />
                    <SecondaryButton title="REMOVE" onPress={() => remove(v)} style={{ flex: 1 }} />
                  </View>
                )}
              </View>
            );
          })}

          <View style={styles.card}>
            <Text style={styles.title}>Supplier groups</Text>
            <Text style={styles.small}>You can be added to a group once an approved vehicle of yours fits it.</Text>
            {elig.length === 0 && <Text style={styles.small}>There are no groups yet.</Text>}
            {elig.map((g: any) => (
              <View key={g.name} style={styles.group}>
                <Text style={styles.groupName}>{g.name}</Text>
                <Text style={[styles.small, { color: g.status === 'member' ? '#34D399' : g.status === 'pending' ? '#FBBF24' : g.eligible ? colors.gold : colors.textSecondary }]}>
                  {g.status === 'member' ? 'You are in this group' : g.status === 'pending' ? 'Waiting for approval' : g.eligible ? 'You qualify: our team will add you' : g.reasons?.[0] || 'Not yet'}
                </Text>
              </View>
            ))}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.charcoal },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl * 2, gap: spacing.md },
  card: { backgroundColor: colors.charcoalCard, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: layout.cardBorderRadius, padding: spacing.md },
  warn: { borderColor: '#FBBF24' },
  warnTitle: { color: '#FBBF24', fontWeight: '700', marginBottom: 4 },
  title: { color: colors.white, fontFamily: typography.fontFamily.sans, fontWeight: '700', fontSize: typography.fontSize.body, flexShrink: 1 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  status: { fontWeight: '800', fontSize: 12 },
  plate: { alignSelf: 'flex-start', marginVertical: 6, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 6, backgroundColor: 'rgba(215,182,93,0.15)', color: colors.gold, fontWeight: '800', letterSpacing: 1 },
  small: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  noteText: { color: '#FBBF24', fontSize: 13, marginTop: 6 },
  gap: { color: '#FBBF24', fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  error: { color: '#F87171', fontSize: 13, marginVertical: spacing.sm },
  label: { color: colors.textSecondary, fontSize: 12, marginTop: spacing.sm, marginBottom: 4 },
  fieldWrap: {},
  input: { backgroundColor: colors.charcoalSurface, borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 6, color: colors.white, paddingHorizontal: spacing.md, paddingVertical: 10, minHeight: 44 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.charcoalBorder, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.gold, borderColor: colors.gold },
  chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  chipTextOn: { color: colors.charcoal },
  group: { marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.charcoalBorder },
  groupName: { color: colors.white, fontWeight: '600' },
  docRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.charcoalBorder },
  docName: { color: colors.white, fontWeight: '600', fontSize: 13 },
  uploadLink: { color: colors.gold, fontWeight: '700', textDecorationLine: 'underline', paddingHorizontal: 6, paddingVertical: 8 }
});
