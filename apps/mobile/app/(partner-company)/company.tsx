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
  { route: 'company-documents', title: 'Documents', sub: 'Company licences and insurance, with their status', glyph: '📄' }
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
      <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 8 }}>
        Uploading documents and asking to change your company details (with proof) are done on the website for now.
      </Text>
    </AdminScreen>
  );
}
