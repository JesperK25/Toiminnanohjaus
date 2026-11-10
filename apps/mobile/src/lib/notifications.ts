// Expo push notifications (Android first).
// Needs a development build, a physical device (or an emulator with Google Play services),
// an EAS project id and FCM credentials. Without them the app still works; it just gets no push.
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase';

// Show a notification even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let registeredToken: string | null = null;

function easProjectId(): string | undefined {
  const fromExtra = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)
    ?.eas?.projectId;
  return fromExtra ?? Constants.easConfig?.projectId;
}

/**
 * Asks for permission, gets the Expo push token and stores it with register_push_token.
 * Returns false (without throwing) whenever push cannot be set up on this device.
 */
export async function registerForPush(): Promise<boolean> {
  try {
    if (!Device.isDevice) return false;
    const projectId = easProjectId();
    if (!projectId) return false;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Ilmoitukset',
        importance: AndroidImportance.HIGH,
      });
    }

    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== 'granted') return false;

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.rpc('register_push_token', {
      p_token: token,
      p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    if (error) return false;
    registeredToken = token;
    return true;
  } catch {
    return false;
  }
}

/** Removes this device's token on sign-out, so the next user does not get this user's pushes. */
export async function unregisterPush(): Promise<void> {
  if (!registeredToken) return;
  try {
    await supabase.rpc('unregister_push_token', { p_token: registeredToken });
  } catch {
    // Best effort; a stale token is also removed when Expo reports DeviceNotRegistered.
  }
  registeredToken = null;
}
