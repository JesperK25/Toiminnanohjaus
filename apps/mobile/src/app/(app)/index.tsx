import type { RealtimeChannel } from '@supabase/supabase-js';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { addDays, formatDateFi, helsinkiDate, helsinkiTimeRange } from '@kotiohjaus/shared';
import { Button, Card, Notice, StatusBadge, colors, styles } from '@/components/ui';
import { fi } from '@/lib/fi';
import { outbox, useOutboxItems } from '@/lib/outbox';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { loadDay } from '@/lib/visits';
import type { DayList, Visit } from '@/lib/visits';

type DayChoice = 'today' | 'tomorrow';

/**
 * The employee's list for today (or tomorrow), in the order the supervisor set, with the
 * client's name and address. Every load is written to the access log by the database.
 * Phone, access instructions, notes and documentation unlock on the day of the visit.
 */
export default function VisitListScreen() {
  const router = useRouter();
  const { staff, signOut } = useSession();
  const { waiting, failed } = useOutboxItems();
  const [choice, setChoice] = useState<DayChoice>('today');
  const [day, setDay] = useState<DayList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const userId = staff?.userId ?? '';
  const today = helsinkiDate();
  const date = choice === 'today' ? today : addDays(today, 1);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      setDay(await loadDay(date));
      setError(null);
    } catch {
      setError(fi.networkError);
    }
  }, [userId, date]);

  // Reload whenever the screen comes back into view (for example after ending a visit).
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  // Realtime: the database nudges user:{uid} when a visit changes or a list is published.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let channel: RealtimeChannel | null = null;

    void (async () => {
      // A private channel is joined with the user's JWT, so set it before subscribing.
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel = supabase
        .channel(`user:${userId}`, { config: { private: true } })
        .on('broadcast', { event: 'visit_changed' }, () => void refresh())
        .on('broadcast', { event: 'list_published' }, () => void refresh())
        .subscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [userId, refresh]);

  async function onPullToRefresh() {
    setRefreshing(true);
    await Promise.all([refresh(), outbox.flush()]);
    setRefreshing(false);
  }

  const visits = day?.visits ?? [];
  const isToday = choice === 'today';

  const renderVisit = ({ item }: { item: Visit }) => {
    const client = day?.clients[item.clientId];
    return (
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/visit/${item.id}`)}
        style={({ pressed }) => [pressed && { opacity: 0.85 }]}
      >
        <Card style={item.status === 'cancelled' ? { opacity: 0.6 } : undefined}>
          <View style={local.row}>
            <Text style={local.time}>{helsinkiTimeRange(item.windowStart, item.windowEnd)}</Text>
            <Text style={styles.muted}>{fi.list.minutes(item.durationMin)}</Text>
          </View>
          <Text style={local.client}>{client ? client.fullName : fi.list.futureVisit}</Text>
          {client && (
            <Text style={styles.muted}>
              {client.streetAddress}, {client.postalCode} {client.city}
            </Text>
          )}
          <StatusBadge status={item.status} />
        </Card>
      </Pressable>
    );
  };

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={visits}
      keyExtractor={(v) => v.id}
      renderItem={renderVisit}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onPullToRefresh} />}
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          <Text style={styles.body}>{fi.list.greeting(staff?.fullName.split(' ')[0] ?? '')}</Text>

          <View style={local.row} accessibilityRole="tablist">
            {(['today', 'tomorrow'] as const).map((option) => (
              <Pressable
                key={option}
                accessibilityRole="tab"
                accessibilityState={{ selected: choice === option }}
                onPress={() => {
                  setDay(null);
                  setChoice(option);
                }}
                style={[local.tab, choice === option && local.tabSelected]}
              >
                <Text style={[local.tabText, choice === option && { color: colors.onPrimary }]}>
                  {fi.list[option]}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text accessibilityRole="header" style={styles.sectionTitle}>
            {formatDateFi(date)}
            {day ? ` · ${fi.list.count(visits.length)}` : ''}
          </Text>

          {failed.length > 0 && (
            <View style={{ gap: 8 }}>
              <Notice tone="error">
                {fi.list.outboxFailed(failed.length)} {fi.list.outboxFailedHint}
              </Notice>
              {failed.map((item) => (
                <Button
                  key={item.id}
                  label={`${fi.list.outboxDiscard}: ${item.payload.body.slice(0, 30)}`}
                  variant="danger"
                  onPress={() => void outbox.discard(item.id)}
                />
              ))}
            </View>
          )}
          {waiting.length > 0 && (
            <View style={{ gap: 8 }}>
              <Notice tone="warning">{fi.list.outboxWaiting(waiting.length)}</Notice>
              <Button
                label={fi.list.sendNow}
                variant="secondary"
                onPress={() => void outbox.flush()}
              />
            </View>
          )}

          {error && <Notice tone="error">{error}</Notice>}
          {!isToday && visits.length > 0 && <Notice>{fi.list.futureNote}</Notice>}
        </View>
      }
      ListEmptyComponent={
        day ? (
          <Notice>{day.published ? fi.list.noVisits : fi.list.notPublished}</Notice>
        ) : (
          <Text style={styles.muted}>{fi.loading}</Text>
        )
      }
      ListFooterComponent={
        <View style={{ gap: 12, marginTop: 12 }}>
          <Button label={fi.list.team} variant="secondary" onPress={() => router.push('/team')} />
          <Button
            label={fi.list.announcements}
            variant="secondary"
            onPress={() => router.push('/announcements')}
          />
          <Button label={fi.access.signOut} variant="secondary" onPress={() => void signOut()} />
        </View>
      }
    />
  );
}

const local = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  time: { fontSize: 17, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  client: { fontSize: 18, fontWeight: '600', color: colors.text },
  tab: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tabSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontSize: 16, fontWeight: '600', color: colors.text },
});
