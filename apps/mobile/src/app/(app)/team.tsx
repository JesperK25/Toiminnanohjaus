import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { formatDateFi, helsinkiDate, helsinkiTimeRange } from '@kotiohjaus/shared';
import { Card, Notice, StatusBadge, colors, styles } from '@/components/ui';
import { fi } from '@/lib/fi';
import { doneCount, groupByAssignee } from '@/lib/teamVisits';
import type { TeamSection } from '@/lib/teamVisits';
import { loadTeamVisits } from '@/lib/visits';

/**
 * "Toisten hoitajien käynnit": what the rest of the employee's team is doing today.
 *
 * Read-only, and deliberately narrow: a time, a status, the colleague and the client's
 * name. There is nothing to tap, because the address, instructions and documentation of
 * a visit belong to the nurse it is assigned to. The database enforces that; this screen
 * only shows what get_team_visits() returns.
 */
export default function TeamScreen() {
  const [sections, setSections] = useState<TeamSection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setSections(groupByAssignee(await loadTeamVisits()));
      setError(null);
    } catch {
      setError(fi.networkError);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  return (
    <SectionList
      style={styles.screen}
      contentContainerStyle={styles.content}
      sections={(sections ?? []).map((section) => ({ ...section, data: section.visits }))}
      keyExtractor={(visit) => visit.visitId}
      stickySectionHeadersEnabled={false}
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
      ListHeaderComponent={
        <View style={{ gap: 12 }}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            {formatDateFi(helsinkiDate())}
          </Text>
          <Notice>{fi.team.intro}</Notice>
          {error && <Notice tone="error">{error}</Notice>}
        </View>
      }
      ListEmptyComponent={
        sections ? (
          <Notice tone="warning">{fi.team.none}</Notice>
        ) : (
          <Text style={styles.muted}>{fi.loading}</Text>
        )
      }
      renderSectionHeader={({ section }) => (
        <View style={local.sectionHeader}>
          <Text accessibilityRole="header" style={local.nurse}>
            {section.assigneeName}
          </Text>
          <Text style={styles.muted}>
            {fi.list.count(section.visits.length)} ·{' '}
            {fi.team.progress(doneCount(section), section.visits.length)}
          </Text>
        </View>
      )}
      renderItem={({ item }) => (
        <Card>
          <View style={local.row}>
            <Text style={local.time}>{helsinkiTimeRange(item.windowStart, item.windowEnd)}</Text>
            <Text style={styles.muted}>{fi.list.minutes(item.durationMin)}</Text>
          </View>
          <Text style={local.client}>{item.clientName}</Text>
          <StatusBadge status={item.status} />
        </Card>
      )}
    />
  );
}

const local = StyleSheet.create({
  sectionHeader: { marginTop: 8, gap: 2 },
  nurse: { fontSize: 18, fontWeight: '700', color: colors.text },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  time: { fontSize: 17, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  client: { fontSize: 17, fontWeight: '600', color: colors.text },
});
