import { useState, type ReactNode } from 'react';
import {
  Activity,
  ArrowLeft,
  FileText,
  LayoutDashboard,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  Package,
  X,
} from 'lucide-react';
import type { BackendHealth } from '../../services/mailApi';

export type AdminRoute =
  | '/admin'
  | '/admin/pedidos'
  | '/admin/mail'
  | '/admin/campanhas'
  | '/admin/logs';

interface AdminLayoutProps {
  currentRoute: AdminRoute;
  onNavigate: (route: AdminRoute) => void;
  userEmail: string;
  unreadCount: number;
  pendingOrdersCount: number;
  health: BackendHealth;
  onSignOut: () => Promise<void>;
  children: ReactNode;
}

const NAV_ITEMS: Array<{
  route: AdminRoute;
  label: string;
  hint: string;
  icon: typeof LayoutDashboard;
}> = [
  { route: '/admin', label: 'Visão Geral', hint: 'Resumo operacional', icon: LayoutDashboard },
  { route: '/admin/pedidos', label: 'Pedidos & NF-e', hint: 'Vendas e etiquetas', icon: Package },
  { route: '/admin/mail', label: 'Webmail', hint: 'Caixa da loja', icon: Mail },
  { route: '/admin/campanhas', label: 'Campanhas', hint: 'Disparos em massa', icon: Megaphone },
  { route: '/admin/logs', label: 'Logs de Envio', hint: 'Auditoria SMTP', icon: FileText },
];

export function AdminLayout({
  currentRoute,
  onNavigate,
  userEmail,
  unreadCount,
  pendingOrdersCount,
  health,
  onSignOut,
  children,
}: AdminLayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNavClick = (route: AdminRoute) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#111118] border-r border-white/10 w-68 select-none">
      {/* Marca Editorial */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
        <button
          type="button"
          onClick={() => handleNavClick('/admin')}
          className="flex items-center gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FFD700]"
        >
          <img
            src="/brand/lobo_branco.png"
            alt="Lunátika"
            className="w-7 h-7 object-contain opacity-95"
          />
          <div>
            <p className="font-display text-sm font-semibold tracking-[0.2em] text-[#F4F4F6] leading-none">
              LUNÁTIKA
            </p>
            <p className="font-sans text-[10px] uppercase tracking-[0.22em] text-[#A1A1AA] mt-1">
              Operação & Admin
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Fechar menu lateral"
          className="md:hidden min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navegação */}
      <nav aria-label="Menu administrativo" className="flex-1 p-3 space-y-1 overflow-y-auto">
        <p className="px-3 pt-2 pb-1.5 font-sans text-[10px] font-medium uppercase tracking-[0.22em] text-[#A1A1AA]/70">
          Gestão da Loja
        </p>
        {NAV_ITEMS.map(({ route, label, icon: Icon }) => {
          const active = currentRoute === route;
          const badgeValue =
            route === '/admin/mail'
              ? unreadCount
              : route === '/admin/pedidos'
                ? pendingOrdersCount
                : 0;

          return (
            <button
              key={route}
              type="button"
              onClick={() => handleNavClick(route)}
              aria-current={active ? 'page' : undefined}
              className={`group relative w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 font-sans text-[13px] transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FFD700] ${
                active
                  ? 'bg-[#1C1C26] text-[#F4F4F6] font-semibold border border-white/12'
                  : 'text-[#A1A1AA] border border-transparent hover:bg-[#1C1C26]/55 hover:text-[#F4F4F6]'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] bg-[#FFD700]"
                />
              )}
              <span className="inline-flex items-center gap-3">
                <Icon
                  className={`w-4 h-4 transition-colors ${
                    active ? 'text-[#FFD700]' : 'text-[#A1A1AA] group-hover:text-[#F4F4F6]'
                  }`}
                />
                <span>{label}</span>
              </span>

              {badgeValue > 0 && (
                <span
                  className={`tabular-nums text-[11px] font-semibold px-2 py-0.5 border ${
                    route === '/admin/mail'
                      ? 'bg-rose-950/70 border-rose-500/40 text-rose-200'
                      : 'bg-[#FFD700]/12 border-[#FFD700]/30 text-[#FFD700]'
                  }`}
                >
                  {badgeValue}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Rodapé Operacional */}
      <div className="p-4 border-t border-white/10 space-y-3 bg-[#0C0C12]">
        <div className="flex items-center justify-between text-xs border border-white/10 bg-[#13131A] px-3 py-2">
          <span className="inline-flex items-center gap-2 text-[#A1A1AA]">
            <Activity className="w-3.5 h-3.5" />
            <span>API Backend</span>
          </span>
          <span
            className={`tabular-nums inline-flex items-center gap-1.5 text-[11px] font-medium ${
              health.online ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                health.online ? 'bg-emerald-400' : 'bg-rose-500'
              }`}
            />
            {health.online
              ? `Online${health.latencyMs !== null ? ` · ${health.latencyMs}ms` : ''}`
              : 'Offline'}
          </span>
        </div>

        <div className="px-0.5 space-y-0.5">
          <p className="text-[10px] uppercase tracking-[0.2em] text-[#A1A1AA]/75">Operador</p>
          <p className="text-xs text-[#F4F4F6] truncate" title={userEmail}>
            {userEmail}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 border border-rose-500/30 bg-rose-950/30 text-rose-300 hover:bg-rose-900/50 hover:text-white text-[11px] font-medium uppercase tracking-[0.14em] transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-400"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair
          </button>
          <a
            href="/"
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 border border-white/10 bg-[#13131A] text-[#F4F4F6] hover:border-white/25 hover:bg-[#1C1C26] text-[11px] font-medium uppercase tracking-[0.14em] transition-colors duration-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FFD700]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Vitrine
          </a>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0A0A0D] text-[#F4F4F6] font-sans flex">
      {/* Sidebar Desktop Fixa */}
      <aside className="hidden md:block shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Drawer Mobile */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="relative z-10 h-full shadow-2xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={() => setMobileOpen(false)}
            className="flex-1 bg-black/75 backdrop-blur-xs cursor-pointer"
          />
        </div>
      )}

      {/* Conteúdo Principal */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="md:hidden h-14 bg-[#111118] border-b border-white/10 px-4 flex items-center justify-between sticky top-0 z-30">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Abrir menu de navegação"
            className="min-w-[44px] min-h-[44px] -ml-2 inline-flex items-center justify-center text-[#F4F4F6] hover:text-[#FFD700] cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <img src="/brand/lobo_branco.png" alt="Lunátika" className="w-5 h-5" />
            <span className="font-display text-xs font-semibold tracking-[0.2em] text-[#F4F4F6]">
              LUNÁTIKA
            </span>
          </div>
          <span
            title={health.online ? 'Backend online' : 'Backend offline'}
            className={`w-2.5 h-2.5 rounded-full ${
              health.online ? 'bg-emerald-400' : 'bg-rose-500'
            }`}
          />
        </header>

        <main className="flex-1 min-w-0 overflow-x-hidden">{children}</main>
      </div>
    </div>
  );
}
