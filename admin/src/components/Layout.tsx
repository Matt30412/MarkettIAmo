import type { ReactNode } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  FileSearch,
  Flag,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useAdminData } from '../lib/adminStore';
import type { AdminTab } from '../lib/types';

interface LayoutProps {
  activeTab: AdminTab;
  onTabChange: (tab: AdminTab) => void;
  userEmail: string | null;
  onLogout: () => void;
  children: ReactNode;
}

export function Layout({
  activeTab,
  onTabChange,
  userEmail,
  onLogout,
  children,
}: LayoutProps) {
  const {
    demoMode,
    loading,
    error,
    notice,
    clearError,
    clearNotice,
    refreshAll,
    righeRevisione,
    segnalazioni,
    partner,
    inviiPartner,
  } = useAdminData();

  const partnerPendenti = partner.filter(
    (p) => p.stato === 'in_attesa' || p.stato === 'in_verifica',
  ).length;
  const partnerBadge = partnerPendenti + inviiPartner.length;

  const navItems: {
    id: AdminTab;
    label: string;
    icon: ReactNode;
    badge?: number;
  }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard size={18} /> },
    {
      id: 'revisione',
      label: 'Revisione Righe',
      icon: <FileSearch size={18} />,
      badge: righeRevisione.length,
    },
    {
      id: 'segnalazioni',
      label: 'Segnalazioni',
      icon: <Flag size={18} />,
      badge: segnalazioni.length,
    },
    {
      id: 'partner',
      label: 'Partner & API',
      icon: <Building2 size={18} />,
      badge: partnerBadge,
    },
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark">
            <ShieldCheck size={20} />
          </div>
          <div>
            <div className="brand-title">SuperMarkettiamo</div>
            <div className="brand-subtitle">Pannello Amministrazione</div>
          </div>
        </div>

        {demoMode && (
          <div className="demo-badge-box">
            <Sparkles size={14} />
            <div>
              <strong>Modalità Demo attiva</strong>
              <span>Dati simulati Monte di Procida / Bacoli</span>
            </div>
          </div>
        )}

        <nav className="sidebar-nav" aria-label="Menu amministrazione">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => onTabChange(item.id)}
            >
              <span className="nav-item-left">
                {item.icon}
                <span>{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="nav-badge">{item.badge}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-pill">
            <span className="user-label">Operatore</span>
            <span className="user-email">{userEmail ?? 'Admin Demo Locale'}</span>
          </div>
          <div className="sidebar-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void refreshAll()}
              disabled={loading}
            >
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
              {demoMode ? 'Ripristina demo' : 'Aggiorna'}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
              <LogOut size={14} />
              Esci
            </button>
          </div>
        </div>
      </aside>

      <main className="main-content">
        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span className="alert-text">{error}</span>
            <button
              type="button"
              className="alert-close"
              onClick={clearError}
              aria-label="Chiudi errore"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {notice && (
          <div className="alert alert-success" role="status">
            <CheckCircle2 size={18} />
            <span className="alert-text">{notice}</span>
            <button
              type="button"
              className="alert-close"
              onClick={clearNotice}
              aria-label="Chiudi avviso"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {children}
      </main>
    </div>
  );
}
