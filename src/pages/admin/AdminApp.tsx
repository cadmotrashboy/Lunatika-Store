import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import {
  checkBackendHealth,
  fetchAdminPedidosPage,
  fetchEmailLogsPage,
  fetchInbox,
  type BackendHealth,
  type EmailLogItem,
  type InboxItem,
  type InboxMeta,
  type PageMeta,
  type PedidoAdmin,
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
  const [inboxMeta, setInboxMeta] = useState<InboxMeta | null>(null);
  const [inboxFolder, setInboxFolder] = useState<string>('INBOX');
  const [logs, setLogs] = useState<EmailLogItem[]>([]);
  const [logsMeta, setLogsMeta] = useState<PageMeta | null>(null);
  const [pedidos, setPedidos] = useState<PedidoAdmin[]>([]);
  const [pedidosMeta, setPedidosMeta] = useState<PageMeta | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  // Depois de "carregar mais", a atualização automática não derruba as páginas já abertas
  const inboxPaged = useRef(false);
  const [health, setHealth] = useState<BackendHealth>({ online: false, latencyMs: null });
  const [loadingInbox, setLoadingInbox] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [loadingPedidos, setLoadingPedidos] = useState(false);
  const [lastInboxSync, setLastInboxSync] = useState<Date | null>(null);
  const [inboxError, setInboxError] = useState<string | null>(null);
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

  const loadInbox = useCallback(
    async (folderOverride?: string) => {
      const targetFolder = folderOverride ?? inboxFolder;
      setLoadingInbox(true);
      setInboxError(null);
      inboxPaged.current = false;
      try {
        const res = await fetchInbox(token, 30, targetFolder);
        setInbox(res.items);
        if (res.meta) setInboxMeta(res.meta);
        setLastInboxSync(new Date());
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao sincronizar caixa de entrada.';
        setInboxError(msg);
        notify('err', msg);
      } finally {
        setLoadingInbox(false);
      }
    },
    [token, inboxFolder, notify]
  );

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    try {
      const page = await fetchEmailLogsPage(token, 1, 100);
      setLogs(page.items);
      setLogsMeta(page.meta);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao carregar logs de envio.');
    } finally {
      setLoadingLogs(false);
    }
  }, [token, notify]);

  const loadPedidos = useCallback(async () => {
    setLoadingPedidos(true);
    try {
      const page = await fetchAdminPedidosPage(token, { page: 1, perPage: 100 });
      setPedidos(page.items);
      setPedidosMeta(page.meta);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao carregar pedidos.');
    } finally {
      setLoadingPedidos(false);
    }
  }, [token, notify]);

  const mergeById = <T extends { id: string }>(prev: T[], next: T[]): T[] => {
    const seen = new Set(prev.map((item) => item.id));
    return [...prev, ...next.filter((item) => !seen.has(item.id))];
  };

  const loadMorePedidos = useCallback(async () => {
    if (!pedidosMeta) return;
    setLoadingMore(true);
    try {
      const page = await fetchAdminPedidosPage(token, { page: pedidosMeta.page + 1, perPage: pedidosMeta.per_page });
      setPedidos((prev) => mergeById(prev, page.items));
      setPedidosMeta(page.meta);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao carregar mais pedidos.');
    } finally {
      setLoadingMore(false);
    }
  }, [token, pedidosMeta, notify]);

  const loadMoreLogs = useCallback(async () => {
    if (!logsMeta) return;
    setLoadingMore(true);
    try {
      const page = await fetchEmailLogsPage(token, logsMeta.page + 1, logsMeta.per_page);
      setLogs((prev) => mergeById(prev, page.items));
      setLogsMeta(page.meta);
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao carregar mais envios.');
    } finally {
      setLoadingMore(false);
    }
  }, [token, logsMeta, notify]);

  const loadMoreInbox = useCallback(async () => {
    const cursor = inboxMeta?.next_before_uid;
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const res = await fetchInbox(token, 30, inboxFolder, cursor);
      setInbox((prev) => {
        const seen = new Set(prev.map((m) => m.uid));
        return [...prev, ...res.items.filter((m) => !seen.has(m.uid))];
      });
      if (res.meta) setInboxMeta(res.meta);
      inboxPaged.current = true;
    } catch (err) {
      notify('err', err instanceof Error ? err.message : 'Erro ao carregar mensagens mais antigas.');
    } finally {
      setLoadingMore(false);
    }
  }, [token, inboxMeta, inboxFolder, notify]);

  const loadAll = useCallback(async () => {
    await Promise.all([loadHealth(), loadPedidos(), loadInbox(), loadLogs()]);
  }, [loadHealth, loadPedidos, loadInbox, loadLogs]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Re-sincroniza ao trocar para a aba Webmail, ao voltar para a aba do navegador e a cada 45s
  useEffect(() => {
    if (route === '/admin/mail') {
      void loadInbox();
    } else if (route === '/admin/logs') {
      void loadLogs();
    } else if (route === '/admin/pedidos') {
      void loadPedidos();
    }
  }, [route, loadInbox, loadLogs, loadPedidos]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && !inboxPaged.current) {
        void loadInbox();
        void loadLogs();
      }
    };
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible' && !inboxPaged.current) {
        void loadInbox();
      }
    }, 45_000);

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [loadInbox, loadLogs]);

  const unreadCount = useMemo(() => inbox.filter((m) => !m.lido).length, [inbox]);
  const pendingOrdersCount = useMemo(
    () =>
      pedidos.filter(
        (p) =>
          p.status_pedido === 'aguardando_pagamento' ||
          p.status_pedido === 'pago' ||
          p.status_pedido === 'em_producao'
      ).length,
    [pedidos]
  );

  return (
    <AdminLayout
      currentRoute={route}
      onNavigate={navigate}
      userEmail={userEmail}
      unreadCount={unreadCount}
      pendingOrdersCount={pendingOrdersCount}
      health={health}
      onSignOut={onSignOut}
    >
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-50 max-w-md flex items-start gap-3 px-4 py-3.5 border shadow-2xl backdrop-blur-md transition-all duration-200 ${
            toast.type === 'ok'
              ? 'bg-[#13131A]/95 border-emerald-500/40 text-[#F4F4F6]'
              : 'bg-[#13131A]/95 border-rose-500/50 text-[#F4F4F6]'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          )}
          <p className="text-xs leading-relaxed flex-1">{toast.text}</p>
          <button
            type="button"
            aria-label="Fechar notificação"
            onClick={() => setToast(null)}
            className="text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {route === '/admin' && (
        <AdminDashboard
          pedidos={pedidos}
          inbox={inbox}
          logs={logs}
          health={health}
          loading={loadingPedidos || loadingInbox || loadingLogs}
          onRefresh={() => void loadAll()}
          onNavigate={navigate}
        />
      )}

      {route === '/admin/pedidos' && (
        <AdminOrders
          token={token}
          pedidos={pedidos}
          meta={pedidosMeta}
          loading={loadingPedidos}
          loadingMore={loadingMore}
          onLoadMore={loadMorePedidos}
          onRefresh={loadPedidos}
          onPedidoUpdated={(updated) =>
            setPedidos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
          }
          onNotify={notify}
        />
      )}

      {route === '/admin/mail' && (
        <AdminMail
          token={token}
          inbox={inbox}
          inboxMeta={inboxMeta}
          currentFolder={inboxFolder}
          onChangeFolder={(nextFolder) => {
            setInboxFolder(nextFolder);
            void loadInbox(nextFolder);
          }}
          loadingInbox={loadingInbox}
          lastSync={lastInboxSync}
          inboxError={inboxError}
          loadingMore={loadingMore}
          onLoadMore={loadMoreInbox}
          onSyncInbox={() => loadInbox(inboxFolder)}
          onEmailSent={loadLogs}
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
        <AdminLogs
          logs={logs}
          meta={logsMeta}
          loading={loadingLogs}
          loadingMore={loadingMore}
          onLoadMore={loadMoreLogs}
          onRefresh={loadLogs}
        />
      )}
    </AdminLayout>
  );
}

export function AdminApp() {
  return <AdminGuard>{(auth) => <AdminShell {...auth} />}</AdminGuard>;
}
