import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Text } from 'react-native';
import { medicationTimesLabel } from '@kotiohjaus/shared';
import type { Medication } from '@kotiohjaus/shared';
import { ClientScreen } from '@/components/ClientScreen';
import { Card, Notice, SectionTitle, colors, styles } from '@/components/ui';
import { loadClientMedications } from '@/lib/client';
import { fi } from '@/lib/fi';
import { useClientData } from '@/lib/useClientData';

function MedicationCard({ m }: { m: Medication }) {
  return (
    <Card>
      <SectionTitle>
        {m.name}
        {m.strength ? ` ${m.strength}` : ''}
      </SectionTitle>
      <Text style={styles.body}>
        {m.dose} · <Text style={{ fontWeight: '700' }}>{medicationTimesLabel(m)}</Text>
      </Text>
      {m.purpose && <Text style={styles.muted}>{m.purpose}</Text>}
      {m.instructions && (
        <Text
          style={[
            styles.body,
            {
              marginTop: 4,
              borderRadius: 8,
              padding: 10,
              backgroundColor: colors.warningSurface,
              color: colors.warningText,
            },
          ]}
        >
          {m.instructions}
        </Text>
      )}
    </Card>
  );
}

/** Lääkkeet: the current list, read-only. Supervisors change it on the web. */
export default function ClientMedicationsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, refresh } = useClientData(useCallback(() => loadClientMedications(id), [id]));

  return (
    <ClientScreen state={state} refresh={refresh}>
      {(list) => {
        if (list.length === 0) return <Text style={styles.body}>{fi.client.medicationsEmpty}</Text>;
        const regular = list.filter((m) => !m.as_needed);
        const asNeeded = list.filter((m) => m.as_needed);
        return (
          <>
            <Notice tone="info">{fi.client.medicationNote}</Notice>
            {regular.length > 0 && <Text style={styles.label}>{fi.client.medicationsRegular}</Text>}
            {regular.map((m) => (
              <MedicationCard key={m.id} m={m} />
            ))}
            {asNeeded.length > 0 && (
              <Text style={[styles.label, { marginTop: 4 }]}>{fi.client.medicationsAsNeeded}</Text>
            )}
            {asNeeded.map((m) => (
              <MedicationCard key={m.id} m={m} />
            ))}
            <Text style={styles.muted}>{fi.client.readOnly}</Text>
          </>
        );
      }}
    </ClientScreen>
  );
}
