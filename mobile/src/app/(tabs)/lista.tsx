import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { Bottone, BottoneTondo, Card, Icona, Riga, Schermata, Testo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { VoceLista } from '@/data/types';
import { gruppo, prodotto } from '@/lib/catalogo';
import { confrontaLista } from '@/lib/confronto';
import { euro } from '@/lib/formato';
import { useLista } from '@/state/lista';

/** La lista dei prodotti abituali, con l'anteprima del negozio più conveniente. */
export default function ListaScreen() {
  const { voci, conCarta } = useLista();
  const migliore = voci.length > 0 ? confrontaLista(voci, { conCarta })[0] : undefined;

  return (
    <Schermata conTab>
      <View style={{ gap: Spacing.one, paddingTop: Spacing.two }}>
        <Testo variante="titolo">La mia lista</Testo>
        <Testo colore="textSecondary">
          I prodotti che compri di solito. Ogni settimana ti diciamo dove conviene comprarli.
        </Testo>
      </View>

      {migliore && migliore.risparmio > 0 && (
        <Card tono="accentSoft" style={{ gap: Spacing.three, borderWidth: 0 }} onPress={() => router.push('/confronto')}>
          <View style={{ gap: Spacing.half }}>
            <Testo variante="piccoloForte" colore="accent">
              QUESTA SETTIMANA CONVIENE
            </Testo>
            <Testo variante="sottotitolo">
              {migliore.catena.nome} {migliore.negozio.zona}
            </Testo>
            <Testo colore="textSecondary">
              Risparmi {euro(migliore.risparmio)} su {migliore.trovate} prodotti su {voci.length}
            </Testo>
          </View>
          <Bottone
            testo="Vedi il confronto tra negozi"
            onPress={() => router.push('/confronto')}
            icona={{ ios: 'chart.bar.fill', md: 'bar_chart' }}
          />
        </Card>
      )}

      <View style={{ gap: Spacing.two }}>
        {voci.map((v) => (
          <VoceRiga key={v.id} voce={v} />
        ))}
      </View>

      {voci.length === 0 ? (
        <Card style={{ alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.five }}>
          <Icona ios="cart" md="shopping_cart" size={32} colore="textSecondary" />
          <Testo variante="corpoForte">La lista è vuota</Testo>
          <Testo colore="textSecondary" style={{ textAlign: 'center' }}>
            Cerca i prodotti che compri di solito e aggiungili da qui.
          </Testo>
          <Bottone testo="Cerca un prodotto" tipo="secondario" onPress={() => router.navigate('/cerca')} />
        </Card>
      ) : (
        <Bottone
          testo="Aggiungi un prodotto"
          tipo="secondario"
          icona={{ ios: 'plus', md: 'add' }}
          onPress={() => router.navigate('/cerca')}
        />
      )}
    </Schermata>
  );
}

function VoceRiga({ voce }: { voce: VoceLista }) {
  const { rimuovi, cambiaConfezioni } = useLista();
  const p = voce.tipo === 'prodotto' ? prodotto(voce.prodottoId) : undefined;
  const g = voce.tipo === 'gruppo' ? gruppo(voce.gruppoId) : undefined;
  const titolo = p ? `${p.marca} ${p.nome}` : (g?.nome ?? '');
  const dettaglio = p ? p.formato : `Qualsiasi marca · confronto al ${g?.unita === 'pz' ? 'pezzo' : g?.unita}`;

  const apri = () => {
    if (p) router.push({ pathname: '/prodotto/[id]', params: { id: p.id } });
  };

  return (
    <Card>
      <Riga style={{ gap: Spacing.three }}>
        <Pressable style={{ flex: 1, gap: Spacing.half }} onPress={apri} disabled={!p}>
          <Testo variante="corpoForte">{titolo}</Testo>
          <Testo variante="piccolo" colore="textSecondary">
            {dettaglio}
          </Testo>
        </Pressable>
        <Riga>
          <BottoneTondo
            etichetta="Una confezione in meno"
            icona={{ ios: 'minus', md: 'remove' }}
            onPress={() => cambiaConfezioni(voce.id, -1)}
            disabilitato={voce.confezioni <= 1}
          />
          <Testo variante="corpoForte" style={stili.quantita}>
            {voce.confezioni}
          </Testo>
          <BottoneTondo
            etichetta="Una confezione in più"
            icona={{ ios: 'plus', md: 'add' }}
            onPress={() => cambiaConfezioni(voce.id, 1)}
          />
          <BottoneTondo
            etichetta="Togli dalla lista"
            icona={{ ios: 'trash', md: 'delete' }}
            onPress={() => rimuovi(voce.id)}
          />
        </Riga>
      </Riga>
    </Card>
  );
}

const stili = StyleSheet.create({
  quantita: { minWidth: 24, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
