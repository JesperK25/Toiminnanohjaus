// The top of the employee's day: which day it is, the team, the shift and how the visits
// are going. Kotiohjaus' own look: an indigo panel with soft sky-blue shapes.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatLongDateFi, helsinkiTime, helsinkiTimeRange } from '@kotiohjaus/shared';
import { colors } from '@/components/ui';
import { formatDurationFi } from '@/lib/daySummary';
import type { DaySummary } from '@/lib/daySummary';
import { fi } from '@/lib/fi';
import type { ShiftTimes } from '@/lib/visits';

const hero = {
  background: '#3f3cbb',
  shapeA: '#38bdf8',
  shapeB: '#818cf8',
  text: '#ffffff',
  soft: '#e0e7ff',
  button: 'rgba(255, 255, 255, 0.18)',
} as const;

interface ArrowProps {
  direction: 'back' | 'forward';
  label: string;
  visible: boolean;
  onPress: () => void;
}

function Arrow({ direction, label, visible, onPress }: ArrowProps) {
  // An invisible placeholder keeps the title centred when there is nowhere to go.
  if (!visible) return <View style={local.arrow} importantForAccessibility="no" />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [local.arrow, local.arrowButton, pressed && { opacity: 0.7 }]}
    >
      <Text style={local.arrowText}>{direction === 'back' ? '‹' : '›'}</Text>
    </Pressable>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={local.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text style={local.factLabel}>{label}</Text>
      <Text style={local.factValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

interface DayHeaderProps {
  isToday: boolean;
  date: string;
  firstName: string | null;
  teamName: string | null;
  /** undefined while loading, null when there is no shift that day. */
  shift: ShiftTimes | null | undefined;
  /** null while loading. */
  summary: DaySummary | null;
  onShowToday: () => void;
  onShowTomorrow: () => void;
}

export function DayHeader({
  isToday,
  date,
  firstName,
  teamName,
  shift,
  summary,
  onShowToday,
  onShowTomorrow,
}: DayHeaderProps) {
  const shiftText =
    shift === undefined
      ? '…'
      : shift === null
        ? fi.list.noShift
        : helsinkiTimeRange(shift.startsAt, shift.endsAt);
  const visitsText = summary ? fi.list.progress(summary.done, summary.total) : '…';

  let timeLine: string | null = null;
  if (summary && summary.total > 0) {
    const planned = formatDurationFi(summary.plannedMin);
    timeLine =
      isToday && summary.done > 0
        ? fi.list.reported(formatDurationFi(summary.reportedMin), planned)
        : fi.list.planned(planned);
  }

  return (
    <View style={local.hero}>
      <View style={[local.shape, local.shapeA]} />
      <View style={[local.shape, local.shapeB]} />

      {firstName && <Text style={local.greeting}>{fi.list.greeting(firstName)}</Text>}

      <View style={local.titleRow}>
        <Arrow
          direction="back"
          label={fi.list.previousDay}
          visible={!isToday}
          onPress={onShowToday}
        />
        <View style={local.titleBlock}>
          <Text accessibilityRole="header" style={local.title}>
            {isToday ? fi.list.today : fi.list.tomorrow}
          </Text>
          <Text style={local.date}>{formatLongDateFi(date)}</Text>
        </View>
        <Arrow
          direction="forward"
          label={fi.list.nextDay}
          visible={isToday}
          onPress={onShowTomorrow}
        />
      </View>

      <View style={local.facts}>
        <Fact label={fi.list.teamLabel} value={teamName ?? '–'} />
        <Fact label={fi.list.shiftLabel} value={shiftText} />
        <Fact label={fi.list.visitsLabel} value={visitsText} />
      </View>

      {timeLine && <Text style={local.timeLine}>{timeLine}</Text>}
    </View>
  );
}

type Tone = { background: string; text: string };

const STATE_TONE: Record<'allDone' | 'finished' | 'inProgress' | 'upcoming', Tone> = {
  allDone: { background: colors.successSurface, text: colors.successText },
  finished: { background: '#e2e8f0', text: colors.text },
  inProgress: { background: colors.infoSurface, text: colors.infoText },
  upcoming: { background: '#eef2ff', text: '#312e81' },
};

/** One line under the header: what is going on, or what comes next. */
export function DayStatus({ summary, isToday }: { summary: DaySummary | null; isToday: boolean }) {
  if (!summary || summary.state === 'empty') return null;

  let text: string;
  if (summary.state === 'allDone') text = `✓  ${fi.list.allDone}`;
  else if (summary.state === 'finished') text = fi.list.finished;
  else if (summary.state === 'inProgress' && summary.current?.startedAt) {
    text = fi.list.inProgress(helsinkiTime(summary.current.startedAt));
  } else if (summary.next) {
    const time = helsinkiTime(summary.next.windowStart);
    text = isToday ? fi.list.next(time) : fi.list.firstTomorrow(time);
  } else {
    return null;
  }

  const tone = STATE_TONE[summary.state];
  return (
    <View style={local.statusRow} accessibilityLiveRegion="polite">
      <View style={[local.statusPill, { backgroundColor: tone.background }]}>
        <Text style={[local.statusText, { color: tone.text }]}>{text}</Text>
      </View>
    </View>
  );
}

const local = StyleSheet.create({
  hero: {
    backgroundColor: hero.background,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 20,
    overflow: 'hidden',
    gap: 14,
  },
  shape: { position: 'absolute', borderRadius: 999 },
  shapeA: {
    width: 260,
    height: 260,
    right: -90,
    bottom: -150,
    backgroundColor: hero.shapeA,
    opacity: 0.35,
  },
  shapeB: {
    width: 180,
    height: 180,
    left: -70,
    top: -90,
    backgroundColor: hero.shapeB,
    opacity: 0.45,
  },
  greeting: { color: hero.soft, fontSize: 15, textAlign: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleBlock: { flex: 1, alignItems: 'center', gap: 2 },
  title: { color: hero.text, fontSize: 32, fontWeight: '800', letterSpacing: 0.3 },
  date: { color: hero.soft, fontSize: 17 },
  arrow: { width: 48, height: 48 },
  arrowButton: {
    borderRadius: 24,
    backgroundColor: hero.button,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: { color: hero.text, fontSize: 32, lineHeight: 36, fontWeight: '600' },
  facts: { flexDirection: 'row', gap: 8 },
  fact: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  factLabel: {
    color: hero.soft,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  factValue: {
    color: hero.text,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  timeLine: { color: hero.text, fontSize: 15, textAlign: 'center', fontWeight: '600' },
  statusRow: { alignItems: 'center' },
  statusPill: { borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 },
  statusText: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
});
