import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, layout, spacing } from '../theme/tokens';
import { PrimaryButton } from './PrimaryButton';
import { SecondaryButton } from './SecondaryButton';
import { PickerField } from './PickerField';
import { PickedFile, pickDocument, uploadComplianceDocument } from '../uploads';

export const EXPIRING_TYPES = ['mot_certificate', 'hire_and_reward_insurance', 'phv_vehicle_licence', 'phv_driver_licence', 'dvla_licence', 'tfl_operator_licence'];

/**
 * Choose a PDF, JPEG or PNG on the phone, enter the expiry date shown on it when the document has one, and send it for checking.
 * Our team reviews every upload; it only counts once approved.
 */
export function DocumentUploadCard({
  type,
  label,
  vehicleId,
  onDone,
  onCancel
}: {
  type: string;
  label: string;
  vehicleId?: string;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const [file, setFile] = useState<PickedFile | null>(null);
  const [expiry, setExpiry] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const needsExpiry = EXPIRING_TYPES.includes(type);

  const choose = async () => {
    setError('');
    try {
      const f = await pickDocument();
      if (f) setFile(f);
    } catch (e: any) {
      setError(e?.message || 'Could not open that file.');
    }
  };

  const send = async () => {
    if (!file) return setError('Choose a PDF, JPEG or PNG file (up to 10 MB).');
    if (needsExpiry && !expiry) return setError('Enter the expiry date shown on the document.');
    setBusy(true);
    setError('');
    try {
      await uploadComplianceDocument(file, { documentType: type, documentName: `${label} ${file.name}`, expiryDate: needsExpiry ? expiry : undefined, vehicleId });
      onDone(`${label} uploaded. Our team will review it.`);
    } catch (e: any) {
      setError(e?.message || 'The upload failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={s.card} accessibilityLabel={`Upload ${label}`}>
      <Text style={s.title}>Upload {label}</Text>
      <SecondaryButton title={file ? 'CHOOSE A DIFFERENT FILE' : 'CHOOSE A FILE'} onPress={choose} disabled={busy} />
      {file && <Text style={s.file}>{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</Text>}
      {needsExpiry && (
        <>
          <Text style={s.label}>Expiry date shown on the document *</Text>
          <PickerField mode="date" value={expiry} onChange={setExpiry} minimumDate={new Date()} placeholder="Choose a date" />
        </>
      )}
      {!!error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
      <View style={s.actions}>
        <PrimaryButton title={busy ? 'UPLOADING...' : 'UPLOAD'} onPress={send} loading={busy} disabled={busy || !file} style={{ flex: 1 }} />
        <SecondaryButton title="CANCEL" onPress={onCancel} disabled={busy} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.charcoalSurface, borderWidth: 1, borderColor: colors.gold, borderRadius: layout.cardBorderRadius, padding: spacing.md, marginTop: spacing.sm, gap: spacing.sm },
  title: { color: colors.gold, fontWeight: '700' },
  file: { color: colors.textSecondary, fontSize: 13 },
  label: { color: colors.textSecondary, fontSize: 12, marginTop: spacing.xs },
  error: { color: '#F87171', fontSize: 13 },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }
});
