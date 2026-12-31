import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.nusantara.werewolf',
  appName: 'Werewolf Nusantara',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
