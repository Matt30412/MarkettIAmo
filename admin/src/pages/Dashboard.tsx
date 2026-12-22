import {
  ArrowRight,
  Building2,
  ExternalLink,
  FileSearch,
  FileText,
  Flag,
  KeyRound,
  Send,
} from 'lucide-react';
import { useAdminData } from '../lib/adminStore';
import type { AdminTab, StatoVolantino } from '../lib/types';

interface DashboardProps {
  onNavigate: (tab: AdminTab) => void;
}

const VOLANTINO_STATO_CLASS: Record<StatoVolantino, string> = {
  scoperto: 'badge badge-neutral',
  scaricato: 'badge badge-neutral',
  pagine_pronte: 'badge badge-info',
  in_lettura: 'badge badge-info',
  letto: 'badge badge-info',
  controllato: 'badge badge-info',
  in_revisione: 'badge badge-warn',
  pubblicato: 'badge badge-ok',
  errore: 'badge badge-fail',
};

export function Dashboard({ onNavigate }: DashboardProps) {
  const {
    righeRevisione,
    segnalazioni,
    volantini,
    partner,
    chiaviApi,
    inviiPartner,
    catene,
  } = useAdminData();

  const daRivedereCount = righeRevisione.filter((r) => r.stato === 'da_rivedere').length;
  const daControllareCount = righeRevisione.filter((r) => r.stato === 'da_controllare').length;
  const partnerDaVerificare = partner.filter(
    (p) => p.stato === 'in_attesa' || p.stato === 'in_verifica',
  ).length;
  const chiaviAttive = chiaviApi.filter((k) => k.attiva).length;

  const catenaNome = (id: string) => catene.find((c) => c.id === id)?.nome ?? id.toUpperCase();

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Dashboard Operativa</h1>
          <p className="page-subtitle">
            Panoramica code di revisione, stato pipeline volantini e benchmark modelli AI.
          </p>
        </div>
      </header>

      <section className="kpi-grid">
        <button
          type="button"
          className="kpi-card kpi-clickable"
          onClick={() => onNavigate('revisione')}
        >
          <div className="kpi-top">
            <span className="kpi-label">Righe da revisionare</span>
            <FileSearch size={18} className="kpi-icon kpi-icon-amber" />
          </div>
          <div className="kpi-value">{righeRevisione.length}</div>
          <div className="kpi-meta">
            <span>{daRivedereCount} da_rivedere · {daControllareCount} da_controllare</span>
            <ArrowRight size={14} />
          </div>
        </button>

        <button
          type="button"
          className="kpi-card kpi-clickable"
          onClick={() => onNavigate('segnalazioni')}
        >
          <div className="kpi-top">
            <span className="kpi-label">Segnalazioni aperte</span>
            <Flag size={18} className="kpi-icon kpi-icon-red" />
          </div>
          <div className="kpi-value">{segnalazioni.length}</div>
          <div className="kpi-meta">
            <span>
              {segnalazioni.filter((s) => s.stato === 'aperta').length} nuove ·{' '}
              {segnalazioni.filter((s) => s.stato === 'in_verifica').length} in verifica
            </span>
            <ArrowRight size={14} />
          </div>
        </button>

        <button
          type="button"
          className="kpi-card kpi-clickable"
          onClick={() => onNavigate('partner')}
        >
          <div className="kpi-top">
            <span className="kpi-label">Partner da verificare</span>
            <Building2 size={18} className="kpi-icon kpi-icon-blue" />
          </div>
          <div className="kpi-value">{partnerDaVerificare}</div>
          <div className="kpi-meta">
            <span>
              {partner.filter((p) => p.stato === 'verificato').length} verificati ·{' '}
              <KeyRound size={12} style={{ verticalAlign: 'middle' }} /> {chiaviAttive} chiavi attive
            </span>
            <ArrowRight size={14} />
          </div>
        </button>

        <button
          type="button"
          className="kpi-card kpi-clickable"
          onClick={() => onNavigate('partner')}
        >
          <div className="kpi-top">
            <span className="kpi-label">Coda invii Partner API</span>
            <Send size={18} className="kpi-icon kpi-icon-green" />
          </div>
          <div className="kpi-value">{inviiPartner.length}</div>
          <div className="kpi-meta">
            <span>Offerte inviate via API in attesa di pubblicazione</span>
            <ArrowRight size={14} />
          </div>
        </button>
      </section>

      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <FileText size={18} />
            <h2>Stato Volantini ({volantini.length})</h2>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onNavigate('revisione')}
          >
            Vai alla revisione righe
          </button>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Catena</th>
                <th>Titolo</th>
                <th>Validità</th>
                <th>Stato</th>
                <th>Fonte</th>
              </tr>
            </thead>
            <tbody>
              {volantini.map((v) => (
                <tr key={v.id}>
                  <td>#{v.id}</td>
                  <td>
                    <strong>{catenaNome(v.catena_id)}</strong>
                  </td>
                  <td>
                    <div>{v.titolo ?? 'Volantino senza titolo'}</div>
                    {v.errore && <div className="text-danger text-xs">{v.errore}</div>}
                  </td>
                  <td className="text-nowrap">
                    {v.valido_dal ?? '—'} → {v.valido_al ?? '—'}
                  </td>
                  <td>
                    <span className={VOLANTINO_STATO_CLASS[v.stato]}>{v.stato}</span>
                  </td>
                  <td>
                    <a
                      href={v.url_fonte}
                      target="_blank"
                      rel="noreferrer"
                      className="link-external"
                    >
                      Apri fonte <ExternalLink size={13} />
                    </a>
                  </td>
                </tr>
              ))}
              {volantini.length === 0 && (
                <tr>
                  <td colSpan={6} className="empty-cell">
                    Nessun volantino registrato al momento.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
