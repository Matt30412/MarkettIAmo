import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Layout } from './components/Layout';
import { AdminDataProvider } from './lib/adminStore';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import type { AdminTab } from './lib/types';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';
import { Partner } from './pages/Partner';
import { RevisioneRighe } from './pages/RevisioneRighe';
import { Segnalazioni } from './pages/Segnalazioni';

function isAdminUser(session: Session | null): boolean {
  return session?.user?.app_metadata?.role === 'admin';
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }

    let active = true;
    const client = supabase;

    client.auth.getSession().then(({ data }) => {
      if (!active) return;
      if (data.session && !isAdminUser(data.session)) {
        void client.auth.signOut();
        setAuthError(
          'Sessione rifiutata: l’utente autenticato non ha app_metadata.role = "admin".',
        );
        setSession(null);
      } else {
        setSession(data.session);
      }
      setAuthLoading(false);
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      if (nextSession && !isAdminUser(nextSession)) {
        void client.auth.signOut();
        setAuthError(
          'Accesso negato: questo account non possiede il ruolo admin in app_metadata.role.',
        );
        setSession(null);
      } else {
        setAuthError(null);
        setSession(nextSession);
      }
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  async function handleLogout() {
    if (demoMode) {
      setDemoMode(false);
      setActiveTab('dashboard');
      return;
    }
    if (supabase) {
      await supabase.auth.signOut();
      setSession(null);
    }
  }

  if (authLoading) {
    return (
      <div className="login-page">
        <div className="card">Verifica sessione amministratore...</div>
      </div>
    );
  }

  const authenticated = demoMode || isAdminUser(session);

  if (!authenticated) {
    return (
      <Login
        externalError={authError}
        onEnterDemo={() => {
          setDemoMode(true);
          setActiveTab('dashboard');
        }}
      />
    );
  }

  return (
    <AdminDataProvider demoMode={demoMode} userId={session?.user?.id ?? null}>
      <Layout
        activeTab={activeTab}
        onTabChange={setActiveTab}
        userEmail={demoMode ? 'admin-demo@supermarkettiamo.it' : session?.user?.email ?? null}
        onLogout={() => void handleLogout()}
      >
        {activeTab === 'dashboard' && <Dashboard onNavigate={setActiveTab} />}
        {activeTab === 'revisione' && <RevisioneRighe />}
        {activeTab === 'segnalazioni' && <Segnalazioni />}
        {activeTab === 'partner' && <Partner />}
      </Layout>
    </AdminDataProvider>
  );
}

export default App;
