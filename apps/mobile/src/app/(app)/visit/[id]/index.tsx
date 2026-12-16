import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { helsinkiDate, isVersionConflict } from '@kotiohjaus/shared';
import { NoteList } from '@/components/NoteList';
import { TaskBanner, VisitHeader, VisitStats } from '@/components/VisitHeader';
import { Button, Card, LoadingScreen, Notice, SectionTitle, colors, styles } from '@/components/ui';
import { loadClientNotes } from '@/lib/client';
import type { ClientNote } from '@/lib/client';
import { taskProgress } from '@/lib/daySummary';
import { fi } from '@/lib/fi';
import { loadClientForVisit, loadOwnVisit, transitionVisit } from '@/lib/visits';
import type { ClientForVisit, ClientSummary, Visit } from '@/lib/visits';

const NOTES_ON_VISIT = 3;

function mapUrl(address: string): string {
  const query = encodeURIComponent(address);
  return Platform.OS === 'ios' ? `http://maps.apple.com/?q=${query}` : `geo:0,0?q=${query}`;
}

function DetailRow({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress?: () => void;
}) {
  const content = (
    <View style={local.detailRow}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={local.detailLabel}>{label}</Text>
        <Text style={styles.body}>{value}</Text>
      </View>
      {onPress && <Text style={local.rowChevron}>›</Text>}
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      style={({ pressed }) => pressed && { opacity: 0.7 }}
    >
      {content}
    </Pressable>
  );
}

/**
 * One visit, in the style of the day screen: a coloured header with the client, started /
 * duration / ended, the task status, the client's notes, and the details. The main action
 * (start, end, document) stays at the bottom of the screen.
 *
 * Name and address come with the visit (get_my_visit) from the day before. On the day of
 * the visit the screen also shows the phone, access instructions, important notes and the
 * notes, and the client menu opens from the name. Every read is logged by the database.
 */
export default function VisitScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [visit, setVisit] = useState<Visit | null>(null);
  const [client, setClient] = useState<ClientForVisit | null>(null);
  const [summary, setSummary] = useState<ClientSummary | null>(null);
  const [completed, setCompleted] = useState<string[]>([]);
  const [notes, setNotes] = useState<ClientNote[] | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showInstructions, setShowInstructions] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const own = await loadOwnVisit(id);
      if (!own) {
        setState('missing');
        return;
      }
      const next = own.visit;
      setVisit(next);
      setSummary(own.client);
      setCompleted(own.completedTasks);
      // Sensitive details and the client's notes only on the day itself.
      const isToday = next.visitDate === helsinkiDate() && next.status !== 'cancelled';
      if (isToday) {
        const [details, clientNotes] = await Promise.all([
          loadClientForVisit(next.id),
          loadClientNotes(next.clientId),
        ]);
        setClient(details);
        setNotes(clientNotes);
      } else {
        setClient(null);
        setNotes(null);
      }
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
  const progress = taskProgress(visit.tasks, completed);
  const ticked = new Set(completed);
  const openClient = client
    ? () =>
        router.push({
          pathname: '/client/[id]',
          params: { id: visit.clientId, name: client.client.fullName },
        })
    : null;
  const document = () => router.push(`/visit/${visit.id}/document`);

  // The main action, kept at the bottom of the screen.
  let action: React.ReactNode = null;
  if (visit.status === 'planned' && client) {
    action = (
      <Button
        label={fi.visit.start}
        onPress={() => void transition('in_progress')}
        busy={busy}
        large
      />
    );
  } else if (visit.status === 'in_progress') {
    action = (
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button
          label={fi.visit.document}
          variant="secondary"
          onPress={document}
          large
          style={{ flex: 1 }}
        />
        <Button label={fi.visit.end} onPress={confirmEnd} busy={busy} large style={{ flex: 1 }} />
      </View>
    );
  } else if (visit.status === 'done') {
    action = <Button label={fi.visit.documentAgain} onPress={document} large />;
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: action ? 120 : 24 }]}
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
        <VisitHeader visit={visit} clientName={shown?.fullName ?? null} onOpenClient={openClient} />
        <VisitStats visit={visit} />
        <TaskBanner done={progress.done} total={progress.total} />

        {message && <Notice tone="error">{message}</Notice>}
        {visit.status === 'cancelled' && <Notice tone="warning">{fi.visit.cancelledNote}</Notice>}
        {/* Only a future visit has details still to come; yesterday's visit shows none. */}
        {!client && visit.status !== 'cancelled' && visit.visitDate > helsinkiDate() && (
          <Notice>{fi.visit.futureNote}</Notice>
        )}

        {client?.importantNotes && (
          <Card style={{ borderColor: '#f59e0b', backgroundColor: colors.warningSurface }}>
            <SectionTitle>{fi.visit.importantNotes}</SectionTitle>
            <Text style={styles.body}>{client.importantNotes}</Text>
          </Card>
        )}

        {notes && openClient && (
          <Card>
            <View style={local.sectionHeader}>
              <SectionTitle>{fi.visit.notes}</SectionTitle>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={fi.visit.addNote}
                onPress={() =>
                  router.push({
                    pathname: '/client/[id]/notes',
                    params: { id: visit.clientId },
                  })
                }
                hitSlop={10}
                style={local.addButton}
              >
                <Text style={local.addButtonText}>+</Text>
              </Pressable>
            </View>
            <NoteList notes={notes.slice(0, NOTES_ON_VISIT)} empty={fi.visit.noNotes} />
            {notes.length > NOTES_ON_VISIT && (
              <Button
                label={fi.visit.allNotes(notes.length)}
                variant="secondary"
                onPress={() =>
                  router.push({
                    pathname: '/client/[id]/notes',
                    params: { id: visit.clientId },
                  })
                }
              />
            )}
          </Card>
        )}

        <Card style={{ gap: 0, paddingVertical: 4 }}>
          {address && (
            <DetailRow
              label={fi.visit.address}
              value={address}
              onPress={() => void Linking.openURL(mapUrl(address))}
            />
          )}
          {client?.phone && (
            <DetailRow
              label={fi.visit.phone}
              value={client.phone}
              onPress={() => void Linking.openURL(`tel:${client.phone?.replace(/\s/g, '')}`)}
            />
          )}
          {client?.accessInstructions && (
            <DetailRow label={fi.visit.accessInstructions} value={client.accessInstructions} />
          )}

          <View style={local.detailRow}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={local.detailLabel}>{fi.visit.visitInstructions}</Text>
              {showInstructions && (
                <>
                  <Text style={styles.body}>
                    {visit.instructions?.trim() || fi.visit.noInstructions}
                  </Text>
                  {visit.tasks.map((task) => (
                    <Text key={task.id} style={styles.body}>
                      {ticked.has(task.id) ? '✓' : '○'} {task.label}
                    </Text>
                  ))}
                </>
              )}
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => setShowInstructions((v) => !v)}
            style={local.toggle}
          >
            <Text style={local.toggleText}>
              {showInstructions ? fi.visit.showLess : fi.visit.showMore}
            </Text>
          </Pressable>
        </Card>

        {client && visit.status !== 'cancelled' && (
          <Button
            label={fi.visit.reportIncident}
            variant="danger"
            onPress={() => router.push(`/visit/${visit.id}/incident`)}
          />
        )}
      </ScrollView>

      {action && (
        <View style={[local.actionBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          {action}
        </View>
      )}
    </View>
  );
}

const local = StyleSheet.create({
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  addButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#eef2ff',
  },
  addButtonText: { fontSize: 26, lineHeight: 28, fontWeight: '600', color: colors.primary },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  detailLabel: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.muted,
  },
  rowChevron: { fontSize: 28, color: colors.primary, fontWeight: '600' },
  toggle: { alignItems: 'center', paddingVertical: 12, minHeight: 48, justifyContent: 'center' },
  toggleText: { fontSize: 16, fontWeight: '600', color: colors.primary },
  actionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: 'rgba(241, 245, 249, 0.96)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
