import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Text, View } from 'react-native';
import { CARE_PLAN_AREA_LABEL, formatDateFi, formatDateTimeFi } from '@kotiohjaus/shared';
import { ClientScreen } from '@/components/ClientScreen';
import { Card, SectionTitle, colors, styles } from '@/components/ui';
import { loadClientCarePlan } from '@/lib/client';
import { fi } from '@/lib/fi';
import { useClientData } from '@/lib/useClientData';

/** Hoitosuunnitelma: the latest version, read-only. Supervisors save new versions on the web. */
export default function ClientCarePlanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, refresh } = useClientData(useCallback(() => loadClientCarePlan(id), [id]));

  return (
    <ClientScreen state={state} refresh={refresh}>
      {({ plan }) =>
        plan === null ? (
          <Text style={styles.body}>{fi.client.carePlanEmpty}</Text>
        ) : (
          <>
            <Text style={styles.muted}>
              {fi.client.version(
                plan.version,
                plan.created_by_name,
                formatDateTimeFi(plan.created_at),
              )}
              {plan.review_date && ` · ${fi.client.reviewOn(formatDateFi(plan.review_date))}`}
            </Text>
            <Card>
              <SectionTitle>{fi.client.goals}</SectionTitle>
              <Text style={styles.body}>{plan.goals}</Text>
            </Card>
            {plan.sections.map((section) => (
              <Card key={section.area}>
                <SectionTitle>{CARE_PLAN_AREA_LABEL[section.area]}</SectionTitle>
                {section.need !== '' && (
                  <View style={{ gap: 2 }}>
                    <Text style={styles.label}>{fi.client.need}</Text>
                    <Text style={styles.body}>{section.need}</Text>
                  </View>
                )}
                {section.actions !== '' && (
                  <View
                    style={{
                      gap: 2,
                      marginTop: 4,
                      borderRadius: 8,
                      padding: 10,
                      backgroundColor: colors.infoSurface,
                    }}
                  >
                    <Text style={[styles.label, { color: colors.infoText }]}>
                      {fi.client.actions}
                    </Text>
                    <Text style={[styles.body, { color: colors.infoText }]}>{section.actions}</Text>
                  </View>
                )}
              </Card>
            ))}
            <Text style={styles.muted}>{fi.client.readOnly}</Text>
          </>
        )
      }
    </ClientScreen>
  );
}
