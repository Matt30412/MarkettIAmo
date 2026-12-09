import '@/global.css';

import { Platform } from 'react-native';

/**
 * Colori dell'app, in chiaro e in scuro.
 * - accent: il verde del risparmio (azioni principali, "risparmi X €")
 * - offer: il rosso degli sconti (percentuale, prezzo barrato)
 * - card: l'ambra delle offerte "solo con carta"
 */
export const Colors = {
  light: {
    text: '#14181F',
    textSecondary: '#5B6270',
    background: '#F5F6F8',
    surface: '#FFFFFF',
    surfaceMuted: '#EDEFF2',
    border: '#E1E4E9',
    accent: '#16804A',
    accentSoft: '#E3F4EA',
    onAccent: '#FFFFFF',
    offer: '#C8341F',
    offerSoft: '#FCE9E5',
    card: '#8A5A00',
    cardSoft: '#FFF1D6',
  },
  dark: {
    text: '#F2F4F7',
    textSecondary: '#A3AAB6',
    background: '#0E1013',
    surface: '#181B20',
    surfaceMuted: '#22262D',
    border: '#2C3038',
    accent: '#3CC57A',
    accentSoft: '#173524',
    onAccent: '#06210F',
    offer: '#FF7A63',
    offerSoft: '#3A1D18',
    card: '#F2B544',
    cardSoft: '#3A2C10',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;
export type Palette = { [K in ThemeColor]: string };

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', rounded: 'ui-rounded', mono: 'ui-monospace' },
  default: { sans: 'normal', rounded: 'normal', mono: 'monospace' },
  web: { sans: 'var(--font-display)', rounded: 'var(--font-rounded)', mono: 'var(--font-mono)' },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  small: 8,
  medium: 14,
  large: 20,
  pill: 999,
} as const;

/** Spazio da lasciare in fondo alle liste per non finire sotto la tab bar. */
export const BottomTabInset = Platform.select({ ios: 50, android: 80, web: 96 }) ?? 0;
export const MaxContentWidth = 720;
