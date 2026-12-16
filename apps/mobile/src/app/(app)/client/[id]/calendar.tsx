import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { helsinkiDate, helsinkiTimeRange } from '@kotiohjaus/shared';
import { ClientScreen } from '@/components/ClientScreen';
import { StatusBadge, colors, styles } from '@/components/ui';
import { loadClientCalendar } from '@/lib/client';
import { groupByDay, publishLabel } from '@/lib/clientCalendar';
import { fi } from '@/lib/fi';
import { useClientData } from '@/lib/useClientData';

/**
 * Kalenteri: the client's visits for the next 30 days. On a published day it says who is
 * coming; otherwise when the list is expected ("Lista julkaistaan 21.12.").
 */
export default function ClientCalendarScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, refresh } = useClientData(useCallback(() => loadClientCalendar(id), [id]));
  const today = helsinkiDate();

  return (
    <ClientScreen state={state} refresh={refresh} intro={fi.client.calendarIntro}>
      {(entries) =>
        entries.length === 0 ? (
          <Text style={styles.body}>{fi.client.calendarEmpty}</Text>
        ) : (
          groupByDay(entries, today).map((group) => (
            <View key={group.date} style={local.day}>
              <Text accessibilityRole="header" style={local.dayTitle}>
                {group.title}
              </Text>
              {group.entries.map((entry) => (
                <View
                  key={entry.visitId}
                  style={[local.entry, entry.mine && local.entryMine]}
                  accessible
                  accessibilityLabel={[
                    group.title,
                    helsinkiTimeRange(entry.windowStart, entry.windowEnd),
                    entry.published
                      ? (entry.assigneeName ?? '–')
                      : publishLabel(entry.visitDate, today),
                    entry.mine ? fi.client.you : null,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={local.time}>
                      {helsinkiTimeRange(entry.windowStart, entry.windowEnd)} ·{' '}
                      {fi.list.minutes(entry.durationMin)}
                    </Text>
                    {entry.published ? (
                      <Text style={local.who}>
                        {entry.assigneeName ?? '–'}
                        {entry.mine ? ` (${fi.client.you})` : ''}
                      </Text>
                    ) : (
                      <Text style={local.pending}>{publishLabel(entry.visitDate, today)}</Text>
                    )}
                  </View>
                  {entry.status !== 'planned' && <StatusBadge status={entry.status} />}
                </View>
              ))}
            </View>
          ))
        )
      }
    </ClientScreen>
  );
}

const local = StyleSheet.create({
  day: { gap: 8 },
  dayTitle: { fontSize: 16, fontWeight: '800', color: colors.text, marginTop: 4 },
  entry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
  },
  entryMine: { borderColor: colors.primary, borderWidth: 2 },
  time: { fontSize: 16, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  who: { fontSize: 15, color: colors.text },
  pending: { fontSize: 15, color: colors.muted, fontStyle: 'italic' },
});
