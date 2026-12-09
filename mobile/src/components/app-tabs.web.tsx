import { TabList, TabListProps, TabSlot, TabTrigger, TabTriggerSlotProps, Tabs } from 'expo-router/ui';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { AndroidSymbol } from 'expo-symbols';

import { Icona } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useLista } from '@/state/lista';

/** Tab bar per il web: in basso, come sul telefono, così l'anteprima nel browser è fedele. */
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
    <Pressable {...props} style={({ pressed }) => [stili.bottone, pressed && { opacity: 0.6 }]}>
      <View style={[stili.icona, isFocused && { backgroundColor: t.accentSoft }]}>
        <Icona ios="circle" md={icona} size={22} colore={isFocused ? 'accent' : 'textSecondary'} />
        {!!badge && (
          <View style={[stili.badge, { backgroundColor: t.offer }]}>
            <Text style={stili.badgeTesto}>{badge}</Text>
          </View>
        )}
      </View>
      <Text style={[stili.etichetta, { color: isFocused ? t.accent : t.textSecondary }]}>{children}</Text>
    </Pressable>
  );
}

function BarraTab(props: TabListProps) {
  const t = useTheme();
  return (
    <View {...props} style={[stili.barra, { backgroundColor: t.surface, borderTopColor: t.border }]}>
      <View style={stili.interno}>{props.children}</View>
    </View>
  );
}

const stili = StyleSheet.create({
  barra: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
  },
  interno: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  bottone: { alignItems: 'center', gap: Spacing.one, minWidth: 88 },
  icona: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    borderRadius: Radius.pill,
  },
  etichetta: { fontSize: 12, fontWeight: 600 },
  badge: {
    position: 'absolute',
    top: -2,
    right: 6,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeTesto: { color: '#fff', fontSize: 11, fontWeight: 700 },
});
