import { Redirect, Stack } from 'expo-router';
import { Text } from 'react-native';
import { Button, CenteredMessage, LoadingScreen, colors, styles } from '@/components/ui';
import { fi } from '@/lib/fi';
import { useSession } from '@/lib/session';

function AccessMessage({ title, body }: { title: string; body: string }) {
  const { signOut } = useSession();
  return (
    <CenteredMessage>
      <Text accessibilityRole="header" style={[styles.title, { textAlign: 'center' }]}>
        {title}
      </Text>
      <Text style={[styles.body, { textAlign: 'center' }]}>{body}</Text>
      <Button label={fi.access.signOut} onPress={() => void signOut()} variant="secondary" />
    </CenteredMessage>
  );
}

/**
 * Session gate and role gate for every signed-in screen.
 * This is only about what to SHOW. What a user can read or do is enforced by RLS.
 */
export default function AppLayout() {
  const { status, staff } = useSession();

  if (status === 'loading') return <LoadingScreen />;
  if (status === 'signedOut') return <Redirect href="/phone" />;
  if (status === 'noAccess' || !staff) {
    return <AccessMessage title={fi.access.noAccessTitle} body={fi.access.noAccessBody} />;
  }
  if (staff.role === 'supervisor') {
    return <AccessMessage title={fi.access.supervisorTitle} body={fi.access.supervisorBody} />;
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ title: fi.list.title }} />
      <Stack.Screen name="visit/[id]/index" options={{ title: fi.visit.title }} />
      <Stack.Screen name="visit/[id]/document" options={{ title: fi.document.title }} />
      <Stack.Screen name="visit/[id]/incident" options={{ title: fi.incident.title }} />
      <Stack.Screen name="team" options={{ title: fi.team.title }} />
      <Stack.Screen name="announcements" options={{ title: fi.announcements.title }} />
    </Stack>
  );
}
