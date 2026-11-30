import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.greatcircle.aviation',
  appName: 'Great Circle',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    backgroundColor: '#F7F4EC',
    scrollEnabled: false,
  },
};

export default config;
