import type { RealtimeChannel } from '@supabase/supabase-js';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { addDays, helsinkiDate } from '@kotiohjaus/shared';
import { DayHeader, DayStatus } from '@/components/DayHeader';
import { DayVisitCard } from '@/components/DayVisitCard';
import { Button, Notice, styles } from '@/components/ui';
import { summarizeDay } from '@/lib/daySummary';
import { fi } from '@/lib/fi';
import { outbox, useOutboxItems } from '@/lib/outbox';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { loadDay, loadShift, loadTeamName } from '@/lib/visits';
import type { DayList, ShiftTimes, Visit } from '@/lib/visits';

/**
 * "Minun päiväni": the employee's day. A summary at the top (the day, team, shift and how
 * the visits are going) and the visits as cards, in the order the supervisor set.
 *
 * The day list comes from get_my_day, which writes the access log on every load. The
 * client's name and address show today and tomorrow; phone, access instructions, notes
 * and documentation unlock on the day of the visit, on the visit screen.
 */
export default function MyDayScreen() {
  const router = useRouter();
  const { staff, signOut } = useSession();
  const { waiting, failed } = useOutboxItems();
  const [isToday, setIsToday] = useState(true);
  const [day, setDay] = useState<DayList | null>(null);
  const [shift, setShift] = useState<ShiftTimes | null | undefined>(undefined);
  const [teamName, setTeamName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const userId = staff?.userId ?? '';
  const teamId = staff?.teamId ?? null;
  const today = helsinkiDate();
  const date = isToday ? today : addDays(today, 1);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      const [nextDay, nextShift] = await Promise.all([loadDay(date), loadShift(userId, date)]);
      setDay(nextDay);
      setShift(nextShift);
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

  useEffect(() => {
    let active = true;
    loadTeamName(teamId)
      .then((name) => {
        if (active) setTeamName(name);
      })
      .catch(() => {
        // The team name is decoration; the day works without it.
      });
    return () => {
      active = false;
    };
  }, [teamId]);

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

  function showDay(nextIsToday: boolean) {
    if (nextIsToday === isToday) return;
    setDay(null);
    setShift(undefined);
    setIsToday(nextIsToday);
  }

  async function onPullToRefresh() {
    setRefreshing(true);
    await Promise.all([refresh(), outbox.flush()]);
    setRefreshing(false);
  }

  const visits = useMemo(() => day?.visits ?? [], [day]);
  const summary = useMemo(() => (day ? summarizeDay(visits) : null), [day, visits]);
  const firstName = staff?.fullName.split(' ')[0] ?? null;

  const renderVisit = ({ item }: { item: Visit }) => (
    <DayVisitCard
      visit={item}
      client={day?.clients[item.clientId]}
      onPress={() => router.push(`/visit/${item.id}`)}
    />
  );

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
          <DayHeader
            isToday={isToday}
            date={date}
            firstName={firstName}
            teamName={teamName}
            shift={shift}
            summary={summary}
            onShowToday={() => showDay(true)}
            onShowTomorrow={() => showDay(false)}
          />
          <DayStatus summary={summary} isToday={isToday} />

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
