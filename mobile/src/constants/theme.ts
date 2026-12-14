import '@/global.css';

import { Platform } from 'react-native';

/**
 * Palette calda e ad alto contrasto per SuperMarkettiamo:
 * - light (predefinita): carta panna calda, inchiostro scuro, verde basilico, cartellino giallo e rosso offerta
 * - dark: grafite calda (mai nero terminale piatto)
 */
export const Colors = {
  light: {
    text: '#171614',
    textSecondary: '#6B665D',
    background: '#F8F6F1',
    surface: '#FFFFFF',
    surfaceMuted: '#EFECE4',
    border: '#E6E1D6',
    accent: '#117A4B',
    accentSoft: '#E3F4EB',
    onAccent: '#FFFFFF',
    offer: '#D93829',
    offerSoft: '#FDECE9',
    sticker: '#FFE14D',
    onSticker: '#171614',
    card: '#925B00',
    cardSoft: '#FFF3D6',
  },
  dark: {
    text: '#F6F3EC',
    textSecondary: '#A8A296',
    background: '#141311',
    surface: '#1E1C19',
    surfaceMuted: '#282521',
    border: '#34302A',
    accent: '#34C77B',
    accentSoft: '#163524',
    onAccent: '#071F11',
    offer: '#FF6B57',
    offerSoft: '#3B1E1A',
    sticker: '#F5D43E',
    onSticker: '#171614',
    card: '#F2B84B',
    cardSoft: '#392B12',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;
export type Palette = { [K in ThemeColor]: string };

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', rounded: 'ui-rounded', mono: 'ui-monospace' },
  default: { sans: 'sans-serif', rounded: 'sans-serif', mono: 'monospace' },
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
  large: 18,
  xl: 22,
  pill: 999,
} as const;

/** Spazio da lasciare in fondo alle liste per non finire sotto la tab bar flottante. */
export const BottomTabInset = Platform.select({ ios: 56, android: 84, web: 108 }) ?? 0;
export const MaxContentWidth = 720;
