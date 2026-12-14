import { useEffect, useState } from 'react';
import { AppShell, type PageKey } from './components/Layout';
import { useAuth } from './context/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { ScriptStudioPage } from './pages/ScriptStudioPage';
import { CopilotPage } from './pages/CopilotPage';
import { BatchPage } from './pages/BatchPage';
import { AccountsPage } from './pages/AccountsPage';
import { ProxiesPage } from './pages/ProxiesPage';
import { AdminPage } from './pages/AdminPage';

const VALID_PAGES: PageKey[] = ['studio', 'copilot', 'batch', 'accounts', 'proxies', 'admin'];

function readPageFromHash(): PageKey {
  const hash = window.location.hash.replace(/^#\/?/, '');
  return (VALID_PAGES.includes(hash as PageKey) ? hash : 'studio') as PageKey;
}

export default function App() {
  const { booting, hasLicense, isAdmin } = useAuth();
  const [page, setPage] = useState<PageKey>(() => readPageFromHash());

  useEffect(() => {
    const handler = () => setPage(readPageFromHash());
    window.addEventListener('hashchange', handler);
    return () => window.removeEventListener('hashchange', handler);
  }, []);

  const navigate = (next: PageKey) => {
    setPage(next);
    if (window.location.hash !== `#/${next}`) window.location.hash = `#/${next}`;
  };

  if (booting) {
    return (
      <div className="boot-screen">
        <div className="boot-mark">
          <img src="/brand-logo.png" alt="" />
        </div>
        <div className="boot-name">Mr. Thiên - Xưởng Video AI</div>
        <div className="boot-line">
          <span />
        </div>
        <p>Đang xác thực License & mã máy…</p>
      </div>
    );
  }

  if (!hasLicense && !isAdmin) {
    return <LoginPage />;
  }

  const effectivePage: PageKey = !hasLicense ? 'admin' : page === 'admin' && !isAdmin ? 'studio' : page;

  return (
    <AppShell page={effectivePage} onNavigate={navigate}>
      {effectivePage === 'studio' && (
        <ScriptStudioPage onOpenBatch={() => navigate('batch')} onOpenCopilot={() => navigate('copilot')} />
      )}
      {effectivePage === 'copilot' && <CopilotPage />}
      {effectivePage === 'batch' && (
        <BatchPage onOpenStudio={() => navigate('studio')} onOpenCopilot={() => navigate('copilot')} />
      )}
      {effectivePage === 'accounts' && <AccountsPage />}
      {effectivePage === 'proxies' && <ProxiesPage />}
      {effectivePage === 'admin' && <AdminPage />}
    </AppShell>
  );
}
