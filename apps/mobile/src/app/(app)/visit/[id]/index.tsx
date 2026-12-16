import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Linking, Platform, RefreshControl, ScrollView, Text, View } from 'react-native';
import {
  formatDateTimeFi,
  helsinkiDate,
  helsinkiTime,
  helsinkiTimeRange,
  isVersionConflict,
} from '@kotiohjaus/shared';
import {
  Button,
  Card,
  LoadingScreen,
  Notice,
  SectionTitle,
  StatusBadge,
  styles,
} from '@/components/ui';
import { fi } from '@/lib/fi';
import { loadClientForVisit, loadOwnVisit, transitionVisit } from '@/lib/visits';
import type { ClientForVisit, ClientSummary, Visit } from '@/lib/visits';

function mapUrl(address: string): string {
  const query = encodeURIComponent(address);
  return Platform.OS === 'ios' ? `http://maps.apple.com/?q=${query}` : `geo:0,0?q=${query}`;
}

/**
 * One visit. The client's name and address come with the visit (get_my_visit), from the day
 * before. On the day of the visit the screen also shows the phone, the sensitive notes and
 * the documentation from get_client_for_visit. Both reads are logged.
 */
export default function VisitScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [visit, setVisit] = useState<Visit | null>(null);
  const [client, setClient] = useState<ClientForVisit | null>(null);
  const [summary, setSummary] = useState<ClientSummary | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const own = await loadOwnVisit(id);
      if (!own) {
        setState('missing');
        return;
      }
      const next = own.visit;
      setVisit(next);
      // Name and address show from the day before; sensitive details only on the day
      // itself. The database decides and logs every read.
      setSummary(own.client);
      const isToday = next.visitDate === helsinkiDate() && next.status !== 'cancelled';
      setClient(isToday ? await loadClientForVisit(next.id) : null);
      setState('ready');
    } catch {
      setState((current) => (current === 'ready' ? 'ready' : 'error'));
      setMessage(fi.networkError);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  async function transition(to: 'in_progress' | 'done') {
    if (!visit) return;
    setBusy(true);
    setMessage(null);
    try {
      setVisit(await transitionVisit(visit, to));
    } catch (error) {
      if (isVersionConflict(error)) {
        // The supervisor edited the visit in the meantime: reload, then let the user retry.
        setMessage(fi.visit.changed);
        await refresh();
      } else if ((error as { code?: string }).code === 'KO422') {
        setMessage(fi.visit.notToday);
      } else {
        setMessage((error as { code?: string }).code ? fi.genericError : fi.networkError);
      }
    } finally {
      setBusy(false);
    }
  }

  function confirmEnd() {
    Alert.alert(fi.visit.endConfirmTitle, fi.visit.endConfirmBody, [
      { text: fi.cancel, style: 'cancel' },
      { text: fi.visit.end, onPress: () => void transition('done') },
    ]);
  }

  if (state === 'loading') return <LoadingScreen />;
  if (state === 'missing' || !visit) {
    return (
      <View style={[styles.screen, styles.content]}>
        <Notice tone="warning">{state === 'error' ? fi.networkError : fi.visit.notFound}</Notice>
        <Button label={fi.retry} variant="secondary" onPress={() => void refresh()} />
      </View>
    );
  }

  const shown = client?.client ?? summary;
  const address = shown ? `${shown.streetAddress}, ${shown.postalCode} ${shown.city}` : null;
  const canDocument = visit.status === 'in_progress' || visit.status === 'done';

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await refresh();
            setRefreshing(false);
          }}
        />
      }
    >
      <Card>
        <Text style={styles.title}>{shown ? shown.fullName : fi.list.futureVisit}</Text>
        <Text style={styles.body}>
          {helsinkiTimeRange(visit.windowStart, visit.windowEnd)} ·{' '}
          {fi.list.minutes(visit.durationMin)}
        </Text>
        <StatusBadge status={visit.status} />
        {visit.startedAt && (
          <Text style={styles.muted}>{fi.visit.started(helsinkiTime(visit.startedAt))}</Text>
        )}
        {visit.endedAt && (
          <Text style={styles.muted}>{fi.visit.ended(helsinkiTime(visit.endedAt))}</Text>
        )}
      </Card>

      {message && <Notice tone="error">{message}</Notice>}
      {visit.status === 'cancelled' && <Notice tone="warning">{fi.visit.cancelledNote}</Notice>}
      {/* Only a future visit has details still to come; yesterday's visit shows none. */}
      {!client && visit.status !== 'cancelled' && visit.visitDate > helsinkiDate() && (
        <Notice>{fi.visit.futureNote}</Notice>
      )}

      {visit.status === 'planned' && client && (
        <Button
          label={fi.visit.start}
          onPress={() => void transition('in_progress')}
          busy={busy}
          large
        />
      )}
      {visit.status === 'in_progress' && (
        <Button label={fi.visit.end} onPress={confirmEnd} busy={busy} large />
      )}
      {canDocument && (
        <Button
          label={visit.status === 'done' ? fi.visit.documentAgain : fi.visit.document}
          variant={visit.status === 'in_progress' ? 'secondary' : 'primary'}
          onPress={() => router.push(`/visit/${visit.id}/document`)}
          large
        />
      )}

      {address && (
        <Card>
          <SectionTitle>{fi.visit.address}</SectionTitle>
          <Text style={styles.body}>{address}</Text>
          <Button
            label={fi.visit.openMap}
            variant="secondary"
            onPress={() => void Linking.openURL(mapUrl(address))}
          />
          {client?.phone && (
            <Button
              label={fi.visit.call}
              variant="secondary"
              onPress={() => void Linking.openURL(`tel:${client.phone?.replace(/\s/g, '')}`)}
            />
          )}
        </Card>
      )}

      {client?.importantNotes && (
        <Card style={{ borderColor: '#f59e0b', backgroundColor: '#fffbeb' }}>
          <SectionTitle>{fi.visit.importantNotes}</SectionTitle>
          <Text style={styles.body}>{client.importantNotes}</Text>
        </Card>
      )}

      {client?.accessInstructions && (
        <Card>
          <SectionTitle>{fi.visit.accessInstructions}</SectionTitle>
          <Text style={styles.body}>{client.accessInstructions}</Text>
        </Card>
      )}

      <Card>
        <SectionTitle>{fi.visit.instructions}</SectionTitle>
        <Text style={styles.body}>{visit.instructions?.trim() || fi.visit.noInstructions}</Text>
        {visit.tasks.length > 0 && (
          <View style={{ gap: 4, marginTop: 6 }}>
            <Text style={styles.label}>{fi.visit.tasks}</Text>
            {visit.tasks.map((task) => (
              <Text key={task.id} style={styles.body}>
                • {task.label}
              </Text>
            ))}
          </View>
        )}
      </Card>

      {client && (
        <Card>
          <SectionTitle>{fi.visit.recentDocumentation}</SectionTitle>
          {client.documentation.length === 0 ? (
            <Text style={styles.muted}>{fi.visit.noDocumentation}</Text>
          ) : (
            client.documentation.map((entry) => (
              <View key={entry.id} style={{ gap: 2, paddingVertical: 6 }}>
                <Text style={styles.muted}>
                  {entry.authorName} · {formatDateTimeFi(entry.createdAt)}
                  {entry.correctsId ? ` · ${fi.visit.correction}` : ''}
                </Text>
                <Text style={styles.body}>{entry.body}</Text>
              </View>
            ))
          )}
        </Card>
      )}

      {client && visit.status !== 'cancelled' && (
        <Button
          label={fi.visit.reportIncident}
          variant="danger"
          onPress={() => router.push(`/visit/${visit.id}/incident`)}
        />
      )}
    </ScrollView>
  );
}
