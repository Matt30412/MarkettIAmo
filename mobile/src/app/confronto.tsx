import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { LinkFonte } from '@/components/link-fonte';
import { AvvisoDati, Badge, Bottone, Card, Icona, Riga, Schermata, Testo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { DatiCatalogo } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { gruppo, prodotto } from '@/lib/catalogo';
import { confrontaLista, type RigaConfronto, type RisultatoCatena } from '@/lib/confronto';
import { distanza, euro } from '@/lib/formato';
import { apriInMappe } from '@/lib/mappe';
import { useCatalogo } from '@/state/catalogo';
import { useLista } from '@/state/lista';

/** "Dove conviene questa settimana la mia lista?": classifica dei negozi vicini. */
export default function ConfrontoScreen() {
  const t = useTheme();
  const { voci, conCarta, setConCarta } = useLista();
  const { dati } = useCatalogo();
  const risultati = confrontaLista(dati, voci, { conCarta });
  const [primo, ...altri] = risultati;

  if (voci.length === 0 || !primo) {
    return (
      <Schermata>
        <Testo colore="textSecondary">
          {voci.length === 0
            ? 'Aggiungi qualche prodotto alla lista per vedere il confronto.'
            : 'Nessun negozio trovato nella tua zona per il confronto.'}
        </Testo>
      </Schermata>
    );
  }

  return (
    <Schermata>
      <Riga style={{ justifyContent: 'space-between' }}>
        <Testo variante="piccoloForte" colore="textSecondary">
          {dati.posizione.nome}
        </Testo>
        <Testo variante="piccolo" colore="textSecondary">
          {risultati.length} negozi vicini
        </Testo>
      </Riga>

      <Card style={stili.interruttore}>
        <View style={{ flex: 1, gap: 2 }}>
          <Testo variante="corpoForte">Includi offerte con carta fedeltà</Testo>
          <Testo variante="piccolo" colore="textSecondary">
            Attiva se hai le carte dei supermercati della zona.
          </Testo>
        </View>
        <Switch
          value={conCarta}
          onValueChange={setConCarta}
          trackColor={{ true: t.accent, false: t.surfaceMuted }}
          accessibilityLabel="Includi offerte con carta fedeltà"
        />
      </Card>

      <Card style={[stili.vincitore, { borderColor: t.accent }]}>
        <Badge testo="PIÙ CONVENIENTE" tipo="sticker" />
        <View style={{ gap: 2 }}>
          <Testo variante="titolo">{primo.catena.nome}</Testo>
          <Testo colore="textSecondary">
            {primo.negozio.nome ?? primo.negozio.zona} · {distanza(primo.negozio.distanzaKm)} da te
          </Testo>
        </View>
        <Riga style={{ gap: Spacing.four }}>
          <View>
            <Testo variante="piccolo" colore="textSecondary">
              Risparmio stimato
            </Testo>
            <Testo variante="prezzoGrande" colore="accent">
              {euro(primo.risparmio)}
            </Testo>
          </View>
          <View>
            <Testo variante="piccolo" colore="textSecondary">
              In offerta
            </Testo>
            <Testo variante="prezzoGrande">
              {primo.trovate}/{voci.length}
            </Testo>
          </View>
        </Riga>
        <Testo variante="piccolo" colore="textSecondary">
          Totale prodotti in sconto: {euro(primo.totale)}. Gli eventuali prodotti fuori volantino restano a prezzo di
          scaffale.
        </Testo>
        <Bottone
          testo="Portami lì"
          icona={{ ios: 'location.fill', md: 'near_me' }}
          onPress={() => apriInMappe(primo.negozio, primo.catena.nome)}
        />
        <DettaglioRighe righe={primo.righe} dati={dati} />
      </Card>

      <View style={{ gap: Spacing.two }}>
        <Testo variante="sottotitolo">Gli altri negozi vicini</Testo>
        {altri.map((r, i) => (
          <AltroNegozio key={r.negozio.id} risultato={r} posizione={i + 2} dati={dati} />
        ))}
      </View>

      <AvvisoDati testo={dati.disclaimer.testo} />
    </Schermata>
  );
}

function AltroNegozio({
  risultato: r,
  posizione,
  dati,
}: {
  risultato: RisultatoCatena;
  posizione: number;
  dati: DatiCatalogo;
}) {
  const [aperto, setAperto] = useState(false);
  const { voci } = useLista();

  return (
    <Card style={{ gap: Spacing.three }}>
      <Pressable onPress={() => setAperto(!aperto)} accessibilityRole="button" accessibilityState={{ expanded: aperto }}>
        <Riga style={{ gap: Spacing.three }}>
          <Testo variante="sottotitolo" colore="textSecondary" style={stili.posizione}>
            {posizione}
          </Testo>
          <View style={{ flex: 1, gap: 2 }}>
            <Testo variante="corpoForte">{r.catena.nome}</Testo>
            <Testo variante="piccolo" colore="textSecondary">
              {r.negozio.nome ?? r.negozio.zona} · {distanza(r.negozio.distanzaKm)} · {r.trovate}/{voci.length} in
              offerta
            </Testo>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Testo variante="prezzo" colore={r.risparmio > 0 ? 'accent' : 'textSecondary'}>
              {euro(r.risparmio)}
            </Testo>
            <Testo variante="piccolo" colore="textSecondary">
              risparmiati
            </Testo>
          </View>
          <Icona
            ios={aperto ? 'chevron.up' : 'chevron.down'}
            md={aperto ? 'expand_less' : 'expand_more'}
            size={14}
            colore="textSecondary"
          />
        </Riga>
      </Pressable>
      {aperto && <DettaglioRighe righe={r.righe} dati={dati} />}
    </Card>
  );
}

/** Per ogni voce della lista: l'offerta scelta in questo negozio, o "fuori volantino". */
function DettaglioRighe({ righe, dati }: { righe: RigaConfronto[]; dati: DatiCatalogo }) {
  const t = useTheme();
  return (
    <View style={[stili.dettaglio, { borderTopColor: t.border }]}>
      {righe.map((r) => (
        <Riga key={r.voce.id} style={{ alignItems: 'flex-start', gap: Spacing.three }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Testo variante="piccoloForte" colore={r.offerta ? 'text' : 'textSecondary'}>
              {r.voce.confezioni} × {nomeVoce(dati, r)}
            </Testo>
            <Riga style={{ flexWrap: 'wrap', gap: Spacing.two }}>
              {r.offerta && <LinkFonte offerta={r.offerta} />}
              {r.offerta?.soloConCarta && (
                <Testo variante="piccoloForte" colore="card">
                  Con carta
                </Testo>
              )}
            </Riga>
          </View>
          {r.offerta ? (
            <Testo variante="piccoloForte">{euro(r.costo)}</Testo>
          ) : (
            <Testo variante="piccolo" colore="textSecondary">
              fuori volantino
            </Testo>
          )}
        </Riga>
      ))}
    </View>
  );
}

function nomeVoce(dati: DatiCatalogo, r: RigaConfronto): string {
  if (r.prodotto) return `${r.prodotto.marca ? `${r.prodotto.marca} ` : ''}${r.prodotto.nome}, ${r.prodotto.formato}`;
  if (r.voce.tipo === 'prodotto') {
    const p = prodotto(dati, r.voce.prodottoId);
    return p ? `${p.marca ? `${p.marca} ` : ''}${p.nome}` : 'Prodotto';
  }
  const g = gruppo(dati, r.voce.gruppoId);
  return g ? `${g.nome} (qualsiasi marca)` : 'Categoria';
}

const stili = StyleSheet.create({
  interruttore: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  vincitore: { gap: Spacing.three, borderWidth: 2 },
  posizione: { width: 24, textAlign: 'center' },
  dettaglio: { gap: Spacing.two, borderTopWidth: 1, paddingTop: Spacing.three },
});
