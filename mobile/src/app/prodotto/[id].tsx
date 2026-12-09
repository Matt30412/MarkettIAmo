import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { RigaOfferta } from '@/components/riga-offerta';
import { AvvisoDati, Badge, Bottone, Card, Icona, Riga, Schermata, Testo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { Offerta } from '@/data/types';
import {
  catena,
  gruppo,
  negozioPiuVicino,
  offerteAttive,
  offerteDelProdotto,
  prezzoPerUnita,
  prodottiDelGruppo,
  prodotto,
} from '@/lib/catalogo';
import { distanza, euro, prezzoUnitario, sconto, validita } from '@/lib/formato';
import { apriInMappe } from '@/lib/mappe';
import { useTheme } from '@/hooks/use-theme';
import { useLista } from '@/state/lista';

/** Scheda prodotto: prezzo per negozio, alternative equivalenti, aggiunta alla lista. */
export default function ProdottoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const p = prodotto(id);
  const { aggiungi, trova } = useLista();

  if (!p) {
    return (
      <Schermata>
        <Testo>Prodotto non trovato.</Testo>
      </Schermata>
    );
  }

  const g = gruppo(p.gruppoId);
  const offerte = offerteDelProdotto(p.id);
  const alternative = offerteAttive()
    .filter((o) => o.prodottoId !== p.id && prodottiDelGruppo(g.id).some((x) => x.id === o.prodottoId))
    .sort((a, b) => prezzoPerUnita(a) - prezzoPerUnita(b))
    .slice(0, 4);

  const inLista = trova({ prodottoId: p.id });
  const gruppoInLista = trova({ gruppoId: g.id });

  return (
    <Schermata>
      <Stack.Screen options={{ title: p.marca }} />

      <View style={{ gap: Spacing.one }}>
        <Testo variante="piccoloForte" colore="textSecondary">
          {g.nome.toUpperCase()}
        </Testo>
        <Testo variante="titolo">
          {p.marca} {p.nome}
        </Testo>
        <Testo colore="textSecondary">{p.formato}</Testo>
      </View>

      <View style={{ gap: Spacing.two }}>
        {inLista ? (
          <Riga>
            <Icona ios="checkmark.circle.fill" md="check_circle" colore="accent" />
            <Testo colore="accent" variante="corpoForte">
              È nella tua lista ({inLista.confezioni} conf.)
            </Testo>
          </Riga>
        ) : (
          <Bottone
            testo="Aggiungi alla mia lista"
            icona={{ ios: 'plus', md: 'add' }}
            onPress={() => aggiungi({ tipo: 'prodotto', prodottoId: p.id })}
          />
        )}
        {!gruppoInLista && (
          <Bottone
            testo={`Va bene qualsiasi marca di ${g.nome.toLowerCase()}`}
            tipo="secondario"
            onPress={() => aggiungi({ tipo: 'gruppo', gruppoId: g.id })}
          />
        )}
      </View>

      <View style={{ gap: Spacing.two }}>
        <Testo variante="sottotitolo">Dove è in offerta</Testo>
        {offerte.length === 0 ? (
          <Card>
            <Testo colore="textSecondary">
              Questa settimana non è in nessun volantino dei negozi vicini. Ti avviseremo quando torna in offerta
              (v0.2).
            </Testo>
          </Card>
        ) : (
          offerte.map((o, i) => <PrezzoNegozio key={o.id} offerta={o} migliore={i === 0} />)
        )}
      </View>

      {alternative.length > 0 && (
        <View style={{ gap: Spacing.two }}>
          <Testo variante="sottotitolo">Alternative più convenienti al {g.unita === 'pz' ? 'pezzo' : g.unita}</Testo>
          {alternative.map((o) => (
            <RigaOfferta key={o.id} offerta={o} />
          ))}
        </View>
      )}

      <AvvisoDati testo="Prezzi letti dai volantini: possono contenere errori. Controlla sempre la data di validità." />
    </Schermata>
  );
}

function PrezzoNegozio({ offerta, migliore }: { offerta: Offerta; migliore: boolean }) {
  const p = prodotto(offerta.prodottoId);
  const negozio = negozioPiuVicino(offerta.catenaId);
  const [segnalato, setSegnalato] = useState(false);
  const t = useTheme();
  const percentuale = sconto(offerta.prezzo, offerta.prezzoPrima);
  if (!p) return null;

  return (
    <Card style={[{ gap: Spacing.three }, migliore && [stili.migliore, { borderColor: t.accent }]]}>
      <Riga style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: Spacing.half }}>
          {migliore && <Badge testo="Prezzo più basso" tipo="risparmio" />}
          <Testo variante="corpoForte">{catena(offerta.catenaId).nome}</Testo>
          <Testo variante="piccolo" colore="textSecondary">
            {negozio.zona} · {distanza(negozio.distanzaKm)} · {validita(offerta.validaDal, offerta.validaAl)}
          </Testo>
          {offerta.soloConCarta && <Badge testo="Solo con carta fedeltà" tipo="carta" />}
        </View>
        <View style={{ alignItems: 'flex-end', gap: Spacing.half }}>
          <Testo variante="prezzoGrande">{euro(offerta.prezzo)}</Testo>
          <Riga style={{ gap: Spacing.one }}>
            {offerta.prezzoPrima !== undefined && (
              <Testo variante="piccolo" colore="textSecondary" style={{ textDecorationLine: 'line-through' }}>
                {euro(offerta.prezzoPrima)}
              </Testo>
            )}
            {percentuale && <Badge testo={percentuale} tipo="sconto" />}
          </Riga>
          <Testo variante="piccolo" colore="textSecondary">
            {prezzoUnitario(prezzoPerUnita(offerta), gruppo(p.gruppoId).unita)}
          </Testo>
        </View>
      </Riga>

      <Riga style={{ justifyContent: 'space-between' }}>
        <Bottone
          testo="Apri in Mappe"
          tipo="secondario"
          icona={{ ios: 'map', md: 'map' }}
          onPress={() => apriInMappe(negozio)}
        />
        {segnalato ? (
          <Testo variante="piccolo" colore="accent">
            Grazie, lo controlliamo
          </Testo>
        ) : (
          <Bottone
            testo="Segnala errore"
            tipo="secondario"
            icona={{ ios: 'flag', md: 'flag' }}
            onPress={() => setSegnalato(true)}
          />
        )}
      </Riga>
      <Testo variante="piccolo" colore="textSecondary">
        Fonte: {offerta.fonte}
      </Testo>
    </Card>
  );
}

const stili = StyleSheet.create({
  migliore: { borderWidth: 2 },
});
