import { useCallback, useEffect, useState } from 'react';
import {
  checkBackendHealth,
  fetchEmailLogs,
  fetchInbox,
  type BackendHealth,
  type EmailLogItem,
  type InboxItem,
} from '../../services/mailApi';
import { AdminCampaigns } from './AdminCampaigns';
import { AdminDashboard } from './AdminDashboard';
import { AdminGuard, type AdminAuthContext } from './AdminGuard';
import { AdminLayout, type AdminRoute } from './AdminLayout';
import { AdminLogs } from './AdminLogs';
import { AdminMail } from './AdminMail';
import { AdminOrders } from './AdminOrders';

function resolveAdminRoute(pathname: string): AdminRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/admin/pedidos') return '/admin/pedidos';
  if (clean === '/mail' || clean === '/admin/mail') return '/admin/mail';
  if (clean === '/admin/emails' || clean === '/admin/logs') return '/admin/logs';
  if (clean === '/admin/campanhas') return '/admin/campanhas';
  return '/admin';
}

function AdminShell({ token, userEmail, onSignOut }: AdminAuthContext) {
  const [route, setRoute] = useState<AdminRoute>(() =>
    resolveAdminRoute(window.location.pathname)
  );
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [logs, setLogs] = useState<EmailLogItem[]>([]);
  const [health, setHealth] = useState<BackendHealth>({ online: false, latencyMs: null });
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  }, []);

  const navigate = useCallback((nextRoute: AdminRoute) => {
    if (window.location.pathname !== nextRoute) {
      window.history.pushState({}, '', nextRoute);
    }
    setRoute(nextRoute);
  }, []);

  // Normaliza URLs legadas (/mail -> /admin/mail, /admin/emails -> /admin/logs)
  useEffect(() => {
    const clean = window.location.pathname.replace(/\/+$/, '') || '/';
    if (clean === '/mail') {
      window.history.replaceState({}, '', '/admin/mail');
      setRoute('/admin/mail');
    } else if (clean === '/admin/emails') {
      window.history.replaceState({}, '', '/admin/logs');
      setRoute('/admin/logs');
    }

    const onPopState = () => {
      setRoute(resolveAdminRoute(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadHealth = useCallback(async () => {
    const res = await checkBackendHealth();
    setHealth(res);
  }, []);

  const loadInbox = useCallback(async () => {
    setLoadingInbox(true);
    try {
      const items = await fetchInbox(token, 30);
      setInbox(items);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao sincronizar inbox.');
    } finally {
      setLoadingInbox(false);
    }
  }, [token, notify]);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const items = await fetchEmailLogs(token, 100);
      setLogs(items);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao carregar logs de envio.');
    } finally {
      setLoadingLogs(false);
    }
  }, [token, notify]);

  const loadAll = useCallback(async () => {
    await Promise.all([loadHealth(), loadInbox(), loadLogs()]);
  }, [loadHealth, loadInbox, loadLogs]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const unreadCount = inbox.filter((m) => !m.lido).length;

  return (
    <AdminLayout
      currentRoute={route}
      onNavigate={navigate}
      userEmail={userEmail}
      unreadCount={unreadCount}
      health={health}
      onSignOut={onSignOut}
    >
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-md px-4 py-3 border text-xs uppercase tracking-wider shadow-lg ${
            toast.type === 'ok'
              ? 'bg-[#0A0A0A] border-[#FFD700] text-[#FFD700]'
              : 'bg-[#0A0A0A] border-[#D30000] text-[#FF6B6B]'
          }`}
        >
          {toast.text}
        </div>
      )}

      {route === '/admin' && (
        <AdminDashboard
          inbox={inbox}
          logs={logs}
          health={health}
          loading={loadingInbox || loadingLogs}
          onRefresh={() => void loadAll()}
          onNavigate={navigate}
        />
      )}

      {route === '/admin/pedidos' && (
        <AdminOrders token={token} onNotify={notify} />
      )}

      {route === '/admin/mail' && (
        <AdminMail
          token={token}
          inbox={inbox}
          loadingInbox={loadingInbox}
          onSyncInbox={loadInbox}
          onMarkAsRead={(uid) =>
            setInbox((prev) => prev.map((m) => (m.uid === uid ? { ...m, lido: true } : m)))
          }
          onRemoveFromInbox={(uid) =>
            setInbox((prev) => prev.filter((m) => m.uid !== uid))
          }
          onNotify={notify}
        />
      )}

      {route === '/admin/campanhas' && (
        <AdminCampaigns
          token={token}
          onCampaignSent={loadLogs}
          onNotify={notify}
        />
      )}

      {route === '/admin/logs' && (
        <AdminLogs logs={logs} loading={loadingLogs} onRefresh={loadLogs} />
      )}
    </AdminLayout>
  );
}

export function AdminApp() {
  return <AdminGuard>{(auth) => <AdminShell {...auth} />}</AdminGuard>;
}
