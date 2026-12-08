import { DarkTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { TripSetupProvider } from '@/lib/trip-setup';

export default function RootLayout() {
  return (
    <TripSetupProvider>
      <ThemeProvider value={DarkTheme}>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#000000' } }}>
          <Stack.Screen name="index" />
          <Stack.Screen name="setup" />
          <Stack.Screen name="pick-location" />
          <Stack.Screen name="dashboard" />
        </Stack>
      </ThemeProvider>
    </TripSetupProvider>
  );
}
