import React from 'react';
import { Text } from 'react-native';
import { useRouter } from 'expo-router';
import { AdminScreen, Card } from '../../src/admin/ui';
import { colors } from '../../src/theme/tokens';

const ITEMS: Array<{ route: string; title: string; sub: string; glyph: string }> = [
  { route: 'company-chauffeurs', title: 'Chauffeurs', sub: 'Your drivers and their licence dates', glyph: '👤' },
  { route: 'company-fleet', title: 'Fleet', sub: 'Your vehicles, MOT and licence dates', glyph: '🚘' },
  { route: 'company-invoices', title: 'Invoices', sub: 'Send an invoice and see its status', glyph: '🧾' },
  { route: 'company-settlements', title: 'Settlements', sub: 'What has been paid and what is waiting', glyph: '£' },
  { route: 'company-documents', title: 'Documents', sub: 'Company licences and insurance: see status and upload', glyph: '📄' },
  { route: 'company-bank', title: 'Bank details', sub: 'Where we pay your company', glyph: '🏦' },
  { route: 'company-details', title: 'My details', sub: 'Locked after approval: ask for a change with proof', glyph: '🏢' }
];

/** Everything else a company coordinator manages, one tap away. */
export default function PartnerCompanyMenuScreen() {
  const router = useRouter();
  return (
    <AdminScreen title="Company" subtitle="Drivers, fleet, invoices and documents">
      {ITEMS.map((i) => (
        <Card key={i.route} onPress={() => router.push(`/(partner-company)/${i.route}` as any)}>
          <Text style={{ color: colors.white, fontWeight: '700', fontSize: 16 }}>{i.glyph}  {i.title}</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 4 }}>{i.sub}</Text>
        </Card>
      ))}
    </AdminScreen>
  );
}
