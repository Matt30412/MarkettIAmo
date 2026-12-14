import { TabList, TabListProps, TabSlot, TabTrigger, TabTriggerSlotProps, Tabs } from 'expo-router/ui';
import type { ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import type { AndroidSymbol } from 'expo-symbols';

import { Icona } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useLista } from '@/state/lista';

/** Tab bar flottante a pillola per l'anteprima web. */
export default function AppTabs() {
  const { voci } = useLista();
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        <BarraTab>
          <TabTrigger name="offerte" href="/" asChild>
            <BottoneTab icona="sell">Offerte</BottoneTab>
          </TabTrigger>
          <TabTrigger name="cerca" href="/cerca" asChild>
            <BottoneTab icona="search">Cerca</BottoneTab>
          </TabTrigger>
          <TabTrigger name="lista" href="/lista" asChild>
            <BottoneTab icona="shopping_cart" badge={voci.length}>
              La mia lista
            </BottoneTab>
          </TabTrigger>
        </BarraTab>
      </TabList>
    </Tabs>
  );
}

type BottoneTabProps = Omit<TabTriggerSlotProps, 'ref'> &
  Pick<ComponentProps<typeof Pressable>, 'ref'> & { icona: AndroidSymbol; badge?: number };

function BottoneTab({ children, isFocused, icona, badge, ...props }: BottoneTabProps) {
  const t = useTheme();
  return (
    <Pressable
      {...props}
      style={({ pressed }) => [
        stili.bottone,
        isFocused && { backgroundColor: t.accentSoft },
        pressed && { opacity: 0.72 },
      ]}>
      <View style={stili.iconaWrap}>
        <Icona ios="circle" md={icona} size={20} colore={isFocused ? 'accent' : 'textSecondary'} />
        {!!badge && (
          <View style={[stili.badge, { backgroundColor: t.offer }]}>
            <Text style={[stili.badgeTesto, { fontFamily: Fonts?.sans }]}>{badge}</Text>
          </View>
        )}
      </View>
      <Text style={[stili.etichetta, { color: isFocused ? t.accent : t.textSecondary, fontFamily: Fonts?.sans }]}>
        {children}
      </Text>
    </Pressable>
  );
}

const OMBRA_PILLOLA = Platform.select<ViewStyle>({
  web: { boxShadow: '0 8px 28px rgba(23, 22, 20, 0.14)' },
  default: {},
});

function BarraTab(props: TabListProps) {
  const t = useTheme();
  return (
    <View style={stili.wrapper} pointerEvents="box-none">
      <View {...props} style={[stili.barra, { backgroundColor: t.surface, borderColor: t.border }, OMBRA_PILLOLA]}>
        {props.children}
      </View>
    </View>
  );
}

const stili = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    bottom: 14,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
  },
  barra: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 420,
    borderRadius: Radius.pill,
    borderWidth: 1,
    padding: 6,
    gap: Spacing.one,
  },
  bottone: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: Radius.pill,
  },
  iconaWrap: { position: 'relative' },
  etichetta: { fontSize: 13, fontWeight: '700' },
  badge: {
    position: 'absolute',
    top: -6,
    right: -9,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeTesto: { color: '#fff', fontSize: 10, fontWeight: '800' },
});
