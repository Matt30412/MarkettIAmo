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
    if (!supabase) return;
    const client = supabase;

    // Il primo evento arriva subito e porta la sessione salvata, se c'è.
    const { data: sub } = client.auth.onAuthStateChange((_event, nextSession) => {
      setAuthLoading(false);
      if (nextSession && !isAdminUser(nextSession)) {
        setAuthError('Accesso negato: questo account non ha il ruolo di amministratore.');
        setSession(null);
        // Dentro questa funzione Supabase tiene bloccata la sessione: l'uscita va rimandata.
        setTimeout(() => void client.auth.signOut(), 0);
        return;
      }
      // L'uscita qui sopra genera un evento senza sessione: il messaggio deve restare.
      if (nextSession) setAuthError(null);
      setSession(nextSession);
    });

    return () => sub.subscription.unsubscribe();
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
