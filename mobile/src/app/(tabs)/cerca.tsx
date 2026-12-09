import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Badge, Card, Chip, Icona, Riga, Schermata, Testo } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { GRUPPI } from '@/data/mock';
import type { Prodotto } from '@/data/types';
import { catena, cerca, gruppo, offerteDelProdotto, prezzoPerUnita } from '@/lib/catalogo';
import { euro, prezzoUnitario } from '@/lib/formato';
import { useTheme } from '@/hooks/use-theme';

/** Ricerca di un prodotto, con il prezzo migliore della settimana per ognuno. */
export default function CercaScreen() {
  const t = useTheme();
  const [testo, setTesto] = useState('');
  const risultati = cerca(testo);

  return (
    <Schermata conTab>
      <Testo variante="titolo" style={{ paddingTop: Spacing.two }}>
        Cerca un prodotto
      </Testo>

      <View style={[stili.campo, { backgroundColor: t.surface, borderColor: t.border }]}>
        <Icona ios="magnifyingglass" md="search" size={18} colore="textSecondary" />
        <TextInput
          value={testo}
          onChangeText={setTesto}
          placeholder="Es. passata, Barilla, caffè…"
          placeholderTextColor={t.textSecondary}
          style={[stili.input, { color: t.text }]}
          autoCorrect={false}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
      </View>

      {testo.trim() === '' ? (
        <View style={{ gap: Spacing.two }}>
          <Testo variante="piccoloForte" colore="textSecondary">
            CATEGORIE
          </Testo>
          <View style={stili.categorie}>
            {GRUPPI.map((g) => (
              <Chip key={g.id} testo={g.nome} attivo={false} onPress={() => setTesto(g.nome)} />
            ))}
          </View>
        </View>
      ) : risultati.length === 0 ? (
        <Testo colore="textSecondary">
          Nessun prodotto trovato per “{testo}”. Nella versione vera il catalogo verrà da Open Food Facts e dai
          volantini.
        </Testo>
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
  const offerte = offerteDelProdotto(p.id);
  const migliore = offerte[0];
  const unita = gruppo(p.gruppoId).unita;

  return (
    <Card onPress={() => router.push({ pathname: '/prodotto/[id]', params: { id: p.id } })}>
      <Riga style={{ gap: Spacing.three }}>
        <View style={{ flex: 1, gap: Spacing.half }}>
          <Testo variante="corpoForte">
            {p.marca} {p.nome}
          </Testo>
          <Testo variante="piccolo" colore="textSecondary">
            {p.formato} · {gruppo(p.gruppoId).nome}
          </Testo>
          {migliore ? (
            <Testo variante="piccolo" colore="accent">
              {offerte.length === 1 ? 'In offerta da ' : `In offerta in ${offerte.length} negozi, il migliore è `}
              {catena(migliore.catenaId).nome}
            </Testo>
          ) : (
            <Badge testo="Non in offerta questa settimana" tipo="neutro" />
          )}
        </View>
        {migliore && (
          <View style={{ alignItems: 'flex-end' }}>
            <Testo variante="prezzo">{euro(migliore.prezzo)}</Testo>
            <Testo variante="piccolo" colore="textSecondary">
              {prezzoUnitario(prezzoPerUnita(migliore), unita)}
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
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
  },
  input: { flex: 1, fontSize: 17, paddingVertical: 12 },
  categorie: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
});
