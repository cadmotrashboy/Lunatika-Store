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
  health: BackendHealth;
  onSignOut: () => Promise<void>;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ route: AdminRoute; label: string; icon: typeof LayoutDashboard }> = [
  { route: '/admin', label: 'Visão Geral', icon: LayoutDashboard },
  { route: '/admin/pedidos', label: 'Pedidos', icon: Package },
  { route: '/admin/mail', label: 'Webmail', icon: Mail },
  { route: '/admin/campanhas', label: 'Campanhas', icon: Megaphone },
  { route: '/admin/logs', label: 'Logs de Envio', icon: FileText },
];

export function AdminLayout({
  currentRoute,
  onNavigate,
  userEmail,
  unreadCount,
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
    <div className="flex flex-col h-full bg-[#0A0A0A] border-r border-zinc-800 w-64">
      <div className="h-14 px-5 flex items-center justify-between border-b border-zinc-800">
        <span className="text-xs font-bold tracking-[0.22em] text-[#FFD700] uppercase">
          LUNÁTIKA // ADMIN
        </span>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="md:hidden text-[#F5F5DC]/70 hover:text-white cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        {NAV_ITEMS.map(({ route, label, icon: Icon }) => {
          const active = currentRoute === route;
          return (
            <button
              key={route}
              type="button"
              onClick={() => handleNavClick(route)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 text-xs uppercase tracking-widest border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#FFD700] text-black border-[#FFD700] font-bold'
                  : 'bg-transparent text-[#F5F5DC]/80 border-transparent hover:border-zinc-800 hover:bg-black'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Icon className="w-4 h-4" />
                {label}
              </span>
              {route === '/admin/mail' && unreadCount > 0 && (
                <span className="bg-[#D30000] text-white text-[10px] font-bold px-1.5 py-0.5">
                  {unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-zinc-800 space-y-3 bg-black/50">
        <div className="space-y-1">
          <p className="text-[10px] uppercase tracking-widest text-[#F5F5DC]/50">Admin Logado</p>
          <p className="text-xs font-mono text-[#F5F5DC] truncate" title={userEmail}>
            {userEmail}
          </p>
        </div>

        <div className="flex items-center justify-between text-[11px] border border-zinc-800 bg-black px-2.5 py-1.5">
          <span className="inline-flex items-center gap-1.5 text-[#F5F5DC]/70">
            <Activity className="w-3.5 h-3.5" />
            Backend
          </span>
          <span
            className={`inline-flex items-center gap-1.5 font-semibold ${
              health.online ? 'text-[#FFD700]' : 'text-[#D30000]'
            }`}
          >
            <span
              className={`w-2 h-2 inline-block ${
                health.online ? 'bg-[#FFD700]' : 'bg-[#D30000]'
              }`}
            />
            {health.online ? `Online${health.latencyMs !== null ? ` (${health.latencyMs}ms)` : ''}` : 'Offline'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center justify-center gap-1.5 border border-[#D30000] text-[#D30000] hover:bg-[#D30000] hover:text-white text-[11px] uppercase tracking-wider py-2 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center gap-1.5 border border-zinc-800 text-[#F5F5DC] hover:border-[#FFD700] text-[11px] uppercase tracking-wider py-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Loja
          </a>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-black text-[#F5F5DC] flex">
      {/* Sidebar Desktop */}
      <aside className="hidden md:block shrink-0">{sidebarContent}</aside>

      {/* Sidebar Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="relative z-10">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Fechar menu"
            onClick={() => setMobileOpen(false)}
            className="flex-1 bg-black/75 cursor-pointer"
          />
        </div>
      )}

      {/* Área Principal */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="md:hidden h-14 bg-[#0A0A0A] border-b border-zinc-800 px-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="text-[#F5F5DC] hover:text-[#FFD700] cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-xs font-bold tracking-[0.22em] text-[#FFD700] uppercase">
            LUNÁTIKA // ADMIN
          </span>
          <span
            className={`w-2.5 h-2.5 inline-block ${
              health.online ? 'bg-[#FFD700]' : 'bg-[#D30000]'
            }`}
          />
        </header>

        <main className="flex-1 min-w-0 overflow-x-hidden">{children}</main>
      </div>
    </div>
  );
}
