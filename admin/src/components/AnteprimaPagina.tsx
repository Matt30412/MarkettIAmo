import { useEffect, useState } from 'react';
import { ExternalLink, Eye, ImageOff } from 'lucide-react';
import { buildDemoFlyerSvgUrl } from '../lib/demoData';
import { getFlyerPageSignedUrl } from '../lib/supabase';
import type { CodaRevisioneRiga } from '../lib/types';
import { linkPagina, messaggioErrore } from '../lib/util';

interface Dimensioni {
  w: number;
  h: number;
}

const inPercentuale = (valore: number, totale: number, minimo: number) =>
  `${Math.max(minimo, Math.min(100, (valore / totale) * 100))}%`;

/** Posizione del riquadro [x, y, larghezza, altezza]: in millesimi della pagina o in pixel. */
function stileRiquadro(riquadro: number[] | null, immagine: Dimensioni | null) {
  if (!riquadro || riquadro.length < 4) return null;
  const [x, y, w, h] = riquadro;
  const inMillesimi = riquadro.every((valore) => valore <= 1000);
  const base = !inMillesimi && immagine ? immagine : { w: 1000, h: 1000 };
  return {
    left: inPercentuale(x, base.w, 0),
    top: inPercentuale(y, base.h, 0),
    width: inPercentuale(w, base.w, 1),
    height: inPercentuale(h, base.h, 1),
  };
}

/** Pagina del volantino con il riquadro della riga. Va montata con `key={riga.id}`. */
export function AnteprimaPagina({
  riga,
  demoMode,
}: {
  riga: CodaRevisioneRiga;
  demoMode: boolean;
}) {
  const [imageUrl, setImageUrl] = useState<string | null>(() =>
    demoMode ? buildDemoFlyerSvgUrl(riga) : null,
  );
  const [imageError, setImageError] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<Dimensioni | null>(null);
  const [showOverlay, setShowOverlay] = useState(true);
  const imageLoading = !imageUrl && !imageError;

  useEffect(() => {
    if (demoMode) return;
    let annullato = false;
    getFlyerPageSignedUrl(riga.percorso_immagine)
      .then((url) => {
        if (!annullato) setImageUrl(url);
      })
      .catch((err) => {
        if (!annullato) {
          setImageError(messaggioErrore(err, "Impossibile aprire l'immagine della pagina."));
        }
      });
    return () => {
      annullato = true;
    };
  }, [riga.percorso_immagine, demoMode]);

  const overlayStyle = showOverlay ? stileRiquadro(riga.riquadro, naturalSize) : null;

  return (
    <div className="card preview-card">
      <div className="card-header">
        <div className="card-title-group">
          <Eye size={17} />
          <h2>
            Pagina {riga.pagina_numero} · {riga.catena_id.toUpperCase()}
          </h2>
        </div>
        <div className="preview-actions">
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={showOverlay}
              onChange={(e) => setShowOverlay(e.target.checked)}
            />
            Riquadro
          </label>
          <a
            href={linkPagina(riga.url_pdf ?? riga.url_fonte, riga.pagina_numero)}
            target="_blank"
            rel="noreferrer"
            className="link-external"
          >
            Fonte ufficiale <ExternalLink size={13} />
          </a>
        </div>
      </div>

      <div className="flyer-stage">
        {imageLoading && <div className="flyer-placeholder">Caricamento URL firmato (300s)...</div>}
        {imageError && (
          <div className="flyer-placeholder text-danger">
            <ImageOff size={24} />
            <span>{imageError}</span>
          </div>
        )}
        {imageUrl && (
          <div className="flyer-image-wrap">
            <img
              src={imageUrl}
              alt={`Volantino ${riga.catena_id} pagina ${riga.pagina_numero}`}
              onError={() => {
                // Il link firmato dura 5 minuti: se scade, meglio dirlo che lasciare un vuoto.
                setImageUrl(null);
                setImageError('Immagine non disponibile: riapri la riga per ricaricarla.');
              }}
              onLoad={(e) =>
                setNaturalSize({
                  w: e.currentTarget.naturalWidth,
                  h: e.currentTarget.naturalHeight,
                })
              }
            />
            {overlayStyle && (
              <div className="riquadro-overlay" style={overlayStyle}>
                <span className="riquadro-label">Riga #{riga.id}</span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="preview-meta">
        <span>
          Modello: <strong>{riga.modello}</strong>
          {riga.provider ? ` (${riga.provider})` : ''}
        </span>
        <span>
          Confidenza:{' '}
          <strong
            className={
              (riga.confidenza ?? 1) < 0.75 ? 'text-warn' : 'text-ok'
            }
          >
            {riga.confidenza !== null
              ? `${Math.round(riga.confidenza * 100)}%`
              : 'N/D'}
          </strong>
        </span>
        <span>
          Riquadro:{' '}
          <code>
            {riga.riquadro ? `[${riga.riquadro.join(', ')}]` : 'assente'}
          </code>
        </span>
      </div>
    </div>
  );
}
