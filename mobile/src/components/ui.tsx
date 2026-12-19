/**
 * Componenti di base dell'interfaccia: testo, card, chip, badge, bottoni, icone.
 */
import { SymbolView } from 'expo-symbols';
import type { AndroidSymbol } from 'expo-symbols';
import type { ReactNode } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type ScrollViewProps,
  type StyleProp,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';

import { BottomTabInset, Fonts, MaxContentWidth, Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useTema } from '@/state/tema';

/* ---------- Testo ---------- */

type Variante = 'titolo' | 'sottotitolo' | 'corpo' | 'corpoForte' | 'piccolo' | 'piccoloForte' | 'prezzo' | 'prezzoGrande';

export function Testo({
  variante = 'corpo',
  colore = 'text',
  style,
  ...rest
}: TextProps & { variante?: Variante; colore?: ThemeColor }) {
  const t = useTheme();
  return <Text style={[{ color: t[colore], fontFamily: Fonts?.sans }, stiliTesto[variante], style]} {...rest} />;
}

const stiliTesto = StyleSheet.create({
  titolo: { fontSize: 28, lineHeight: 33, fontWeight: '800', letterSpacing: -0.6 },
  sottotitolo: { fontSize: 18, lineHeight: 24, fontWeight: '800', letterSpacing: -0.2 },
  corpo: { fontSize: 15, lineHeight: 21, fontWeight: '500' },
  corpoForte: { fontSize: 15, lineHeight: 21, fontWeight: '700' },
  piccolo: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  piccoloForte: { fontSize: 13, lineHeight: 18, fontWeight: '700' },
  prezzo: { fontSize: 20, lineHeight: 24, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -0.4 },
  prezzoGrande: { fontSize: 32, lineHeight: 38, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -0.7 },
});

/* ---------- Icone (SF Symbols su iOS, Material su Android e web) ---------- */

export function Icona({
  ios,
  md,
  size = 20,
  colore = 'text',
}: {
  ios: SFSymbol;
  md: AndroidSymbol;
  size?: number;
  colore?: ThemeColor;
}) {
  const t = useTheme();
  return <SymbolView name={{ ios, android: md, web: md }} size={size} tintColor={t[colore]} />;
}

/* ---------- Schermata a scorrimento ---------- */

/** Contenitore delle schermate: area sicura, sfondo, larghezza massima su tablet e web. */
export function Schermata({
  children,
  conTab = false,
  ...rest
}: ScrollViewProps & { children: ReactNode; conTab?: boolean }) {
  const t = useTheme();
  const contenuto = (
    <ScrollView
      style={{ backgroundColor: t.background }}
      contentContainerStyle={[stili.schermata, conTab && { paddingBottom: BottomTabInset + Spacing.four }]}
      keyboardShouldPersistTaps="handled"
      {...rest}>
      {children}
    </ScrollView>
  );
  if (!conTab) return contenuto;
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: t.background }}>
      {contenuto}
    </SafeAreaView>
  );
}

/* ---------- Card ---------- */

const OMBRA_LEGGERA = Platform.select<ViewStyle>({
  web: { boxShadow: '0 2px 10px rgba(23, 22, 20, 0.045)' },
  ios: {
    shadowColor: '#171614',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  android: { elevation: 1 },
  default: {},
});

export function Card({
  children,
  style,
  onPress,
  tono = 'surface',
  etichetta,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: PressableProps['onPress'];
  tono?: ThemeColor;
  /** Cosa legge il lettore di schermo quando la card è toccabile. */
  etichetta?: string;
}) {
  const t = useTheme();
  const { schema } = useTema();
  const base = [
    stili.card,
    { backgroundColor: t[tono], borderColor: t.border },
    schema === 'light' && tono === 'surface' && OMBRA_LEGGERA,
    style,
  ];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={etichetta}
      style={({ pressed }) => [base, pressed && stili.premuto]}>
      {children}
    </Pressable>
  );
}

/* ---------- Badge (sconto, carta, sticker, diretto...) ---------- */

export type TipoBadge = 'sconto' | 'sticker' | 'carta' | 'neutro' | 'risparmio' | 'diretto';

export function Badge({ testo, tipo }: { testo: string; tipo: TipoBadge }) {
  const t = useTheme();
  const colori: Record<TipoBadge, [string, string]> = {
    sconto: [t.offerSoft, t.offer],
    sticker: [t.sticker, t.onSticker],
    carta: [t.cardSoft, t.card],
    neutro: [t.surfaceMuted, t.textSecondary],
    risparmio: [t.accentSoft, t.accent],
    diretto: [t.accentSoft, t.accent],
  };
  const [sfondo, testoColore] = colori[tipo];
  return (
    <View style={[stili.badge, tipo === 'sticker' && stili.badgeSticker, { backgroundColor: sfondo }]}>
      <Text style={[stili.badgeTesto, { color: testoColore, fontFamily: Fonts?.sans }, tipo === 'sticker' && { fontWeight: '800' }]}>
        {testo}
      </Text>
    </View>
  );
}

/* ---------- Chip selezionabile ---------- */

export function Chip({ testo, attivo, onPress }: { testo: string; attivo: boolean; onPress: () => void }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: attivo }}
      style={({ pressed }) => [
        stili.chip,
        { backgroundColor: attivo ? t.text : t.surface, borderColor: attivo ? t.text : t.border },
        pressed && stili.premuto,
      ]}>
      <Text style={[stili.chipTesto, { color: attivo ? t.background : t.text, fontFamily: Fonts?.sans }]}>{testo}</Text>
    </Pressable>
  );
}

/* ---------- Bottoni ---------- */

export function Bottone({
  testo,
  onPress,
  tipo = 'primario',
  icona,
}: {
  testo: string;
  onPress: () => void;
  tipo?: 'primario' | 'secondario';
  icona?: { ios: SFSymbol; md: AndroidSymbol };
}) {
  const t = useTheme();
  const primario = tipo === 'primario';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        stili.bottone,
        primario
          ? { backgroundColor: t.accent }
          : { backgroundColor: t.surface, borderColor: t.border, borderWidth: 1 },
        pressed && stili.premuto,
      ]}>
      {icona && <Icona {...icona} size={18} colore={primario ? 'onAccent' : 'text'} />}
      <Text style={[stili.bottoneTesto, { color: primario ? t.onAccent : t.text, fontFamily: Fonts?.sans }]}>{testo}</Text>
    </Pressable>
  );
}

/** Bottone tondo piccolo, per i "+" e "−" delle quantità. */
export function BottoneTondo({
  icona,
  onPress,
  etichetta,
  disabilitato,
}: {
  icona: { ios: SFSymbol; md: AndroidSymbol };
  onPress: () => void;
  etichetta: string;
  disabilitato?: boolean;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabilitato}
      accessibilityLabel={etichetta}
      accessibilityRole="button"
      hitSlop={8}
      style={({ pressed }) => [
        stili.tondo,
        { backgroundColor: t.surfaceMuted, opacity: disabilitato ? 0.4 : 1 },
        pressed && stili.premuto,
      ]}>
      <Icona {...icona} size={16} />
    </Pressable>
  );
}

/* ---------- Avviso legale discreto in fondo alla schermata ---------- */

export function AvvisoDati({ testo }: { testo: string }) {
  const t = useTheme();
  return (
    <View style={[stili.avvisoFooter, { borderTopColor: t.border }]}>
      <Icona ios="info.circle" md="info" size={15} colore="textSecondary" />
      <Text style={[stili.avvisoTesto, { color: t.textSecondary, fontFamily: Fonts?.sans }]}>{testo}</Text>
    </View>
  );
}

export function Riga({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[stili.riga, style]}>{children}</View>;
}

const stili = StyleSheet.create({
  schermata: {
    padding: Spacing.three,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  card: {
    borderRadius: Radius.large,
    borderWidth: 1,
    padding: Spacing.three,
  },
  premuto: { opacity: 0.72 },
  badge: {
    paddingHorizontal: Spacing.two,
    paddingVertical: 3,
    borderRadius: Radius.small,
    alignSelf: 'flex-start',
  },
  badgeSticker: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  badgeTesto: { fontSize: 12, lineHeight: 15, fontWeight: '700' },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  chipTesto: { fontSize: 14, lineHeight: 18, fontWeight: '600' },
  bottone: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: 14,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.medium,
  },
  bottoneTesto: { fontSize: 15, lineHeight: 20, fontWeight: '700' },
  tondo: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avvisoFooter: {
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'flex-start',
    borderTopWidth: 1,
    paddingTop: Spacing.three,
    marginTop: Spacing.two,
  },
  avvisoTesto: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  riga: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
