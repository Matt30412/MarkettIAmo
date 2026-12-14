import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Badge, Card, Icona, Riga, Schermata, Testo } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import type { Prodotto } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { catena, cerca, gruppo, offerteDelProdotto, prezzoPerUnita } from '@/lib/catalogo';
import { IconaCategoria, stileCategoria } from '@/lib/categorie-ui';
import { euro, prezzoUnitario } from '@/lib/formato';
import { useCatalogo } from '@/state/catalogo';
import { useTema } from '@/state/tema';

/** Ricerca di un prodotto o categoria con il prezzo migliore della settimana. */
export default function CercaScreen() {
  const t = useTheme();
  const { schema } = useTema();
  const { dati } = useCatalogo();
  const [testo, setTesto] = useState('');
  const risultati = cerca(dati, testo);

  return (
    <Schermata conTab>
      <View style={{ gap: 2, paddingTop: Spacing.one }}>
        <Testo variante="piccoloForte" colore="accent">
          CATALOGO OFFERTE
        </Testo>
        <Testo variante="titolo">Cerca un prodotto</Testo>
      </View>

      <View style={[stili.campo, { backgroundColor: t.surface, borderColor: t.border }]}>
        <Icona ios="magnifyingglass" md="search" size={18} colore="textSecondary" />
        <TextInput
          value={testo}
          onChangeText={setTesto}
          placeholder="Es. passata, Barilla, caffè…"
          placeholderTextColor={t.textSecondary}
          style={[stili.input, { color: t.text, fontFamily: Fonts?.sans }]}
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
      </View>

      {testo.trim() === '' ? (
        <View style={{ gap: Spacing.two }}>
          <Testo variante="piccoloForte" colore="textSecondary">
            SFOGLIA PER REPARTO
          </Testo>
          <View style={stili.categorie}>
            {dati.gruppi.map((g) => {
              const s = stileCategoria(g.id || g.nome);
              const bg = schema === 'dark' ? s.bgDark : s.bgLight;
              const fg = schema === 'dark' ? s.fgDark : s.fgLight;
              return (
                <Pressable
                  key={g.id}
                  onPress={() => setTesto(g.nome)}
                  style={({ pressed }) => [
                    stili.catChip,
                    { backgroundColor: bg },
                    pressed && { opacity: 0.72 },
                  ]}>
                  <Text style={[stili.catChipTesto, { color: fg, fontFamily: Fonts?.sans }]}>{g.nome}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : risultati.length === 0 ? (
        <Card>
          <Testo colore="textSecondary">
            {`Nessun risultato per “${testo}”. Prova con un'altra marca o categoria.`}
          </Testo>
        </Card>
      ) : (
        <View style={{ gap: Spacing.two }}>
          {risultati.map((p) => (
            <RisultatoRicerca key={p.id} prodotto={p} />
          ))}
        </View>
      )}
    </Schermata>
  );
}

function RisultatoRicerca({ prodotto: p }: { prodotto: Prodotto }) {
  const { dati } = useCatalogo();
  const offerte = offerteDelProdotto(dati, p.id);
  const migliore = offerte[0];
  const g = gruppo(dati, p.gruppoId);
  const unita = g?.unita ?? 'pz';

  return (
    <Card onPress={() => router.push({ pathname: '/prodotto/[id]', params: { id: p.id } })}>
      <Riga style={{ gap: Spacing.three }}>
        <IconaCategoria categoria={g?.id ?? p.gruppoId} size={40} />
        <View style={{ flex: 1, gap: 2 }}>
          <Testo variante="corpoForte">
            {p.marca ? `${p.marca} ` : ''}
            {p.nome}
          </Testo>
          <Testo variante="piccolo" colore="textSecondary">
            {p.formato} · {g?.nome ?? 'Catalogo'}
          </Testo>
          {migliore ? (
            <Testo variante="piccoloForte" colore="accent">
              {offerte.length === 1 ? 'Da ' : `Miglior prezzo da `}
              {catena(dati, migliore.catenaId)?.nome ?? migliore.catenaId}
              {offerte.length > 1 ? ` (${offerte.length} offerte)` : ''}
            </Testo>
          ) : (
            <Badge testo="Fuori volantino" tipo="neutro" />
          )}
        </View>
        {migliore && (
          <View style={{ alignItems: 'flex-end' }}>
            <Testo variante="prezzo">{euro(migliore.prezzo)}</Testo>
            <Testo variante="piccolo" colore="textSecondary">
              {prezzoUnitario(prezzoPerUnita(dati, migliore), unita)}
            </Testo>
          </View>
        )}
        <Icona ios="chevron.right" md="chevron_right" size={14} colore="textSecondary" />
      </Riga>
    </Card>
  );
}

const stili = StyleSheet.create({
  campo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderRadius: Radius.large,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 13 },
  categorie: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  catChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radius.pill,
  },
  catChipTesto: { fontSize: 14, fontWeight: '700' },
});
