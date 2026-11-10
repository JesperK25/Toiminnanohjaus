import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ExpoConfig } from 'expo/config';

// Kotiohjaus employee app (demo / portfolio project, fictional data only).
//
// Push notifications need a development build (not Expo Go), an EAS project and, on
// Android, Firebase Cloud Messaging:
//   EAS_PROJECT_ID          overrides the EAS project id below (it is not a secret).
//                           Push tokens and cloud builds need the id.
//   GOOGLE_SERVICES_JSON    path to google-services.json. On EAS this is a file env var;
//                           locally put the file next to this config. It is gitignored.
const googleServicesFile =
  process.env.GOOGLE_SERVICES_JSON ??
  (existsSync(join(__dirname, 'google-services.json')) ? './google-services.json' : undefined);

const config: ExpoConfig = {
  name: 'Kotiohjaus',
  slug: 'kotiohjaus',
  version: '0.1.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'kotiohjaus',
  userInterfaceStyle: 'light',
  android: {
    // Placeholder application id. Change it before any real release; it must match the
    // Android app registered in Firebase.
    package: 'com.example.kotiohjaus',
    adaptiveIcon: {
      backgroundColor: '#E6F4FE',
      foregroundImage: './assets/images/android-icon-foreground.png',
      backgroundImage: './assets/images/android-icon-background.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    ...(googleServicesFile ? { googleServicesFile } : {}),
  },
  ios: {
    bundleIdentifier: 'com.example.kotiohjaus',
    supportsTablet: false,
  },
  plugins: [
    'expo-router',
    'expo-sqlite',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#3730a3',
        image: './assets/images/splash-icon.png',
        imageWidth: 76,
      },
    ],
    ['expo-notifications', { color: '#3730a3' }],
  ],
  experiments: {
    reactCompiler: true,
  },
  extra: {
    eas: {
      projectId: process.env.EAS_PROJECT_ID ?? '91414ada-12cb-497c-80b5-d80e2df410bf',
    },
  },
};

export default config;
