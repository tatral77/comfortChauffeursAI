import React, { useState } from 'react';
import { Text } from 'react-native';
import { api } from '../api/client';
import { AdminScreen, Btn, Card, Field, Notice, Row, SectionTitle, useAction } from '../admin/ui';
import { colors } from '../theme/tokens';

/** Where we pay the partner. The account number is stored masked; only the last four digits are ever shown again. */
export function PartnerBank() {
  const [accountName, setAccountName] = useState('');
  const [bankName, setBankName] = useState('');
  const [sortCode, setSortCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [saved, setSaved] = useState<any | null>(null);
  const [problem, setProblem] = useState('');
  const act = useAction();

  const sortDigits = sortCode.replace(/\D/g, '');
  const acctDigits = accountNumber.replace(/\D/g, '');

  const save = () => {
    setProblem('');
    if (!accountName.trim() || !bankName.trim()) return setProblem('Enter the account name and the bank name.');
    if (sortDigits.length !== 6) return setProblem('A sort code has 6 digits, for example 20-00-00.');
    if (acctDigits.length !== 8) return setProblem('A UK account number has 8 digits.');
    return act.run('save', async () => {
      const r = await api.request<any>('/api/v1/providers/bank-details', {
        method: 'POST',
        body: JSON.stringify({ accountName: accountName.trim(), bankName: bankName.trim(), sortCode: `${sortDigits.slice(0, 2)}-${sortDigits.slice(2, 4)}-${sortDigits.slice(4)}`, accountNumber: acctDigits })
      });
      setSaved(r?.bank_details || null);
      setAccountNumber('');
    }, 'Bank details saved.');
  };

  return (
    <AdminScreen title="Bank details" subtitle="Where we pay you" back>
      {act.notice && <Notice type={act.notice.type} text={act.notice.text} />}
      {!!problem && <Notice type="error" text={problem} />}
      {saved && (
        <Card>
          <Row k="Account name" v={saved.accountName} />
          <Row k="Bank" v={saved.bankName} />
          <Row k="Sort code" v={saved.sortCode} />
          <Row k="Account number" v={saved.accountNumberMasked} />
        </Card>
      )}
      <SectionTitle>{saved ? 'Change your bank details' : 'Enter your bank details'}</SectionTitle>
      <Card>
        <Field label="Account name *" value={accountName} onChangeText={setAccountName} placeholder="e.g. John Doe Chauffeur Ltd" />
        <Field label="Bank name *" value={bankName} onChangeText={setBankName} placeholder="e.g. Barclays Bank UK" />
        <Field label="Sort code *" value={sortCode} onChangeText={setSortCode} keyboardType="number-pad" placeholder="20-00-00" maxLength={8} />
        <Field label="Account number *" value={accountNumber} onChangeText={setAccountNumber} keyboardType="number-pad" placeholder="8 digits" maxLength={8} secureTextEntry />
        <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: 8 }}>We store the account number masked. Check it carefully: payments go to this account.</Text>
        <Btn title="Save bank details" loading={act.busy === 'save'} onPress={save} />
      </Card>
    </AdminScreen>
  );
}
