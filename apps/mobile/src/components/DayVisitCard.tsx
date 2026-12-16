// One visit on the employee's day list. Status is always shown as text as well as colour.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { helsinkiTime, helsinkiTimeRange } from '@kotiohjaus/shared';
import type { VisitStatus } from '@kotiohjaus/shared';
import { StatusBadge, colors } from '@/components/ui';
import { initials } from '@/lib/daySummary';
import { fi } from '@/lib/fi';
import type { ClientSummary, Visit } from '@/lib/visits';

const AVATAR_TONE: Record<VisitStatus, { background: string; text: string }> = {
  planned: { background: '#e0e7ff', text: '#312e81' },
  in_progress: { background: colors.infoSurface, text: colors.infoText },
  done: { background: colors.successSurface, text: colors.successText },
  cancelled: { background: '#e2e8f0', text: colors.muted },
  missed: { background: colors.warningSurface, text: colors.warningText },
};

/** What the time line says: the actual times once known, otherwise the planned window. */
export function visitTimeText(visit: Visit): string {
  if (visit.status === 'done' && visit.startedAt && visit.endedAt) {
    return fi.list.doneAt(helsinkiTimeRange(visit.startedAt, visit.endedAt));
  }
  if (visit.status === 'in_progress' && visit.startedAt) {
    return fi.list.startedAt(helsinkiTime(visit.startedAt));
  }
  return helsinkiTimeRange(visit.windowStart, visit.windowEnd);
}

interface DayVisitCardProps {
  visit: Visit;
  /** Missing for a cancelled visit: the database does not reveal its client. */
  client: ClientSummary | undefined;
  onPress: () => void;
}

export function DayVisitCard({ visit, client, onPress }: DayVisitCardProps) {
  const name = client?.fullName ?? fi.list.futureVisit;
  const tone = AVATAR_TONE[visit.status];
  const cancelled = visit.status === 'cancelled';
  const current = visit.status === 'in_progress';
  const timeText = visitTimeText(visit);
  const address = client ? `${client.streetAddress}, ${client.city}` : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, timeText, address, fi.status[visit.status]]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint={fi.list.openVisit}
      onPress={onPress}
      style={({ pressed }) => [
        local.card,
        current && local.cardCurrent,
        cancelled && local.cardCancelled,
        pressed && { opacity: 0.85 },
      ]}
    >
      <View style={local.side}>
        <View style={[local.avatar, { backgroundColor: tone.background }]}>
          <Text style={[local.avatarText, { color: tone.text }]}>
            {client ? initials(client.fullName) : '–'}
          </Text>
        </View>
        <Text style={local.duration}>{fi.list.minutes(visit.durationMin)}</Text>
      </View>

      <View style={local.main}>
        <Text style={[local.name, cancelled && local.struck]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={local.time}>
          {visit.status === 'done' ? '✓ ' : ''}
          {timeText}
        </Text>
        {address && (
          <Text style={local.address} numberOfLines={1}>
            {address}
          </Text>
        )}
        <StatusBadge status={visit.status} />
      </View>

      <Text style={local.chevron} importantForAccessibility="no">
        ›
      </Text>
    </Pressable>
  );
}

const local = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 14,
    paddingLeft: 14,
    paddingRight: 10,
    minHeight: 96,
  },
  cardCurrent: { borderColor: colors.infoText, borderWidth: 2 },
  cardCancelled: { opacity: 0.6 },
  side: { alignItems: 'center', gap: 6, width: 60 },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 20, fontWeight: '800' },
  duration: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  main: { flex: 1, gap: 4 },
  name: { fontSize: 18, fontWeight: '700', color: colors.text },
  struck: { textDecorationLine: 'line-through' },
  time: { fontSize: 16, color: colors.text, fontVariant: ['tabular-nums'] },
  address: { fontSize: 14, color: colors.muted },
  chevron: { fontSize: 30, color: colors.border, fontWeight: '600', paddingHorizontal: 2 },
});
