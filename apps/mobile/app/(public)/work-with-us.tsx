import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { api } from '../../src/api/client';
import { useAuth } from '../../src/auth/AuthContext';
import { DocumentUploadCard } from '../../src/components/DocumentUploadCard';
import { AdminScreen, Btn, Card, Chips, Field, Notice, Pill, SectionTitle, fmtDate, label, statusTone } from '../../src/admin/ui';
import { colors, spacing } from '../../src/theme/tokens';

type Kind = 'independent_chauffeur' | 'company';
const KINDS = [{ value: 'independent_chauffeur', label: 'Independent chauffeur' }, { value: 'company', label: 'Chauffeuring company' }];
const DOC_TYPES = [
  { value: 'phv_driver_licence', label: 'PHV driver licence' }, { value: 'dvla_licence', label: 'DVLA licence' }, { value: 'hire_and_reward_insurance', label: 'Hire & reward insurance' },
  { value: 'mot_certificate', label: 'MOT' }, { value: 'v5c_logbook', label: 'V5C logbook' }, { value: 'public_liability_insurance', label: 'Public liability' }, { value: 'tfl_operator_licence', label: 'Operator licence' }
];
const STEPS = [
  ['Application received', 'We have your details and your account is created.'],
  ['Upload your documents', 'Add your licences, insurance, MOT and V5C. Applications cannot be reviewed without them.'],
  ['Our team reviews it', 'We may contact you if something is missing; you can see the status here.'],
  ['Decision', 'If approved you are notified and your partner workspace opens. Otherwise we tell you exactly what we need.'],
  ['Start receiving work', 'Sign in again, choose the partner workspace, and respond to jobs that match you.']
];
const msg = (e: any, f: string) => (Array.isArray(e?.message) ? e.message.join(', ') : e?.message || f);

/** Apply to work with Comfort Chauffeurs as a freelance chauffeur or a company. Works signed out (the account is created with the application) or signed in. */
export default function WorkWithUsScreen() {
  const router = useRouter();
  const { user, register } = useAuth();
  const [kind, setKind] = useState<Kind>('independent_chauffeur');
  const [f, setF] = useState({
    businessName: '', tradingName: '', companyNumber: '', vatNumber: '', tflLicence: '', tflExpiry: '', phvLicence: '', phvExpiry: '',
    name: user?.fullName || '', email: user?.email || '', phone: user?.phone || '', address: '', city: 'London', postcode: '', years: '5', fleet: '3'
  });
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [apps, setApps] = useState<any[]>([]);
  const [busy, setBusy] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [docType, setDocType] = useState('');
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  const loadApps = useCallback(async () => {
    try {
      setApps(await api.request<any[]>('/api/v1/work-with-us/applications/mine'));
    } catch {
      setApps([]);
    }
  }, []);
  useEffect(() => { if (user) loadApps(); }, [user, loadApps]);

  const latest = apps[0];

  const validate = (draft: boolean): string[] => {
    const e: string[] = [];
    if (!user) {
      if (!f.name.trim()) e.push('Enter your full name.');
      if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) e.push('Enter a valid email address.');
      if (password.length < 10) e.push('Choose a password of at least 10 characters.');
      else if (password !== confirm) e.push('The two passwords do not match.');
    }
    if (!draft) {
      if (!f.name.trim()) e.push('Enter your full name.');
      if (f.phone.trim().length < 6) e.push('Enter your phone number.');
      if (!f.address.trim()) e.push('Enter your address.');
      if (!f.postcode.trim()) e.push('Enter your postcode.');
      if (kind === 'independent_chauffeur' && (!f.phvLicence.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(f.phvExpiry))) e.push('Enter your PHV driver licence number and its expiry date (2028-01-31).');
      if (kind === 'company' && !f.businessName.trim()) e.push('Enter the registered business name.');
    }
    return e;
  };

  const save = async (draft: boolean) => {
    const e = validate(draft);
    setErrors(e);
    setNotice('');
    if (e.length) return;
    setBusy(draft ? 'draft' : 'submit');
    try {
      if (!user) {
        try {
          await register({ email: f.email.trim(), password, fullName: f.name.trim(), phone: f.phone.trim() || undefined } as any);
        } catch (err: any) {
          const t = String(err?.message || '');
          if (/already|exists|registered|in use|taken/i.test(t)) throw new Error('An account with this email address already exists. Please sign in first, then come back here.');
          throw err;
        }
      }
      await api.request('/api/v1/work-with-us/apply', {
        method: 'POST',
        body: JSON.stringify({
          applicantType: kind,
          businessName: kind === 'company' ? f.businessName.trim() : `${f.name.trim()} Chauffeur Services`,
          tradingName: f.tradingName.trim() || undefined, companyNumber: f.companyNumber.trim() || undefined, vatNumber: f.vatNumber.trim() || undefined,
          contactName: f.name.trim(), contactEmail: f.email.trim(), contactPhone: f.phone.trim(), addressLine1: f.address.trim(), city: f.city.trim() || 'London', postcode: f.postcode.trim(),
          experienceYears: parseInt(f.years, 10) || 1, fleetSize: kind === 'company' ? parseInt(f.fleet, 10) || 1 : 1,
          tflOperatorLicenceNumber: f.tflLicence.trim() || undefined, tflOperatorLicenceExpiry: f.tflExpiry || undefined,
          phvDriverLicenceNumber: f.phvLicence.trim() || undefined, phvDriverLicenceExpiry: f.phvExpiry || undefined,
          serviceAreas: ['Greater London', 'Heathrow / M4'], isDraft: draft
        })
      });
      setPassword(''); setConfirm('');
      await loadApps();
      if (draft) setNotice('Your account is created and your draft is saved. You can come back to finish it at any time.');
      else setSubmitted(true);
    } catch (err: any) {
      setErrors([msg(err, 'We could not save your application. Please try again.')]);
    } finally {
      setBusy('');
    }
  };

  if (submitted) {
    return (
      <AdminScreen title="Application submitted" subtitle="Thank you" back>
        <Card accent={colors.gold}>
          <Text style={{ color: colors.white, fontSize: 17, fontWeight: '700' }}>Thank you, your application has been submitted</Text>
          {latest?.id ? <Text style={{ color: colors.textSecondary, marginTop: 4 }}>Reference #{String(latest.id).slice(0, 8)}</Text> : null}
        </Card>
        <SectionTitle>What happens next</SectionTitle>
        {STEPS.map(([t, d], i) => (
          <Card key={t}>
            <Text style={{ color: colors.white, fontWeight: '700' }}>{i + 1}. {t}</Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 2 }}>{d}</Text>
          </Card>
        ))}
        <Btn title="Upload my documents now" onPress={() => { setSubmitted(false); setDocType(DOC_TYPES[0].value); }} />
        <View style={{ height: spacing.sm }} />
        <Btn title="Done" variant="secondary" onPress={() => router.replace('/')} />
      </AdminScreen>
    );
  }

  return (
    <AdminScreen title="Work with us" subtitle="Join our network of chauffeurs and fleet operators" back>
      {errors.length > 0 && <Notice type="error" text={errors.join('\n')} />}
      {!!notice && <Notice type="success" text={notice} />}

      {latest && (
        <Card accent={colors.gold}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: colors.gold, fontWeight: '700' }}>Your application</Text>
            <Pill text={label(latest.status)} tone={statusTone(latest.status)} />
          </View>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
            #{String(latest.id).slice(0, 8)} · {latest.applicant_type === 'company' ? 'Company' : 'Independent chauffeur'} · {fmtDate(latest.created_at)}
          </Text>
          {latest.status === 'information_required' && latest.information_request_notes ? <Text style={{ color: '#FCD34D', marginTop: 6 }}>Information needed: {latest.information_request_notes}</Text> : null}
          {latest.status === 'approved' && <Text style={{ color: '#6EE7B7', marginTop: 6 }}>Approved. Sign out and in again, then choose the partner workspace.</Text>}
        </Card>
      )}

      {!user && <Text style={{ color: colors.textSecondary, fontSize: 13 }}>New here? Fill in the form and choose a password: your account is created when you apply.</Text>}

      <Chips options={KINDS} value={kind} onChange={(v) => setKind(v as Kind)} />

      <SectionTitle>About you</SectionTitle>
      <Card>
        {kind === 'company' ? (
          <>
            <Field label="Registered business name *" value={f.businessName} onChangeText={(x) => set('businessName', x)} />
            <Field label="Trading name (if different)" value={f.tradingName} onChangeText={(x) => set('tradingName', x)} />
            <Field label="Companies House number" value={f.companyNumber} onChangeText={(x) => set('companyNumber', x)} />
            <Field label="VAT number" value={f.vatNumber} onChangeText={(x) => set('vatNumber', x)} />
            <Field label="TfL private hire operator licence number" value={f.tflLicence} onChangeText={(x) => set('tflLicence', x)} />
            <Field label="Operator licence expiry (2028-01-31)" value={f.tflExpiry} onChangeText={(x) => set('tflExpiry', x)} keyboardType="numbers-and-punctuation" />
            <Field label="Vehicles in your fleet" value={f.fleet} onChangeText={(x) => set('fleet', x)} keyboardType="number-pad" />
          </>
        ) : (
          <>
            <Field label="TfL PHV driver licence number *" value={f.phvLicence} onChangeText={(x) => set('phvLicence', x)} />
            <Field label="PHV driver licence expiry * (2028-01-31)" value={f.phvExpiry} onChangeText={(x) => set('phvExpiry', x)} keyboardType="numbers-and-punctuation" />
          </>
        )}
        <Field label="Contact full name *" value={f.name} onChangeText={(x) => set('name', x)} />
        <Field label="Email *" value={f.email} onChangeText={(x) => set('email', x)} autoCapitalize="none" keyboardType="email-address" editable={!user} />
        <Field label="Phone *" value={f.phone} onChangeText={(x) => set('phone', x)} keyboardType="phone-pad" />
        <Field label="Address *" value={f.address} onChangeText={(x) => set('address', x)} />
        <Field label="City *" value={f.city} onChangeText={(x) => set('city', x)} />
        <Field label="Postcode *" value={f.postcode} onChangeText={(x) => set('postcode', x)} autoCapitalize="characters" />
        <Field label="Years of experience" value={f.years} onChangeText={(x) => set('years', x)} keyboardType="number-pad" />
      </Card>

      {!user && (
        <>
          <SectionTitle>Create your sign-in</SectionTitle>
          <Card>
            <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 8 }}>You will sign in with {f.email || 'your email'} and this password to follow your application.</Text>
            <Field label="Password * (at least 10 characters)" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
            <Field label="Retype password *" value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" />
          </Card>
        </>
      )}

      <Btn title="Submit application" loading={busy === 'submit'} disabled={!!busy} onPress={() => save(false)} />
      <View style={{ height: spacing.sm }} />
      <Btn title="Save draft" variant="secondary" loading={busy === 'draft'} disabled={!!busy} onPress={() => save(true)} />

      {user && (
        <>
          <SectionTitle>Upload your documents</SectionTitle>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>PDF, JPEG or PNG, up to 10 MB. Our team checks each one before your application can be approved.</Text>
          <Chips options={DOC_TYPES} value={docType} onChange={setDocType} />
          {!!docType && (
            <DocumentUploadCard
              key={docType}
              type={docType}
              label={DOC_TYPES.find((d) => d.value === docType)?.label || 'document'}
              onCancel={() => setDocType('')}
              onDone={(m) => { setNotice(m); setDocType(''); }}
            />
          )}
        </>
      )}
    </AdminScreen>
  );
}
