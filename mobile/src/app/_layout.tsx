import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useColorScheme } from 'react-native';

import { Colors } from '@/constants/theme';
import { ListaProvider } from '@/state/lista';

export default function RootLayout() {
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const t = Colors[scheme];
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const tema = {
    ...base,
    colors: { ...base.colors, primary: t.accent, background: t.background, card: t.surface, text: t.text, border: t.border },
  };

  return (
    <ThemeProvider value={tema}>
      <ListaProvider>
        <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="prodotto/[id]" options={{ title: 'Prodotto' }} />
          <Stack.Screen name="confronto" options={{ title: 'Dove conviene' }} />
        </Stack>
      </ListaProvider>
    </ThemeProvider>
  );
}
