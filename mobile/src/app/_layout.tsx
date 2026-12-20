import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';

import { DisclaimerModal } from '@/components/disclaimer-modal';
import { FonteModal } from '@/components/fonte-modal';
import { CatalogoProvider } from '@/state/catalogo';
import { FonteProvider } from '@/state/fonte';
import { ListaProvider } from '@/state/lista';
import { PosizioneProvider } from '@/state/posizione';
import { RisparmioProvider } from '@/state/risparmio';
import { TemaProvider, useTema } from '@/state/tema';

function LayoutContenuto() {
  const { schema, colori: t } = useTema();
  const base = schema === 'dark' ? DarkTheme : DefaultTheme;
  const tema = {
    ...base,
    colors: {
      ...base.colors,
      primary: t.accent,
      background: t.background,
      card: t.surface,
      text: t.text,
      border: t.border,
    },
  };

  return (
    <ThemeProvider value={tema}>
      <PosizioneProvider>
      <CatalogoProvider>
        <FonteProvider>
          <ListaProvider>
            <RisparmioProvider>
            <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="prodotto/[id]" options={{ title: 'Prodotto' }} />
              <Stack.Screen name="confronto" options={{ title: 'Dove conviene' }} />
              <Stack.Screen name="posizione" options={{ title: 'Posizione e percorso' }} />
            </Stack>
            <DisclaimerModal />
            <FonteModal />
            </RisparmioProvider>
          </ListaProvider>
        </FonteProvider>
      </CatalogoProvider>
      </PosizioneProvider>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <TemaProvider>
      <LayoutContenuto />
    </TemaProvider>
  );
}
