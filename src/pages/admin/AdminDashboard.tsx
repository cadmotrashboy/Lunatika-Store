import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Banknote,
  Mail,
  Package,
  RefreshCw,
} from 'lucide-react';
import { formatBRL } from '../../data/products';
import type {
  BackendHealth,
  EmailLogItem,
  InboxItem,
  PedidoAdmin,
} from '../../services/mailApi';
import type { AdminRoute } from './AdminLayout';

interface AdminDashboardProps {
  pedidos: PedidoAdmin[];
  inbox: InboxItem[];
  logs: EmailLogItem[];
  health: BackendHealth;
  loading: boolean;
  onRefresh: () => void;
  onNavigate: (route: AdminRoute) => void;
}

function getAsaasBadge(status: PedidoAdmin['status_pedido']) {
  if (status === 'cancelado') {
    return {
      label: 'Cancelado',
      cls: 'bg-rose-950/60 border-rose-500/30 text-rose-300',
    };
  }
  if (status === 'aguardando_pagamento') {
    return {
      label: 'Pendente',
      cls: 'bg-amber-950/50 border-amber-500/30 text-amber-300',
    };
  }
  return {
    label: 'Pago',
    cls: 'bg-emerald-950/50 border-emerald-500/30 text-emerald-300',
  };
}

function getShippingBadge(pedido: PedidoAdmin) {
  if (pedido.status_pedido === 'cancelado') {
    return { label: 'Cancelado', cls: 'bg-white/5 border-white/10 text-[#A1A1AA]' };
  }
  if (pedido.status_pedido === 'entregue') {
    return { label: 'Entregue', cls: 'bg-emerald-950/50 border-emerald-500/30 text-emerald-300' };
  }
  if (pedido.status_pedido === 'enviado' || pedido.codigo_rastreio) {
    return { label: 'Postado', cls: 'bg-sky-950/50 border-sky-500/30 text-sky-300' };
  }
  if (pedido.status_pedido === 'em_producao') {
    return { label: 'Em produção', cls: 'bg-violet-950/50 border-violet-500/30 text-violet-300' };
  }
  return {
    label: 'Etiqueta pendente',
    cls: 'bg-[#1C1C26] border-white/10 text-[#A1A1AA]',
  };
}

export function AdminDashboard({
  pedidos,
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

  const paidStatuses = new Set(['pago', 'em_producao', 'enviado', 'entregue']);
  const totalRevenue = pedidos
    .filter((p) => paidStatuses.has(p.status_pedido))
    .reduce((acc, p) => acc + Number(p.valor_total || 0), 0);

  const pendingOrders = pedidos.filter(
    (p) =>
      p.status_pedido === 'aguardando_pagamento' ||
      p.status_pedido === 'pago' ||
      p.status_pedido === 'em_producao'
  ).length;

  const pendingNfe = pedidos.filter(
    (p) => paidStatuses.has(p.status_pedido) && p.nfe_status === 'pendente'
  ).length;

  const recentOrders = pedidos.slice(0, 5);
  const recentInbox = inbox.slice(0, 5);
  const recentLogs = logs.slice(0, 5);

  const showSkeleton = loading && pedidos.length === 0 && inbox.length === 0 && logs.length === 0;

  return (
    <div className="p-5 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-8">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="font-sans text-[11px] uppercase tracking-[0.26em] text-[#FFD700]">
            Painel Operacional
          </p>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] text-[#F4F4F6] mt-1">
            Visão Geral
          </h1>
          <p className="font-sans text-xs text-[#A1A1AA] mt-1">
            Acompanhe pedidos, pagamentos Asaas, etiquetas SuperFrete e comunicações em tempo real.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="min-h-[42px] inline-flex items-center gap-2 border border-white/10 bg-[#13131A] px-4 py-2 text-xs font-medium uppercase tracking-[0.16em] text-[#F4F4F6] transition-colors duration-200 hover:border-[#FFD700]/60 hover:bg-[#1C1C26] cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FFD700]"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#FFD700] ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {/* 4 Cards de KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {showSkeleton ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="bg-[#13131A] border border-white/10 p-5 space-y-3">
              <div className="h-3 w-28 bg-[#1C1C26] animate-pulse" />
              <div className="h-8 w-32 bg-[#1C1C26] animate-pulse" />
              <div className="h-2.5 w-40 bg-[#1C1C26]/70 animate-pulse" />
            </div>
          ))
        ) : (
          <>
            <button
              type="button"
              onClick={() => onNavigate('/admin/pedidos')}
              className="text-left bg-[#13131A] border border-white/10 p-5 space-y-2 transition-colors duration-200 hover:border-white/25 hover:bg-[#161620] cursor-pointer"
            >
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.16em] text-[#A1A1AA]">
                <span>Faturamento Pago</span>
                <Banknote className="w-4 h-4 text-[#FFD700]" />
              </div>
              <p className="tabular-nums text-2xl sm:text-3xl font-semibold text-[#F4F4F6]">
                {formatBRL(totalRevenue)}
              </p>
              <p className="tabular-nums text-xs text-[#A1A1AA]">
                {pedidos.length} pedido(s) registrados no total
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/admin/pedidos')}
              className="text-left bg-[#13131A] border border-white/10 p-5 space-y-2 transition-colors duration-200 hover:border-white/25 hover:bg-[#161620] cursor-pointer"
            >
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.16em] text-[#A1A1AA]">
                <span>Pedidos em Aberto</span>
                <Package className="w-4 h-4 text-[#FFD700]" />
              </div>
              <p className="tabular-nums text-2xl sm:text-3xl font-semibold text-[#FFD700]">
                {pendingOrders}
              </p>
              <p className="tabular-nums text-xs text-[#A1A1AA]">
                {pendingNfe > 0
                  ? `${pendingNfe} pago(s) aguardando NF-e`
                  : 'Nenhuma NF-e pendente em pedidos pagos'}
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/admin/mail')}
              className="text-left bg-[#13131A] border border-white/10 p-5 space-y-2 transition-colors duration-200 hover:border-white/25 hover:bg-[#161620] cursor-pointer"
            >
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.16em] text-[#A1A1AA]">
                <span>E-mails Não Lidos</span>
                <Mail className="w-4 h-4 text-[#F4F4F6]/80" />
              </div>
              <p className="tabular-nums text-2xl sm:text-3xl font-semibold text-[#F4F4F6]">
                {unreadCount}
              </p>
              <p className="tabular-nums text-xs text-[#A1A1AA]">
                De {inbox.length} mensagem(ns) recentes via IMAP
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/admin/logs')}
              className={`text-left bg-[#13131A] border p-5 space-y-2 transition-colors duration-200 hover:bg-[#161620] cursor-pointer ${
                totalErrors > 0 || !health.online
                  ? 'border-rose-500/45 hover:border-rose-400/70'
                  : 'border-white/10 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.16em] text-[#A1A1AA]">
                <span>Saúde & Disparos</span>
                {totalErrors > 0 || !health.online ? (
                  <AlertTriangle className="w-4 h-4 text-rose-400" />
                ) : (
                  <Activity className="w-4 h-4 text-emerald-400" />
                )}
              </div>
              <div className="flex items-baseline gap-2.5">
                <p
                  className={`text-2xl font-semibold ${
                    health.online ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {health.online ? 'Online' : 'Offline'}
                </p>
                {health.online && health.latencyMs !== null && (
                  <span className="tabular-nums text-xs text-[#A1A1AA]">{health.latencyMs} ms</span>
                )}
              </div>
              <p className="tabular-nums text-xs text-[#A1A1AA]">
                {totalSent} enviado(s) ·{' '}
                <span className={totalErrors > 0 ? 'text-rose-400 font-medium' : ''}>
                  {totalErrors} falha(s)
                </span>
              </p>
            </button>
          </>
        )}
      </div>

      {/* Últimos Pedidos */}
      <section className="bg-[#13131A] border border-white/10">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base tracking-[0.08em] text-[#F4F4F6]">
              Pedidos Recentes
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-0.5">
              Status de pagamento (Asaas) e expedição (SuperFrete)
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/admin/pedidos')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FFD700] hover:underline cursor-pointer"
          >
            Gerenciar pedidos
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          {showSkeleton ? (
            <div className="p-5 space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-10 bg-[#1C1C26] animate-pulse" />
              ))}
            </div>
          ) : recentOrders.length === 0 ? (
            <div className="p-8 text-center space-y-1">
              <p className="text-sm text-[#F4F4F6]">Nenhum pedido registrado ainda</p>
              <p className="text-xs text-[#A1A1AA]">
                Assim que um cliente finalizar o checkout na loja, o pedido aparecerá aqui.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/10 bg-[#181822] text-[11px] font-medium uppercase tracking-[0.14em] text-[#A1A1AA]">
                  <th className="py-3 px-5">Pedido</th>
                  <th className="py-3 px-4">Cliente</th>
                  <th className="py-3 px-4">Valor</th>
                  <th className="py-3 px-4">Pagamento</th>
                  <th className="py-3 px-4">Envio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {recentOrders.map((pedido) => {
                  const pay = getAsaasBadge(pedido.status_pedido);
                  const ship = getShippingBadge(pedido);
                  return (
                    <tr
                      key={pedido.id}
                      onClick={() => onNavigate('/admin/pedidos')}
                      className="hover:bg-[#1C1C26]/70 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-5 font-mono text-xs font-semibold text-[#FFD700] whitespace-nowrap">
                        {pedido.numero_pedido}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#F4F4F6]">
                        {pedido.nome_completo}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-xs font-medium text-[#F4F4F6] whitespace-nowrap">
                        {formatBRL(Number(pedido.valor_total || 0))}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border ${pay.cls}`}
                        >
                          {pay.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border ${ship.cls}`}
                        >
                          {ship.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Acesso Rápido: Inbox + Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-[#13131A] border border-white/10 flex flex-col">
          <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
            <h2 className="font-display text-base tracking-[0.08em] text-[#F4F4F6]">
              Últimos E-mails Recebidos
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/admin/mail')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#FFD700] hover:underline cursor-pointer"
            >
              Abrir webmail
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-white/8">
            {showSkeleton ? (
              <div className="p-5 space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-12 bg-[#1C1C26] animate-pulse" />
                ))}
              </div>
            ) : recentInbox.length === 0 ? (
              <div className="p-8 text-center space-y-1">
                <p className="text-sm text-[#F4F4F6]">Caixa de entrada silenciosa</p>
                <p className="text-xs text-[#A1A1AA]">
                  Nenhuma mensagem recebida no momento em marketing@lunatika.com.br.
                </p>
              </div>
            ) : (
              recentInbox.map((item) => (
                <button
                  key={item.uid}
                  type="button"
                  onClick={() => onNavigate('/admin/mail')}
                  className="w-full text-left px-5 py-3.5 hover:bg-[#1C1C26]/70 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#F4F4F6] truncate flex items-center gap-2">
                      {!item.lido && (
                        <span
                          aria-label="Não lido"
                          className="w-2 h-2 rounded-full bg-rose-500 inline-block shrink-0"
                        />
                      )}
                      {item.remetente}
                    </span>
                  </div>
                  <p className="text-sm text-[#F4F4F6]/90 truncate mt-1">{item.assunto}</p>
                  <p className="text-xs text-[#A1A1AA] truncate mt-0.5">{item.resumo}</p>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="bg-[#13131A] border border-white/10 flex flex-col">
          <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
            <h2 className="font-display text-base tracking-[0.08em] text-[#F4F4F6]">
              Últimos Disparos SMTP
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('/admin/logs')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#FFD700] hover:underline cursor-pointer"
            >
              Ver auditoria
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-white/8">
            {showSkeleton ? (
              <div className="p-5 space-y-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-12 bg-[#1C1C26] animate-pulse" />
                ))}
              </div>
            ) : recentLogs.length === 0 ? (
              <div className="p-8 text-center space-y-1">
                <p className="text-sm text-[#F4F4F6]">Nenhum disparo registrado</p>
                <p className="text-xs text-[#A1A1AA]">
                  E-mails transacionais e campanhas disparadas pela loja aparecerão aqui.
                </p>
              </div>
            ) : (
              recentLogs.map((log) => (
                <button
                  key={log.id}
                  type="button"
                  onClick={() => onNavigate('/admin/logs')}
                  className="w-full text-left px-5 py-3.5 hover:bg-[#1C1C26]/70 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono truncate text-[#F4F4F6]/90">
                      {log.destinatario}
                    </span>
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 border ${
                        log.status === 'enviado'
                          ? 'bg-emerald-950/50 border-emerald-500/30 text-emerald-300'
                          : 'bg-rose-950/60 border-rose-500/30 text-rose-300'
                      }`}
                    >
                      {log.status === 'enviado' ? 'Enviado' : 'Erro'}
                    </span>
                  </div>
                  <p className="text-sm text-[#F4F4F6]/90 truncate mt-1">{log.assunto}</p>
                  <p className="tabular-nums text-[11px] text-[#A1A1AA] mt-0.5">
                    {log.tipo === 'transacional' ? 'Transacional' : 'Marketing'} ·{' '}
                    {log.enviado_em ? new Date(log.enviado_em).toLocaleString('pt-BR') : '—'}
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
