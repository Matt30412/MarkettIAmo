import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { LinkFonte } from '@/components/link-fonte';
import { AvvisoDati, Badge, Bottone, Card, Icona, Riga, Schermata, Testo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import type { DatiCatalogo, VoceLista } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { gruppo, prodotto } from '@/lib/catalogo';
import { confrontaLista, OPZIONI_PREDEFINITE, type PianoNegozio, type PianoSplit, type RigaConfronto } from '@/lib/confronto';
import { distanza, euro } from '@/lib/formato';
import { apriInMappe } from '@/lib/mappe';
import { useCatalogo } from '@/state/catalogo';
import { useLista } from '@/state/lista';
import { useRisparmio } from '@/state/risparmio';

/** "Quanto spendo e dove?": totale della lista per negozio e, se conviene, la spesa divisa in due. */
export default function ConfrontoScreen() {
  const t = useTheme();
  const { voci, conCarta, setConCarta } = useLista();
  const { dati } = useCatalogo();
  const risultato = useMemo(() => confrontaLista(dati, voci, { conCarta }), [dati, voci, conCarta]);
  const { migliore, split, vociSenzaPrezzo } = risultato;
  const altri = risultato.negozi.slice(1);

  if (voci.length === 0 || !migliore) {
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
          {risultato.negozi.length} negozi vicini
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
        <Badge testo="UN SOLO NEGOZIO: IL PIÙ CONVENIENTE" tipo="sticker" />
        <IntestazionePiano piano={migliore} />
        <Riga style={{ gap: Spacing.four }}>
          <Cifra etichetta="Spendi" valore={euro(migliore.totale)} grande />
          <Cifra etichetta="Risparmi" valore={euro(migliore.risparmio)} colore="accent" grande />
        </Riga>
        <NotaTotale piano={migliore} voci={voci.length} />
        <AzioniPiano piano={migliore} />
        <DettaglioRighe righe={migliore.righe} dati={dati} />
      </Card>

      {split && <CardSplit split={split} dati={dati} />}

      {vociSenzaPrezzo.length > 0 && (
        <Card tono="surfaceMuted" style={{ gap: Spacing.one }}>
          <Testo variante="piccoloForte">Senza prezzo in zona questa settimana</Testo>
          <Testo variante="piccolo" colore="textSecondary">
            {vociSenzaPrezzo.map((v) => nomeVoce(dati, v)).join(', ')}: nessun volantino vicino li ha in offerta, quindi
            non li contiamo nei totali.
          </Testo>
        </Card>
      )}

      {altri.length > 0 && (
        <View style={{ gap: Spacing.two }}>
          <Testo variante="sottotitolo">Gli altri negozi vicini</Testo>
          {altri.map((r, i) => (
            <AltroNegozio key={r.negozio.id} piano={r} posizione={i + 2} migliore={migliore} dati={dati} />
          ))}
        </View>
      )}

      <Testo variante="piccolo" colore="textSecondary">
        I totali includono il viaggio (circa {euro(OPZIONI_PREDEFINITE.costoKm)} per km di strada). I prodotti che un negozio non ha in offerta sono
        contati al prezzo pieno medio della zona e segnati come stimati.
      </Testo>
      <AvvisoDati testo={dati.disclaimer.testo} />
    </Schermata>
  );
}

function CardSplit({ split, dati }: { split: PianoSplit; dati: DatiCatalogo }) {
  const t = useTheme();
  const [a, b] = split.tappe;
  return (
    <Card style={[stili.vincitore, { borderColor: t.sticker }]}>
      <Badge testo={`DIVIDI IN DUE: ALTRI ${euro(split.vantaggio)} IN TASCA`} tipo="risparmio" />
      <Testo variante="sottotitolo">
        {a.catena.nome} + {b.catena.nome}
      </Testo>
      <Riga style={{ gap: Spacing.four }}>
        <Cifra etichetta="Spendi" valore={euro(split.totale)} grande />
        <Cifra etichetta="Risparmi" valore={euro(split.risparmio)} colore="accent" grande />
      </Riga>
      <Testo variante="piccolo" colore="textSecondary">
        Giro di circa {distanza(split.km)} ({euro(split.costoViaggio)} di viaggio). Conviene rispetto al solo negozio più
        conveniente, anche contando la strada in più.
      </Testo>
      {split.tappe.map((tappa, i) => (
        <View key={tappa.negozio.id} style={[stili.tappa, { borderTopColor: t.border }]}>
          <Testo variante="piccoloForte" colore="textSecondary">
            TAPPA {i + 1}
          </Testo>
          <IntestazionePiano piano={tappa} />
          <Testo variante="piccolo" colore="textSecondary">
            {tappa.righe.length} {tappa.righe.length === 1 ? 'prodotto' : 'prodotti'} · {euro(tappa.totale)}
          </Testo>
          <AzioniPiano piano={tappa} />
          <DettaglioRighe righe={tappa.righe} dati={dati} />
        </View>
      ))}
    </Card>
  );
}

function IntestazionePiano({ piano }: { piano: PianoNegozio }) {
  return (
    <View style={{ gap: 2 }}>
      <Testo variante="titolo">{piano.catena.nome}</Testo>
      <Testo colore="textSecondary">
        {piano.negozio.nome ?? piano.negozio.zona} · {distanza(piano.negozio.distanzaKm)} da te
      </Testo>
    </View>
  );
}

function NotaTotale({ piano, voci }: { piano: PianoNegozio; voci: number }) {
  const parti = [`${piano.trovate}/${voci} prodotti in offerta`];
  if (piano.stimate > 0) {
    parti.push(
      `${euro(piano.totaleStimato)} stimati per ${piano.stimate} ${piano.stimate === 1 ? 'prodotto' : 'prodotti'} fuori volantino`,
    );
  }
  parti.push(`viaggio ${euro(piano.costoViaggio)}`);
  return (
    <Testo variante="piccolo" colore="textSecondary">
      {parti.join(' · ')}
    </Testo>
  );
}

/** "Portami lì" e "Ho fatto la spesa qui" (con conferma e annulla). */
function AzioniPiano({ piano }: { piano: PianoNegozio }) {
  const { registra, annulla } = useRisparmio();
  const [registrata, setRegistrata] = useState<{ id: string; risparmio: number } | null>(null);
  const comprabile = piano.trovate > 0;

  return (
    <View style={{ gap: Spacing.two }}>
      <Bottone
        testo="Portami lì"
        icona={{ ios: 'location.fill', md: 'near_me' }}
        onPress={() => apriInMappe(piano.negozio, piano.catena.nome)}
      />
      {registrata ? (
        <Riga style={{ justifyContent: 'space-between' }}>
          <Testo variante="piccoloForte" colore="accent" style={{ flex: 1 }}>
            Spesa registrata: {euro(registrata.risparmio)} risparmiati
          </Testo>
          <Pressable
            onPress={() => {
              annulla(registrata.id);
              setRegistrata(null);
            }}
            accessibilityRole="button"
            hitSlop={8}>
            <Testo variante="piccoloForte" colore="textSecondary">
              Annulla
            </Testo>
          </Pressable>
        </Riga>
      ) : (
        comprabile && (
          <Bottone
            testo="Ho fatto la spesa qui"
            tipo="secondario"
            icona={{ ios: 'checkmark.circle', md: 'check_circle' }}
            onPress={() => {
              const spesa = registra(piano);
              if (spesa) setRegistrata({ id: spesa.id, risparmio: spesa.risparmio });
            }}
          />
        )
      )}
    </View>
  );
}

function Cifra({
  etichetta,
  valore,
  colore = 'text',
  grande = false,
}: {
  etichetta: string;
  valore: string;
  colore?: 'text' | 'accent' | 'textSecondary';
  grande?: boolean;
}) {
  return (
    <View>
      <Testo variante="piccolo" colore="textSecondary">
        {etichetta}
      </Testo>
      <Testo variante={grande ? 'prezzoGrande' : 'prezzo'} colore={colore}>
        {valore}
      </Testo>
    </View>
  );
}

function AltroNegozio({
  piano: r,
  posizione,
  migliore,
  dati,
}: {
  piano: PianoNegozio;
  posizione: number;
  migliore: PianoNegozio;
  dati: DatiCatalogo;
}) {
  const [aperto, setAperto] = useState(false);
  const { voci } = useLista();
  const differenza = r.totaleConViaggio - migliore.totaleConViaggio;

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
            <Testo variante="prezzo">{euro(r.totale)}</Testo>
            <Testo variante="piccolo" colore="textSecondary">
              {differenza > 0 ? `+${euro(differenza)} con il viaggio` : 'come il migliore'}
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
      {aperto && (
        <>
          <NotaTotale piano={r} voci={voci.length} />
          <AzioniPiano piano={r} />
          <DettaglioRighe righe={r.righe} dati={dati} />
        </>
      )}
    </Card>
  );
}

/** Per ogni voce: l'offerta scelta in questo negozio, o il prezzo stimato se fuori volantino. */
function DettaglioRighe({ righe, dati }: { righe: RigaConfronto[]; dati: DatiCatalogo }) {
  const t = useTheme();
  return (
    <View style={[stili.dettaglio, { borderTopColor: t.border }]}>
      {righe.map((r) => (
        <Riga key={r.voce.id} style={{ alignItems: 'flex-start', gap: Spacing.three }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Testo variante="piccoloForte" colore={r.offerta ? 'text' : 'textSecondary'}>
              {r.voce.confezioni} × {r.prodotto ? nomeProdotto(r) : nomeVoce(dati, r.voce)}
            </Testo>
            <Riga style={{ flexWrap: 'wrap', gap: Spacing.two }}>
              {r.offerta && <LinkFonte offerta={r.offerta} />}
              {r.offerta?.soloConCarta && (
                <Testo variante="piccoloForte" colore="card">
                  Con carta
                </Testo>
              )}
              {r.stato === 'stimata' && (
                <Testo variante="piccolo" colore="textSecondary">
                  fuori volantino, prezzo stimato
                </Testo>
              )}
            </Riga>
          </View>
          <Testo variante="piccoloForte" colore={r.stato === 'stimata' ? 'textSecondary' : 'text'}>
            {r.stato === 'stimata' ? '≈ ' : ''}
            {euro(r.costo)}
          </Testo>
        </Riga>
      ))}
    </View>
  );
}

function nomeProdotto(r: RigaConfronto): string {
  const p = r.prodotto!;
  return `${p.marca ? `${p.marca} ` : ''}${p.nome}, ${p.formato}`;
}

function nomeVoce(dati: DatiCatalogo, voce: VoceLista): string {
  if (voce.tipo === 'prodotto') {
    const p = prodotto(dati, voce.prodottoId);
    return p ? `${p.marca ? `${p.marca} ` : ''}${p.nome}` : 'Prodotto';
  }
  const g = gruppo(dati, voce.gruppoId);
  return g ? `${g.nome} (qualsiasi marca)` : 'Categoria';
}

const stili = StyleSheet.create({
  interruttore: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  vincitore: { gap: Spacing.three, borderWidth: 2 },
  tappa: { gap: Spacing.two, borderTopWidth: 1, paddingTop: Spacing.three },
  posizione: { width: 24, textAlign: 'center' },
  dettaglio: { gap: Spacing.two, borderTopWidth: 1, paddingTop: Spacing.three },
});
