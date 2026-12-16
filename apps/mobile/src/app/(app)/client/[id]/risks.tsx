import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Text, View } from 'react-native';
import {
  RISK_CATEGORY_LABEL,
  RISK_LEVEL_LABEL,
  formatDateFi,
  formatDateTimeFi,
} from '@kotiohjaus/shared';
import type { RiskLevel } from '@kotiohjaus/shared';
import { ClientScreen } from '@/components/ClientScreen';
import { Card, SectionTitle, colors, styles } from '@/components/ui';
import { loadClientRisks } from '@/lib/client';
import { fi } from '@/lib/fi';
import { useClientData } from '@/lib/useClientData';

// Level is always written out too, never shown by colour alone.
const LEVEL_COLORS: Record<RiskLevel, { background: string; text: string }> = {
  high: { background: colors.dangerSurface, text: colors.danger },
  medium: { background: colors.warningSurface, text: colors.warningText },
  low: { background: colors.successSurface, text: colors.successText },
};

/** Riskien arviointi: the latest assessment, highest risks first. Read-only. */
export default function ClientRisksScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, refresh } = useClientData(useCallback(() => loadClientRisks(id), [id]));

  return (
    <ClientScreen state={state} refresh={refresh}>
      {({ assessment }) =>
        assessment === null ? (
          <Text style={styles.body}>{fi.client.risksEmpty}</Text>
        ) : (
          <>
            <Text style={styles.muted}>
              {fi.client.version(
                assessment.version,
                assessment.assessed_by_name,
                formatDateTimeFi(assessment.assessed_at),
              )}
              {assessment.next_review &&
                ` · ${fi.client.reviewOn(formatDateFi(assessment.next_review))}`}
            </Text>
            {assessment.summary && (
              <Card>
                <Text style={styles.body}>{assessment.summary}</Text>
              </Card>
            )}
            {assessment.items.map((item) => {
              const tone = LEVEL_COLORS[item.level];
              return (
                <Card key={item.category}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <SectionTitle>{RISK_CATEGORY_LABEL[item.category]}</SectionTitle>
                    </View>
                    <View style={[styles.badge, { backgroundColor: tone.background }]}>
                      <Text style={[styles.badgeText, { color: tone.text }]}>
                        {fi.client.riskLevel(RISK_LEVEL_LABEL[item.level])}
                      </Text>
                    </View>
                  </View>
                  {item.measures !== '' && <Text style={styles.body}>{item.measures}</Text>}
                </Card>
              );
            })}
            <Text style={styles.muted}>{fi.client.readOnly}</Text>
          </>
        )
      }
    </ClientScreen>
  );
}
