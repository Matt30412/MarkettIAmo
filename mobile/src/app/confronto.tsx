import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { AvvisoDati, Badge, Bottone, Card, Icona, Riga, Schermata, Testo } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { gruppo, prodotto } from '@/lib/catalogo';
import { confrontaLista, type RigaConfronto, type RisultatoCatena } from '@/lib/confronto';
import { distanza, euro } from '@/lib/formato';
import { apriInMappe } from '@/lib/mappe';
import { useLista } from '@/state/lista';

/** "Dove conviene questa settimana la mia lista?": classifica dei negozi vicini. */
export default function ConfrontoScreen() {
  const t = useTheme();
  const { voci, conCarta, setConCarta } = useLista();
  const risultati = confrontaLista(voci, { conCarta });
  const [primo, ...altri] = risultati;

  if (voci.length === 0 || !primo) {
    return (
      <Schermata>
        <Testo colore="textSecondary">Aggiungi qualche prodotto alla lista per vedere il confronto.</Testo>
      </Schermata>
    );
  }

  return (
    <Schermata>
      <Card style={stili.interruttore}>
        <View style={{ flex: 1, gap: Spacing.half }}>
          <Testo variante="corpoForte">Ho le carte fedeltà</Testo>
          <Testo variante="piccolo" colore="textSecondary">
            Conta anche le offerte valide solo con la carta. Anteprima della v0.3.
          </Testo>
        </View>
        <Switch
          value={conCarta}
          onValueChange={setConCarta}
          trackColor={{ true: t.accent, false: t.surfaceMuted }}
          accessibilityLabel="Conta le offerte solo con carta fedeltà"
        />
      </Card>

      <Card tono="accentSoft" style={[stili.vincitore, { borderColor: t.accent }]}>
        <Testo variante="piccoloForte" colore="accent">
          IL PIÙ CONVENIENTE PER LA TUA LISTA
        </Testo>
        <View style={{ gap: Spacing.half }}>
          <Testo variante="titolo">{primo.catena.nome}</Testo>
          <Testo colore="textSecondary">
            {primo.negozio.zona} · {distanza(primo.negozio.distanzaKm)} da te
          </Testo>
        </View>
        <Riga style={{ gap: Spacing.four }}>
          <View>
            <Testo variante="piccolo" colore="textSecondary">
              Risparmi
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
          Spendi {euro(primo.totale)} per i prodotti in offerta. Gli altri {voci.length - primo.trovate} li paghi a
          prezzo pieno, che oggi non conosciamo.
        </Testo>
        <Bottone testo="Portami lì" icona={{ ios: 'location.fill', md: 'near_me' }} onPress={() => apriInMappe(primo.negozio)} />
        <DettaglioRighe righe={primo.righe} />
      </Card>

      <View style={{ gap: Spacing.two }}>
        <Testo variante="sottotitolo">Gli altri negozi vicini</Testo>
        {altri.map((r, i) => (
          <AltroNegozio key={r.catena.id} risultato={r} posizione={i + 2} />
        ))}
      </View>

      <AvvisoDati testo="Confrontiamo solo i prezzi in offerta dei volantini: i negozi sono ordinati per euro risparmiati rispetto al prezzo barrato. Dividere la lista tra 2-3 negozi arriverà nella v0.2." />
    </Schermata>
  );
}

function AltroNegozio({ risultato: r, posizione }: { risultato: RisultatoCatena; posizione: number }) {
  const [aperto, setAperto] = useState(false);
  const { voci } = useLista();

  return (
    <Card style={{ gap: Spacing.three }}>
      <Pressable onPress={() => setAperto(!aperto)} accessibilityRole="button" accessibilityState={{ expanded: aperto }}>
        <Riga style={{ gap: Spacing.three }}>
          <Testo variante="sottotitolo" colore="textSecondary" style={stili.posizione}>
            {posizione}
          </Testo>
          <View style={{ flex: 1, gap: Spacing.half }}>
            <Testo variante="corpoForte">{r.catena.nome}</Testo>
            <Testo variante="piccolo" colore="textSecondary">
              {r.negozio.zona} · {distanza(r.negozio.distanzaKm)} · {r.trovate}/{voci.length} in offerta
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
      {aperto && <DettaglioRighe righe={r.righe} />}
    </Card>
  );
}

/** Per ogni voce della lista: l'offerta scelta in questo negozio, o "non in offerta". */
function DettaglioRighe({ righe }: { righe: RigaConfronto[] }) {
  const t = useTheme();
  return (
    <View style={[stili.dettaglio, { borderTopColor: t.border }]}>
      {righe.map((r) => (
        <Riga key={r.voce.id} style={{ alignItems: 'flex-start', gap: Spacing.three }}>
          <View style={{ flex: 1 }}>
            <Testo variante="piccoloForte" colore={r.offerta ? 'text' : 'textSecondary'}>
              {r.voce.confezioni} × {nomeVoce(r)}
            </Testo>
            {r.offerta?.soloConCarta && <Badge testo="Con carta" tipo="carta" />}
          </View>
          {r.offerta ? (
            <Testo variante="piccoloForte">{euro(r.costo)}</Testo>
          ) : (
            <Testo variante="piccolo" colore="textSecondary">
              non in offerta
            </Testo>
          )}
        </Riga>
      ))}
    </View>
  );
}

function nomeVoce(r: RigaConfronto): string {
  if (r.prodotto) return `${r.prodotto.marca} ${r.prodotto.nome}, ${r.prodotto.formato}`;
  if (r.voce.tipo === 'prodotto') {
    const p = prodotto(r.voce.prodottoId);
    return p ? `${p.marca} ${p.nome}` : 'Prodotto';
  }
  return `${gruppo(r.voce.gruppoId).nome} (qualsiasi marca)`;
}

const stili = StyleSheet.create({
  interruttore: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  vincitore: { gap: Spacing.three, borderWidth: 2 },
  posizione: { width: 24, textAlign: 'center' },
  dettaglio: { gap: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.three },
});
