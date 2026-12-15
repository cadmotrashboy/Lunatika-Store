import { Activity, AlertTriangle, ArrowRight, CheckCircle2, Mail, RefreshCw } from 'lucide-react';
import type { BackendHealth, EmailLogItem, InboxItem } from '../../services/mailApi';
import type { AdminRoute } from './AdminLayout';

interface AdminDashboardProps {
  inbox: InboxItem[];
  logs: EmailLogItem[];
  health: BackendHealth;
  loading: boolean;
  onRefresh: () => void;
  onNavigate: (route: AdminRoute) => void;
}

export function AdminDashboard({
  inbox,
  logs,
  health,
  loading,
  onRefresh,
  onNavigate,
}: AdminDashboardProps) {
  const unreadCount = inbox.filter((m) => !m.lido).length;
  const totalSent = logs.filter((l) => l.status === 'enviado').length;
  const totalErrors = logs.filter((l) => l.status === 'erro').length;

  const recentInbox = inbox.slice(0, 5);
  const recentLogs = logs.slice(0, 5);

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <p className="text-[11px] uppercase tracking-[0.25em] text-[#FFD700]">
            Painel de Controle
          </p>
          <h1 className="text-2xl font-bold tracking-wide mt-1">Visão Geral</h1>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-2 border border-zinc-800 bg-[#0A0A0A] px-4 py-2 text-xs uppercase tracking-widest hover:border-[#FFD700] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar Dados
        </button>
      </div>

      {/* 4 Cards de KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0A0A0A] border border-zinc-800 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-[#F5F5DC]/60">
            <span>Não Lidos (Inbox)</span>
            <Mail className="w-4 h-4 text-[#FFD700]" />
          </div>
          <p className="text-3xl font-bold text-[#F5F5DC]">{unreadCount}</p>
          <p className="text-[11px] text-[#F5F5DC]/50">De {inbox.length} recentes via IMAP</p>
        </div>

        <div className="bg-[#0A0A0A] border border-zinc-800 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-[#F5F5DC]/60">
            <span>Total Enviados</span>
            <CheckCircle2 className="w-4 h-4 text-[#FFD700]" />
          </div>
          <p className="text-3xl font-bold text-[#FFD700]">{totalSent}</p>
          <p className="text-[11px] text-[#F5F5DC]/50">Registrados em logs_emails_lunatika</p>
        </div>

        <div
          className={`bg-[#0A0A0A] border p-5 space-y-2 ${
            totalErrors > 0 ? 'border-[#D30000]' : 'border-zinc-800'
          }`}
        >
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-[#F5F5DC]/60">
            <span>Falhas de Envio</span>
            <AlertTriangle
              className={`w-4 h-4 ${totalErrors > 0 ? 'text-[#D30000]' : 'text-[#F5F5DC]/40'}`}
            />
          </div>
          <p className={`text-3xl font-bold ${totalErrors > 0 ? 'text-[#D30000]' : 'text-[#F5F5DC]'}`}>
            {totalErrors}
          </p>
          <p className="text-[11px] text-[#F5F5DC]/50">
            {totalErrors > 0 ? 'Verifique os detalhes em Logs' : 'Nenhuma falha registrada'}
          </p>
        </div>

        <div className="bg-[#0A0A0A] border border-zinc-800 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs uppercase tracking-wider text-[#F5F5DC]/60">
            <span>Saúde da Conexão</span>
            <Activity className={`w-4 h-4 ${health.online ? 'text-[#FFD700]' : 'text-[#D30000]'}`} />
          </div>
          <p className={`text-2xl font-bold ${health.online ? 'text-[#FFD700]' : 'text-[#D30000]'}`}>
            {health.online ? 'ONLINE' : 'OFFLINE'}
          </p>
          <p className="text-[11px] text-[#F5F5DC]/50">
            {health.online && health.latencyMs !== null
              ? `Latência: ${health.latencyMs} ms`
              : health.error || 'Sem resposta do backend'}
          </p>
        </div>
      </div>

      {/* Acesso Rápido */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#0A0A0A] border border-zinc-800 flex flex-col">
          <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-widest text-[#FFD700]">
              Últimos 5 E-mails Recebidos
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/admin/mail')}
              className="inline-flex items-center gap-1 text-[11px] uppercase tracking-wider text-[#F5F5DC]/70 hover:text-[#FFD700] cursor-pointer"
            >
              Abrir Webmail
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-zinc-800">
            {recentInbox.length === 0 ? (
              <p className="p-6 text-xs text-center text-[#F5F5DC]/50">
                {loading ? 'Sincronizando caixa de entrada...' : 'Nenhum e-mail recebido encontrado.'}
              </p>
            ) : (
              recentInbox.map((item) => (
                <button
                  key={item.uid}
                  type="button"
                  onClick={() => onNavigate('/admin/mail')}
                  className="w-full text-left p-4 hover:bg-black transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate flex items-center gap-2">
                      {!item.lido && <span className="w-2 h-2 bg-[#D30000] inline-block shrink-0" />}
                      {item.remetente}
                    </span>
                  </div>
                  <p className="text-sm text-[#F5F5DC] truncate mt-1">{item.assunto}</p>
                  <p className="text-xs text-[#F5F5DC]/50 truncate mt-0.5">{item.resumo}</p>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="bg-[#0A0A0A] border border-zinc-800 flex flex-col">
          <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-widest text-[#FFD700]">
              Últimos 5 Logs de Disparo
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/admin/logs')}
              className="inline-flex items-center gap-1 text-[11px] uppercase tracking-wider text-[#F5F5DC]/70 hover:text-[#FFD700] cursor-pointer"
            >
              Ver Todos
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-zinc-800">
            {recentLogs.length === 0 ? (
              <p className="p-6 text-xs text-center text-[#F5F5DC]/50">
                {loading ? 'Carregando logs...' : 'Nenhum disparo registrado ainda.'}
              </p>
            ) : (
              recentLogs.map((log) => (
                <button
                  key={log.id}
                  type="button"
                  onClick={() => onNavigate('/admin/logs')}
                  className="w-full text-left p-4 hover:bg-black transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono truncate text-[#F5F5DC]/85">
                      {log.destinatario}
                    </span>
                    <span
                      className={`text-[10px] uppercase font-bold px-1.5 py-0.5 ${
                        log.status === 'enviado'
                          ? 'bg-[#FFD700]/15 text-[#FFD700]'
                          : 'bg-[#D30000]/20 text-[#D30000]'
                      }`}
                    >
                      {log.status}
                    </span>
                  </div>
                  <p className="text-sm text-[#F5F5DC] truncate mt-1">{log.assunto}</p>
                  <p className="text-[11px] text-[#F5F5DC]/50 mt-0.5">
                    {log.tipo.toUpperCase()} •{' '}
                    {log.enviado_em ? new Date(log.enviado_em).toLocaleString('pt-BR') : '-'}
                  </p>
                </button>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
