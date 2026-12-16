import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Text, View } from 'react-native';
import { formatDateTimeFi } from '@kotiohjaus/shared';
import { ClientScreen } from '@/components/ClientScreen';
import { Card, colors, styles } from '@/components/ui';
import { loadClientJournal } from '@/lib/client';
import { fi } from '@/lib/fi';
import { useClientData } from '@/lib/useClientData';

/** Päiväkirja: the client's documentation from the last 30 days, newest first. */
export default function ClientJournalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, refresh } = useClientData(useCallback(() => loadClientJournal(id), [id]));

  return (
    <ClientScreen state={state} refresh={refresh}>
      {(entries) =>
        entries.length === 0 ? (
          <Text style={styles.body}>{fi.client.journalEmpty}</Text>
        ) : (
          entries.map((entry) => (
            <Card key={entry.id}>
              <Text style={styles.muted}>
                {entry.authorName} · {formatDateTimeFi(entry.createdAt)}
              </Text>
              {entry.correctsId && (
                <View
                  style={{
                    alignSelf: 'flex-start',
                    backgroundColor: colors.warningSurface,
                    borderRadius: 6,
                    paddingHorizontal: 8,
                    paddingVertical: 2,
                  }}
                >
                  <Text style={{ color: colors.warningText, fontWeight: '600' }}>
                    {fi.client.correction}
                  </Text>
                </View>
              )}
              <Text style={styles.body}>{entry.body}</Text>
            </Card>
          ))
        )
      }
    </ClientScreen>
  );
}
