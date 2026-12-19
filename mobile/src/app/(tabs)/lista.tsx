import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Bottone, BottoneTondo, Card, Icona, Riga, Schermata, Testo } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import type { VoceLista } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { gruppo, prodotto } from '@/lib/catalogo';
import { IconaCategoria } from '@/lib/categorie-ui';
import { confrontaLista } from '@/lib/confronto';
import { distanza, euro } from '@/lib/formato';
import { useCatalogo } from '@/state/catalogo';
import { useLista } from '@/state/lista';
import { usePosizione } from '@/state/posizione';

/** La lista dei prodotti abituali, con il negozio più conveniente della settimana. */
export default function ListaScreen() {
  const t = useTheme();
  const { voci, conCarta, caricaEsempio } = useLista();
  const { dati, modalita } = useCatalogo();
  const { fermateMax, costoKm } = usePosizione();
  const confronto = voci.length > 0 ? confrontaLista(dati, voci, { conCarta, fermateMax, costoKm }) : undefined;
  const migliore = confronto?.migliore;

  return (
    <Schermata conTab>
      <View style={{ gap: 2, paddingTop: Spacing.one }}>
        <Testo variante="piccoloForte" colore="accent">
          SPESA ABITUALE
        </Testo>
        <Testo variante="titolo">La mia lista</Testo>
        <Testo colore="textSecondary">
          I tuoi prodotti fissi: ogni settimana calcoliamo dove spendi meno.
        </Testo>
      </View>

      {migliore && migliore.trovate > 0 && (
        <Pressable
          onPress={() => router.push('/confronto')}
          accessibilityRole="button"
          style={({ pressed }) => [
            stili.hero,
            { backgroundColor: t.accent },
            pressed && { opacity: 0.9 },
          ]}>
          <View style={{ gap: 4 }}>
            <Text style={[stili.heroKicker, { color: t.onAccent, fontFamily: Fonts?.sans }]}>
              DOVE CONVIENE QUESTA SETTIMANA
            </Text>
            <Text style={[stili.heroTitolo, { color: t.onAccent, fontFamily: Fonts?.sans }]}>
              {migliore.catena.nome} {migliore.negozio.zona}
            </Text>
            <Text style={[stili.heroSotto, { color: t.onAccent, fontFamily: Fonts?.sans }]}>
              {`Spendi ${euro(migliore.totale)} · ${migliore.trovate}/${voci.length} in offerta · ${distanza(migliore.negozio.distanzaKm)}`}
              {confronto?.split
                ? `\nDividendo tra ${confronto.split.tappe[0].catena.nome} e ${confronto.split.tappe[1].catena.nome} risparmi altri ${euro(confronto.split.vantaggio)}`
                : ''}
            </Text>
          </View>
          <View style={[stili.heroCta, { backgroundColor: t.sticker }]}>
            <Text style={[stili.heroCtaTesto, { color: t.onSticker, fontFamily: Fonts?.sans }]}>
              Confronta tutti i negozi →
            </Text>
          </View>
        </Pressable>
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
            Aggiungi quello che compri di solito per trovare subito il supermercato più conveniente.
          </Testo>
          <Bottone testo="Cerca un prodotto" tipo="secondario" onPress={() => router.navigate('/cerca')} />
          {modalita === 'demo' && (
            <Pressable onPress={caricaEsempio} accessibilityRole="button" hitSlop={8}>
              <Testo variante="piccoloForte" colore="accent">
                Oppure prova con una spesa di esempio
              </Testo>
            </Pressable>
          )}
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
  const { dati } = useCatalogo();
  const p = voce.tipo === 'prodotto' ? prodotto(dati, voce.prodottoId) : undefined;
  const g = voce.tipo === 'gruppo' ? gruppo(dati, voce.gruppoId) : gruppo(dati, p?.gruppoId ?? '');
  const titolo = p
    ? `${p.marca ? `${p.marca} ` : ''}${p.nome}`
    : (g?.nome ?? (voce.tipo === 'prodotto' ? `Prodotto (${voce.prodottoId})` : `Categoria (${voce.gruppoId})`));
  const dettaglio = p
    ? p.formato
    : g
      ? `Qualsiasi marca · al ${g.unita === 'pz' ? 'pezzo' : g.unita}`
      : 'Non in offerta questa settimana';

  const apri = () => {
    if (p) router.push({ pathname: '/prodotto/[id]', params: { id: p.id } });
  };

  return (
    <Card>
      <Riga style={{ gap: Spacing.three }}>
        <IconaCategoria categoria={g?.id ?? p?.gruppoId} size={38} />
        <Pressable style={{ flex: 1, gap: 2 }} onPress={apri} disabled={!p}>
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
  hero: {
    borderRadius: Radius.xl,
    padding: 18,
    gap: Spacing.three,
  },
  heroKicker: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7, opacity: 0.85 },
  heroTitolo: { fontSize: 22, lineHeight: 27, fontWeight: '800', letterSpacing: -0.4 },
  heroSotto: { fontSize: 14, lineHeight: 19, fontWeight: '500', opacity: 0.92 },
  heroCta: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: Radius.pill,
  },
  heroCtaTesto: { fontSize: 14, fontWeight: '800' },
  quantita: { minWidth: 24, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
