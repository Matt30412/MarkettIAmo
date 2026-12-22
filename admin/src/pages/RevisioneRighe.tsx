import { useMemo, useState } from 'react';
import { GitCompare } from 'lucide-react';
import { SchedaRiga } from '../components/SchedaRiga';
import { modelliInDisaccordo } from '../components/VerificaIncrociata';
import { useAdminData } from '../lib/adminStore';
import { formattaPrezzo } from '../lib/util';

export function RevisioneRighe() {
  const { righeRevisione } = useAdminData();
  const [statoFilter, setStatoFilter] = useState<'tutte' | 'da_rivedere' | 'da_controllare'>('tutte');
  const [searchFilter, setSearchFilter] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const filteredRighe = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    return righeRevisione.filter((r) => {
      if (statoFilter !== 'tutte' && r.stato !== statoFilter) return false;
      if (!q) return true;
      const hay = `${r.catena_id} ${r.marca_letta ?? ''} ${r.nome_letto ?? ''} ${r.volantino_titolo ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [righeRevisione, statoFilter, searchFilter]);

  const activeRiga = useMemo(() => {
    if (filteredRighe.length === 0) return null;
    return filteredRighe.find((r) => r.id === selectedId) ?? filteredRighe[0];
  }, [filteredRighe, selectedId]);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Revisione Righe Estratte</h1>
          <p className="page-subtitle">
            Coda <code>coda_revisione_righe</code> con anteprima pagina privata, controlli
            automatici e verifica incrociata tra due modelli.
          </p>
        </div>
        <div className="filter-bar">
          <div className="segmented">
            {(['tutte', 'da_rivedere', 'da_controllare'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`seg-btn ${statoFilter === st ? 'active' : ''}`}
                onClick={() => setStatoFilter(st)}
              >
                {st === 'tutte' ? 'Tutte' : st}
              </button>
            ))}
          </div>
          <input
            type="text"
            className="input input-sm"
            placeholder="Filtra catena o prodotto..."
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
          />
        </div>
      </header>

      <div className="master-detail">
        <section className="master-list card">
          <div className="master-list-header">
            <span>In coda ({filteredRighe.length})</span>
          </div>
          {filteredRighe.length === 0 ? (
            <div className="empty-state">
              Nessuna riga corrispondente ai filtri selezionati.
            </div>
          ) : (
            <div className="queue-items">
              {filteredRighe.map((r) => {
                const isSelected = activeRiga?.id === r.id;
                const confPct =
                  r.confidenza !== null ? `${Math.round(r.confidenza * 100)}%` : 'n/d';
                const hasDiscrepancy = modelliInDisaccordo(r.verifica_secondaria);
                return (
                  <button
                    key={r.id}
                    type="button"
                    className={`queue-item ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedId(r.id)}
                  >
                    <div className="queue-item-top">
                      <span className="chain-tag">{r.catena_id.toUpperCase()}</span>
                      <span className={`badge ${r.stato === 'da_rivedere' ? 'badge-warn' : 'badge-info'}`}>
                        {r.stato}
                      </span>
                    </div>
                    <div className="queue-item-title">
                      {[r.marca_letta, r.nome_letto].filter(Boolean).join(' ') || 'Senza nome'}
                    </div>
                    <div className="queue-item-meta">
                      <span>{r.formato_letto ?? '—'}</span>
                      <strong>
                        {formattaPrezzo(r.prezzo)}
                      </strong>
                    </div>
                    <div className="queue-item-foot">
                      <span>Conf. {confPct}</span>
                      <span>Pag. {r.pagina_numero}</span>
                      {hasDiscrepancy && (
                        <span className="diff-tag">
                          <GitCompare size={12} /> Diff 2° modello
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="detail-pane">
          {!activeRiga ? (
            <div className="card empty-state">
              Seleziona una riga dalla coda a sinistra per avviare la revisione.
            </div>
          ) : (
            <SchedaRiga key={activeRiga.id} riga={activeRiga} />
          )}
        </section>
      </div>
    </div>
  );
}
