import { Redirect, Stack } from 'expo-router';
import { LoadingScreen, colors } from '@/components/ui';
import { useSession } from '@/lib/session';

export default function AuthLayout() {
  const { status } = useSession();
  if (status === 'loading') return <LoadingScreen />;
  // Already signed in (with or without access): the (app) layout decides what to show.
  if (status !== 'signedOut') return <Redirect href="/" />;

  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}
    />
  );
}
