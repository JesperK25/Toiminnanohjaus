import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Text, View } from 'react-native';
import { formatDateTimeFi } from '@kotiohjaus/shared';
import { ClientScreen } from '@/components/ClientScreen';
import { Card, SectionTitle, colors, styles } from '@/components/ui';
import { loadClientIncidents } from '@/lib/client';
import { fi } from '@/lib/fi';
import { useClientData } from '@/lib/useClientData';

/** Poikkeamaraportit: every incident report about the client from the last 30 days. */
export default function ClientIncidentsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, refresh } = useClientData(useCallback(() => loadClientIncidents(id), [id]));

  return (
    <ClientScreen state={state} refresh={refresh}>
      {(incidents) =>
        incidents.length === 0 ? (
          <Text style={styles.body}>{fi.client.incidentsEmpty}</Text>
        ) : (
          incidents.map((incident) => (
            <Card key={incident.id}>
              <SectionTitle>{fi.incident.type[incident.type]}</SectionTitle>
              <Text style={styles.muted}>
                {incident.reportedByName} · {formatDateTimeFi(incident.createdAt)}
              </Text>
              {incident.message && <Text style={styles.body}>{incident.message}</Text>}
              <View
                style={{
                  alignSelf: 'flex-start',
                  borderRadius: 6,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  backgroundColor: incident.resolvedAt
                    ? colors.successSurface
                    : colors.warningSurface,
                }}
              >
                <Text
                  style={{
                    fontWeight: '600',
                    color: incident.resolvedAt ? colors.successText : colors.warningText,
                  }}
                >
                  {incident.resolvedAt
                    ? fi.client.resolved(
                        incident.resolvedByName ?? '–',
                        formatDateTimeFi(incident.resolvedAt),
                      )
                    : fi.client.unresolved}
                </Text>
              </View>
            </Card>
          ))
        )
      }
    </ClientScreen>
  );
}
