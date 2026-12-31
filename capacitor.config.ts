import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.daji.novelforge',
  appName: 'NovelForge',
  webDir: 'dist',
  plugins: { CapacitorHttp: { enabled: true } },
  android: { allowMixedContent: true },
};

export default config;
