import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Bottone, Card, Chip, Icona, Riga, Testo } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import type { MotivoSegnalazione, Offerta } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { prodotto } from '@/lib/catalogo';
import { euro } from '@/lib/formato';
import { type EsitoSegnalazione, useCatalogo } from '@/state/catalogo';

const MOTIVI: { id: MotivoSegnalazione; etichetta: string }[] = [
  { id: 'prezzo', etichetta: 'Prezzo errato' },
  { id: 'prodotto', etichetta: 'Prodotto diverso' },
  { id: 'date', etichetta: 'Date errate' },
  { id: 'carta_fedelta', etichetta: 'Carta fedeltà' },
  { id: 'non_trovato', etichetta: 'Non trovato' },
  { id: 'link_fonte', etichetta: 'Link fonte rotto' },
  { id: 'altro', etichetta: 'Altro' },
];

type Props = {
  offerta: Offerta | null;
  visibile: boolean;
  onChiudi: () => void;
  onInviata?: (esito: EsitoSegnalazione) => void;
};

export function SegnalaModal({ offerta, visibile, onChiudi, onInviata }: Props) {
  if (!visibile || !offerta) return null;

  return (
    <Modal visible={visibile} transparent animationType="fade" onRequestClose={onChiudi}>
      <SegnalaContenuto
        key={offerta.id}
        offerta={offerta}
        onChiudi={onChiudi}
        onInviata={onInviata}
      />
    </Modal>
  );
}

function SegnalaContenuto({
  offerta,
  onChiudi,
  onInviata,
}: {
  offerta: Offerta;
  onChiudi: () => void;
  onInviata?: (esito: EsitoSegnalazione) => void;
}) {
  const t = useTheme();
  const { dati, segnalaErrore } = useCatalogo();
  const [motivo, setMotivo] = useState<MotivoSegnalazione>('prezzo');
  const [prezzoVistoTesto, setPrezzoVistoTesto] = useState('');
  const [nota, setNota] = useState('');
  const [invio, setInvio] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  const p = prodotto(dati, offerta.prodottoId);

  const handleInvia = async () => {
    if (invio) return;
    setErrore(null);

    let prezzoVisto: number | null = null;
    const pulito = prezzoVistoTesto.trim().replace(',', '.');
    if (pulito !== '') {
      const numero = Number(pulito);
      if (!Number.isFinite(numero) || numero <= 0) {
        setErrore('Inserisci un prezzo valido maggiore di zero (es. 1,29).');
        return;
      }
      prezzoVisto = Math.round(numero * 100) / 100;
    }

    setInvio(true);
    try {
      const esito = await segnalaErrore({
        offertaId: offerta.id,
        motivo,
        nota: nota.trim() || undefined,
        prezzoVisto,
      });
      onInviata?.(esito);
      onChiudi();
    } catch (err) {
      setErrore(err instanceof Error ? err.message : 'Errore durante l’invio della segnalazione.');
    } finally {
      setInvio(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={stili.sfondo}>
      <Card style={[stili.finestra, { backgroundColor: t.surface, borderColor: t.border }]}>
        <Riga style={{ justifyContent: 'space-between' }}>
          <Riga>
            <Icona ios="flag.fill" md="flag" size={20} colore="offer" />
            <Testo variante="sottotitolo">Segnala un errore</Testo>
          </Riga>
        </Riga>

        <ScrollView
          style={stili.scroll}
          contentContainerStyle={{ gap: Spacing.three }}
          keyboardShouldPersistTaps="handled">
          <View style={{ gap: Spacing.half }}>
            <Testo variante="corpoForte">
              {p ? `${p.marca ? `${p.marca} ` : ''}${p.nome}` : 'Offerta selezionata'}
            </Testo>
            <Testo variante="piccolo" colore="textSecondary">
              Prezzo indicato: {euro(offerta.prezzo)} · {offerta.fonte}
            </Testo>
          </View>

          <View style={{ gap: Spacing.two }}>
            <Testo variante="piccoloForte" colore="textSecondary">
              COSA C’È CHE NON VA?
            </Testo>
            <View style={stili.chips}>
              {MOTIVI.map((m) => (
                <Chip
                  key={m.id}
                  testo={m.etichetta}
                  attivo={motivo === m.id}
                  onPress={() => setMotivo(m.id)}
                />
              ))}
            </View>
          </View>

          <View style={{ gap: Spacing.one }}>
            <Testo variante="piccoloForte" colore="textSecondary">
              PREZZO VISTO IN NEGOZIO / VOLANTINO (OPZIONALE)
            </Testo>
            <TextInput
              value={prezzoVistoTesto}
              onChangeText={setPrezzoVistoTesto}
              placeholder="Es. 1,49"
              placeholderTextColor={t.textSecondary}
              keyboardType="decimal-pad"
              style={[stili.input, { color: t.text, borderColor: t.border, backgroundColor: t.background }]}
            />
          </View>

          <View style={{ gap: Spacing.one }}>
            <Testo variante="piccoloForte" colore="textSecondary">
              NOTE AGGIUNTIVE (OPZIONALE)
            </Testo>
            <TextInput
              value={nota}
              onChangeText={setNota}
              placeholder="Es. Sul volantino a pag. 4 è indicato 1,49 €"
              placeholderTextColor={t.textSecondary}
              multiline
              maxLength={500}
              style={[
                stili.input,
                stili.textarea,
                { color: t.text, borderColor: t.border, backgroundColor: t.background },
              ]}
            />
          </View>

          {errore && (
            <Testo variante="piccolo" colore="offer">
              {errore}
            </Testo>
          )}
        </ScrollView>

        <Riga style={{ justifyContent: 'flex-end', gap: Spacing.two }}>
          <Bottone testo="Annulla" tipo="secondario" onPress={onChiudi} />
          <Bottone testo={invio ? 'Invio…' : 'Invia'} onPress={handleInvia} />
        </Riga>
      </Card>
    </KeyboardAvoidingView>
  );
}

const stili = StyleSheet.create({
  sfondo: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.three,
  },
  finestra: {
    width: '100%',
    maxWidth: 500,
    maxHeight: '85%',
    borderRadius: Radius.large,
    gap: Spacing.three,
    padding: Spacing.four,
  },
  scroll: {
    maxHeight: 380,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: 16,
  },
  textarea: {
    minHeight: 76,
    textAlignVertical: 'top',
  },
});
