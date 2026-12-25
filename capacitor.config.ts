// Capacitor configuration for launching Stora on Google Play Store (Android) and Apple App Store (iOS).
// Install @capacitor/core, @capacitor/cli, @capacitor/android, and @capacitor/ios locally when packaging store binaries.
const config = {
  appId: 'app.stora.store',
  appName: 'Stora',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      backgroundColor: '#fbfbfd',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DEFAULT',
      backgroundColor: '#fbfbfd',
    },
  },
};

export default config;
