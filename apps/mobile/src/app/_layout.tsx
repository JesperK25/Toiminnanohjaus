import * as Notifications from 'expo-notifications';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { CenteredMessage, colors, styles } from '@/components/ui';
import { env } from '@/lib/env';
import { fi } from '@/lib/fi';
import { routeForNotification } from '@/lib/notificationRoutes';
// Imported for its side effect: it installs the foreground notification handler.
import '@/lib/notifications';
import { SessionProvider } from '@/lib/session';

/** Opens the right screen when the user taps a push notification. */
function NotificationRouter() {
  const router = useRouter();

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as
        Record<string, unknown> | undefined;
      // The (app) layout sends a signed-out user to the sign-in screen first.
      router.push(routeForNotification(data));
    });
    return () => subscription.remove();
  }, [router]);

  return null;
}

export default function RootLayout() {
  if (!env.isConfigured) {
    return (
      <CenteredMessage>
        <Text style={styles.title}>{fi.appName}</Text>
        <Text style={[styles.body, { textAlign: 'center' }]}>{fi.notConfigured}</Text>
      </CenteredMessage>
    );
  }

  return (
    <SessionProvider>
      <StatusBar style="dark" />
      <NotificationRouter />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
      />
    </SessionProvider>
  );
}
