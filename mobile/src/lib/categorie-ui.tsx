import { SymbolView, type AndroidSymbol } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';
import type { SFSymbol } from 'sf-symbols-typescript';

import { useTema } from '@/state/tema';

export type StileCategoria = {
  ios: SFSymbol;
  md: AndroidSymbol;
  bgLight: string;
  bgDark: string;
  fgLight: string;
  fgDark: string;
  etichettaBreve: string;
};

const CATEGORIE: { match: RegExp; stile: StileCategoria }[] = [
  {
    match: /(pasta|spaghett|penn|riso|cereali)/i,
    stile: {
      ios: 'fork.knife',
      md: 'restaurant',
      bgLight: '#FFF0D4',
      bgDark: '#3A2C12',
      fgLight: '#A86200',
      fgDark: '#F6C056',
      etichettaBreve: 'Pasta',
    },
  },
  {
    match: /(passata|pomodor|sugo|conserve)/i,
    stile: {
      ios: 'flame.fill',
      md: 'local_pizza',
      bgLight: '#FFE5E1',
      bgDark: '#3C1D1A',
      fgLight: '#C53022',
      fgDark: '#FF7D6B',
      etichettaBreve: 'Sughi',
    },
  },
  {
    match: /(latte|yogurt|panna)/i,
    stile: {
      ios: 'drop.fill',
      md: 'local_drink',
      bgLight: '#E3F1FD',
      bgDark: '#172C3F',
      fgLight: '#1765A8',
      fgDark: '#74B9FF',
      etichettaBreve: 'Latte',
    },
  },
  {
    match: /(olio|aceto|condiment)/i,
    stile: {
      ios: 'leaf.fill',
      md: 'eco',
      bgLight: '#EAF5D8',
      bgDark: '#233314',
      fgLight: '#4F7715',
      fgDark: '#A8D860',
      etichettaBreve: 'Olio',
    },
  },
  {
    match: /(caffe|caffè|espresso|the|tè)/i,
    stile: {
      ios: 'cup.and.saucer.fill',
      md: 'local_cafe',
      bgLight: '#F3E8DF',
      bgDark: '#33251B',
      fgLight: '#734525',
      fgDark: '#DFAA82',
      etichettaBreve: 'Caffè',
    },
  },
  {
    match: /(tonno|pesce|salmone)/i,
    stile: {
      ios: 'fish.fill',
      md: 'set_meal',
      bgLight: '#E0F4F6',
      bgDark: '#133236',
      fgLight: '#0E6F7A',
      fgDark: '#64D2DE',
      etichettaBreve: 'Pesce',
    },
  },
  {
    match: /(mozzarella|formagg|latticini|burro)/i,
    stile: {
      ios: 'circle.grid.2x2.fill',
      md: 'bakery_dining',
      bgLight: '#FFF6D8',
      bgDark: '#383015',
      fgLight: '#9E7300',
      fgDark: '#F7D259',
      etichettaBreve: 'Fresco',
    },
  },
  {
    match: /(uova|uovo)/i,
    stile: {
      ios: 'oval.fill',
      md: 'egg',
      bgLight: '#FBEBD8',
      bgDark: '#382817',
      fgLight: '#A85B12',
      fgDark: '#F2AE6B',
      etichettaBreve: 'Uova',
    },
  },
  {
    match: /(biscott|frollini|dolci|merend|colazione)/i,
    stile: {
      ios: 'birthday.cake.fill',
      md: 'cookie',
      bgLight: '#FCE7F1',
      bgDark: '#381B2B',
      fgLight: '#A82E69',
      fgDark: '#F48BBC',
      etichettaBreve: 'Dolci',
    },
  },
  {
    match: /(acqua|bibit|succo|bevande)/i,
    stile: {
      ios: 'drop.circle.fill',
      md: 'water_drop',
      bgLight: '#DEF5FB',
      bgDark: '#12313B',
      fgLight: '#0B6E8C',
      fgDark: '#5FD1F0',
      etichettaBreve: 'Acqua',
    },
  },
];

const FALLBACK: StileCategoria = {
  ios: 'basket.fill',
  md: 'shopping_bag',
  bgLight: '#E3F4EB',
  bgDark: '#163524',
  fgLight: '#117A4B',
  fgDark: '#34C77B',
  etichettaBreve: 'Spesa',
};

export function stileCategoria(gruppoIdOtesto?: string): StileCategoria {
  if (!gruppoIdOtesto) return FALLBACK;
  return CATEGORIE.find((c) => c.match.test(gruppoIdOtesto))?.stile ?? FALLBACK;
}

/**
 * Bollino visivo pulito basato su icona vettoriale + tinta editoriale della categoria.
 */
export function IconaCategoria({
  categoria,
  size = 42,
}: {
  categoria?: string;
  size?: number;
}) {
  const { schema } = useTema();
  const s = stileCategoria(categoria);
  const dark = schema === 'dark';
  const radius = Math.round(size * 0.28);

  return (
    <View
      style={[
        stili.box,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: dark ? s.bgDark : s.bgLight,
        },
      ]}>
      <SymbolView
        name={{ ios: s.ios, android: s.md, web: s.md }}
        size={Math.round(size * 0.5)}
        tintColor={dark ? s.fgDark : s.fgLight}
      />
    </View>
  );
}

const stili = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
