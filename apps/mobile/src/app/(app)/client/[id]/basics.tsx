import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Linking, Platform, Text } from 'react-native';
import { ClientScreen } from '@/components/ClientScreen';
import { Button, Card, SectionTitle, colors, styles } from '@/components/ui';
import { loadClientProfile } from '@/lib/client';
import { fi } from '@/lib/fi';
import { useClientData } from '@/lib/useClientData';

function mapUrl(address: string): string {
  const query = encodeURIComponent(address);
  return Platform.OS === 'ios' ? `http://maps.apple.com/?q=${query}` : `geo:0,0?q=${query}`;
}

/** Perustiedot: address, phone, access instructions and important notes (get_client). */
export default function ClientBasicsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, refresh } = useClientData(useCallback(() => loadClientProfile(id), [id]));

  return (
    <ClientScreen state={state} refresh={refresh}>
      {(profile) => {
        const address = `${profile.client.streetAddress}, ${profile.client.postalCode} ${profile.client.city}`;
        return (
          <>
            <Text accessibilityRole="header" style={styles.title}>
              {profile.client.fullName}
            </Text>

            {profile.importantNotes && (
              <Card style={{ borderColor: '#f59e0b', backgroundColor: colors.warningSurface }}>
                <SectionTitle>{fi.visit.importantNotes}</SectionTitle>
                <Text style={styles.body}>{profile.importantNotes}</Text>
              </Card>
            )}

            <Card>
              <SectionTitle>{fi.visit.address}</SectionTitle>
              <Text style={styles.body}>{address}</Text>
              <Button
                label={fi.visit.openMap}
                variant="secondary"
                onPress={() => void Linking.openURL(mapUrl(address))}
              />
            </Card>

            {profile.phone && (
              <Card>
                <SectionTitle>{fi.visit.phone}</SectionTitle>
                <Text style={styles.body}>{profile.phone}</Text>
                <Button
                  label={fi.visit.call}
                  variant="secondary"
                  onPress={() => void Linking.openURL(`tel:${profile.phone?.replace(/\s/g, '')}`)}
                />
              </Card>
            )}

            {profile.accessInstructions && (
              <Card>
                <SectionTitle>{fi.visit.accessInstructions}</SectionTitle>
                <Text style={styles.body}>{profile.accessInstructions}</Text>
              </Card>
            )}
          </>
        );
      }}
    </ClientScreen>
  );
}
