// The top of the visit screen: the client, the day and time window, the status, and the
// way into the client menu. Same look as the day header.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { helsinkiTime, helsinkiTimeRange } from '@kotiohjaus/shared';
import type { VisitStatus } from '@kotiohjaus/shared';
import { colors, heroColors as hero } from '@/components/ui';
import { shortDateFi } from '@/lib/clientCalendar';
import { formatDurationFi, initials } from '@/lib/daySummary';
import { fi } from '@/lib/fi';
import type { Visit } from '@/lib/visits';

const PILL: Record<VisitStatus, { background: string; text: string }> = {
  planned: { background: '#e0e7ff', text: '#312e81' },
  in_progress: { background: colors.infoSurface, text: colors.infoText },
  done: { background: '#a7f3d0', text: colors.successText },
  cancelled: { background: '#e2e8f0', text: colors.text },
  missed: { background: colors.warningSurface, text: colors.warningText },
};

interface VisitHeaderProps {
  visit: Visit;
  /** null when the client is not shown (yesterday, cancelled). */
  clientName: string | null;
  /** Shown only when the client menu can be opened (the day of the visit). */
  onOpenClient: (() => void) | null;
}

export function VisitHeader({ visit, clientName, onOpenClient }: VisitHeaderProps) {
  const name = clientName ?? fi.list.futureVisit;
  const pill = PILL[visit.status];

  const title = (
    <View style={local.nameRow}>
      <Text accessibilityRole="header" style={local.name} numberOfLines={2}>
        {name}
      </Text>
      {onOpenClient && <Text style={local.chevron}>›</Text>}
    </View>
  );

  return (
    <View style={local.hero}>
      <View style={[local.shape, local.shapeA]} />
      <View style={[local.shape, local.shapeB]} />

      <View style={local.row}>
        <View style={local.avatar}>
          <Text style={local.avatarText}>{clientName ? initials(clientName) : '–'}</Text>
        </View>
        <View style={local.main}>
          <View style={[local.pill, { backgroundColor: pill.background }]}>
            <Text style={[local.pillText, { color: pill.text }]}>{fi.status[visit.status]}</Text>
          </View>
          {onOpenClient ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${name}. ${fi.visit.openClient}`}
              onPress={onOpenClient}
              hitSlop={6}
              style={({ pressed }) => pressed && { opacity: 0.75 }}
            >
              {title}
            </Pressable>
          ) : (
            title
          )}
          <Text style={local.when}>
            {shortDateFi(visit.visitDate)} · {helsinkiTimeRange(visit.windowStart, visit.windowEnd)}
          </Text>
        </View>
      </View>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={local.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={local.statLabel}>{label}</Text>
      <Text style={local.statValue}>{value}</Text>
    </View>
  );
}

/** Started, duration and ended, under the header. */
export function VisitStats({ visit }: { visit: Visit }) {
  const actualMin =
    visit.startedAt && visit.endedAt
      ? Math.max(0, Math.round((Date.parse(visit.endedAt) - Date.parse(visit.startedAt)) / 60000))
      : null;
  return (
    <View style={local.stats}>
      <Stat
        label={fi.visit.startedLabel}
        value={visit.startedAt ? helsinkiTime(visit.startedAt) : '–'}
      />
      <View style={local.divider} />
      <Stat
        label={fi.visit.durationLabel}
        value={formatDurationFi(actualMin ?? visit.durationMin)}
      />
      <View style={local.divider} />
      <Stat label={fi.visit.endedLabel} value={visit.endedAt ? helsinkiTime(visit.endedAt) : '–'} />
    </View>
  );
}

/** "Kaikki tehtävät tehty!" or "Tehtävät 1/3 tehty". */
export function TaskBanner({ done, total }: { done: number; total: number }) {
  if (total === 0) return null;
  const allDone = done === total;
  return (
    <View
      style={[local.banner, allDone ? local.bannerDone : local.bannerOpen]}
      accessibilityLiveRegion="polite"
    >
      <Text style={[local.bannerText, allDone && { color: colors.successText }]}>
        {allDone ? fi.visit.allTasksDone : fi.visit.tasksProgress(done, total)}
      </Text>
      {allDone && <Text style={local.bannerCheck}>✓</Text>}
    </View>
  );
}

const local = StyleSheet.create({
  hero: {
    backgroundColor: hero.background,
    borderRadius: 20,
    padding: 16,
    overflow: 'hidden',
  },
  shape: { position: 'absolute', borderRadius: 999 },
  shapeA: {
    width: 240,
    height: 240,
    right: -80,
    bottom: -150,
    backgroundColor: hero.shapeA,
    opacity: 0.35,
  },
  shapeB: {
    width: 160,
    height: 160,
    left: -70,
    top: -90,
    backgroundColor: hero.shapeB,
    opacity: 0.45,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  avatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#ffffff',
    borderWidth: 3,
    borderColor: hero.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 26, fontWeight: '800', color: hero.background },
  main: { flex: 1, gap: 6 },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  pillText: { fontSize: 14, fontWeight: '700' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1, color: hero.text, fontSize: 22, fontWeight: '800' },
  chevron: { color: hero.text, fontSize: 30, lineHeight: 30, fontWeight: '600' },
  when: { color: hero.soft, fontSize: 16, fontVariant: ['tabular-nums'] },
  stats: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
  },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  statLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: colors.muted,
  },
  statValue: { fontSize: 18, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  divider: { width: 1, backgroundColor: colors.border },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  bannerDone: { backgroundColor: colors.successSurface },
  bannerOpen: { backgroundColor: colors.infoSurface },
  bannerText: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: colors.infoText,
  },
  bannerCheck: { fontSize: 22, fontWeight: '800', color: colors.successText },
});
