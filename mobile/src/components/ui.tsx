/**
 * Componenti di base dell'interfaccia: testo, card, chip, badge, bottoni, icone.
 */
import { SymbolView } from 'expo-symbols';
import type { AndroidSymbol } from 'expo-symbols';
import type { ReactNode } from 'react';
import {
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

import { BottomTabInset, MaxContentWidth, Radius, Spacing, type ThemeColor } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/* ---------- Testo ---------- */

type Variante = 'titolo' | 'sottotitolo' | 'corpo' | 'corpoForte' | 'piccolo' | 'piccoloForte' | 'prezzo' | 'prezzoGrande';

export function Testo({
  variante = 'corpo',
  colore = 'text',
  style,
  ...rest
}: TextProps & { variante?: Variante; colore?: ThemeColor }) {
  const t = useTheme();
  return <Text style={[{ color: t[colore] }, stiliTesto[variante], style]} {...rest} />;
}

const stiliTesto = StyleSheet.create({
  titolo: { fontSize: 30, lineHeight: 36, fontWeight: 800, letterSpacing: -0.5 },
  sottotitolo: { fontSize: 19, lineHeight: 25, fontWeight: 700 },
  corpo: { fontSize: 16, lineHeight: 22, fontWeight: 400 },
  corpoForte: { fontSize: 16, lineHeight: 22, fontWeight: 600 },
  piccolo: { fontSize: 13, lineHeight: 18, fontWeight: 400 },
  piccoloForte: { fontSize: 13, lineHeight: 18, fontWeight: 600 },
  prezzo: { fontSize: 18, lineHeight: 22, fontWeight: 800, fontVariant: ['tabular-nums'] },
  prezzoGrande: { fontSize: 34, lineHeight: 40, fontWeight: 800, fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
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

export function Card({
  children,
  style,
  onPress,
  tono = 'surface',
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: PressableProps['onPress'];
  tono?: ThemeColor;
}) {
  const t = useTheme();
  const base = [stili.card, { backgroundColor: t[tono], borderColor: t.border }, style];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [base, pressed && stili.premuto]}>
      {children}
    </Pressable>
  );
}

/* ---------- Badge (sconto, carta, sponsor...) ---------- */

export function Badge({ testo, tipo }: { testo: string; tipo: 'sconto' | 'carta' | 'neutro' | 'risparmio' }) {
  const t = useTheme();
  const colori = {
    sconto: [t.offerSoft, t.offer],
    carta: [t.cardSoft, t.card],
    neutro: [t.surfaceMuted, t.textSecondary],
    risparmio: [t.accentSoft, t.accent],
  }[tipo];
  return (
    <View style={[stili.badge, { backgroundColor: colori[0] }]}>
      <Text style={[stili.badgeTesto, { color: colori[1] }]}>{testo}</Text>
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
      <Text style={[stili.chipTesto, { color: attivo ? t.background : t.text }]}>{testo}</Text>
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
          : { backgroundColor: t.surface, borderColor: t.border, borderWidth: StyleSheet.hairlineWidth },
        pressed && stili.premuto,
      ]}>
      {icona && <Icona {...icona} size={18} colore={primario ? 'onAccent' : 'text'} />}
      <Text style={[stili.bottoneTesto, { color: primario ? t.onAccent : t.text }]}>{testo}</Text>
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

/* ---------- Avviso "solo prezzi in offerta" ---------- */

export function AvvisoDati({ testo }: { testo: string }) {
  return (
    <Card tono="surfaceMuted" style={stili.avviso}>
      <Icona ios="info.circle" md="info" size={18} colore="textSecondary" />
      <Testo variante="piccolo" colore="textSecondary" style={{ flex: 1 }}>
        {testo}
      </Testo>
    </Card>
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
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.three,
  },
  premuto: { opacity: 0.6 },
  badge: {
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Radius.small,
    alignSelf: 'flex-start',
  },
  badgeTesto: { fontSize: 12, lineHeight: 16, fontWeight: 700 },
  chip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipTesto: { fontSize: 14, lineHeight: 18, fontWeight: 600 },
  bottone: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    paddingVertical: 14,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.medium,
  },
  bottoneTesto: { fontSize: 16, lineHeight: 20, fontWeight: 700 },
  tondo: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avviso: {
    flexDirection: 'row',
    gap: Spacing.two,
    alignItems: 'flex-start',
    borderWidth: 0,
  },
  riga: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
});
