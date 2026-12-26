import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Mail,
  RefreshCw,
  Search,
  X,
  XCircle,
} from 'lucide-react';
import type { EmailLogItem, PageMeta } from '../../services/mailApi';

interface AdminLogsProps {
  logs: EmailLogItem[];
  meta: PageMeta | null;
  loading: boolean;
  loadingMore: boolean;
  onLoadMore: () => Promise<void>;
  onRefresh: () => Promise<void>;
}

export function AdminLogs({ logs, meta, loading, loadingMore, onLoadMore, onRefresh }: AdminLogsProps) {
  const [tipoFilter, setTipoFilter] = useState<'all' | 'transacional' | 'marketing'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'enviado' | 'erro'>('all');
  const [search, setSearch] = useState('');
  const [selectedErrorLog, setSelectedErrorLog] = useState<EmailLogItem | null>(null);

  const summary = useMemo(() => {
    const enviados = logs.filter((l) => l.status === 'enviado').length;
    const erros = logs.filter((l) => l.status === 'erro').length;
    return { total: logs.length, enviados, erros };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (tipoFilter !== 'all' && log.tipo !== tipoFilter) return false;
      if (statusFilter !== 'all' && log.status !== statusFilter) return false;
      if (!q) return true;
      return (
        log.destinatario.toLowerCase().includes(q) ||
        log.assunto.toLowerCase().includes(q)
      );
    });
  }, [logs, tipoFilter, statusFilter, search]);

  const showSkeleton = loading && logs.length === 0;

  return (
    <div className="p-5 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="font-sans text-[11px] uppercase tracking-[0.26em] text-[#FFD700]">
            Auditoria SMTP
          </p>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] text-[#F4F4F6] mt-1">
            Logs de Envio
          </h1>
          <p className="font-sans text-xs text-[#A1A1AA] mt-1">
            Histórico de e-mails transacionais e campanhas disparados pela loja.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          className="min-h-[42px] inline-flex items-center gap-2 border border-white/10 bg-[#13131A] px-4 py-2 text-xs font-medium uppercase tracking-[0.16em] text-[#F4F4F6] hover:border-[#FFD700]/60 hover:bg-[#1C1C26] transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#FFD700] ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {/* Resumo Compacto */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-[#13131A] border border-white/10 px-4 py-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA]">
            <span>Total</span>
            <Mail className="w-3.5 h-3.5 text-[#A1A1AA]" />
          </div>
          <p className="tabular-nums text-lg sm:text-xl font-semibold text-[#F4F4F6]">
            {summary.total}
          </p>
        </div>
        <div className="bg-[#13131A] border border-white/10 px-4 py-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA]">
            <span>Enviados</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <p className="tabular-nums text-lg sm:text-xl font-semibold text-emerald-300">
            {summary.enviados}
          </p>
        </div>
        <div
          className={`bg-[#13131A] border px-4 py-3.5 space-y-1 ${
            summary.erros > 0 ? 'border-rose-500/40' : 'border-white/10'
          }`}
        >
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA]">
            <span>Falhas</span>
            <XCircle
              className={`w-3.5 h-3.5 ${summary.erros > 0 ? 'text-rose-400' : 'text-[#A1A1AA]'}`}
            />
          </div>
          <p
            className={`tabular-nums text-lg sm:text-xl font-semibold ${
              summary.erros > 0 ? 'text-rose-300' : 'text-[#F4F4F6]'
            }`}
          >
            {summary.erros}
          </p>
        </div>
      </div>

      {/* Filtros */}
      <div className="bg-[#13131A] border border-white/10 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por destinatário ou assunto…"
            className="w-full min-h-[42px] bg-[#0A0A0D] border border-white/10 pl-10 pr-3 py-2 text-xs text-[#F4F4F6] placeholder:text-[#A1A1AA]/70 focus:outline-none focus:border-[#FFD700]"
          />
        </div>

        <select
          aria-label="Filtrar por tipo de e-mail"
          value={tipoFilter}
          onChange={(e) => setTipoFilter(e.target.value as 'all' | 'transacional' | 'marketing')}
          className="min-h-[42px] bg-[#0A0A0D] border border-white/10 px-3 py-2 text-xs text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
        >
          <option value="all">Todos os tipos</option>
          <option value="transacional">Transacional</option>
          <option value="marketing">Marketing</option>
        </select>

        <select
          aria-label="Filtrar por status de envio"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'enviado' | 'erro')}
          className="min-h-[42px] bg-[#0A0A0D] border border-white/10 px-3 py-2 text-xs text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
        >
          <option value="all">Todos os status</option>
          <option value="enviado">Enviado</option>
          <option value="erro">Erro</option>
        </select>
      </div>

      {/* Tabela */}
      <div className="bg-[#13131A] border border-white/10 overflow-x-auto">
        {showSkeleton ? (
          <div className="p-5 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-11 bg-[#1C1C26] animate-pulse" />
            ))}
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/10 bg-[#181822] text-[11px] font-medium uppercase tracking-[0.14em] text-[#A1A1AA]">
                <th className="py-3.5 px-4">Data / Hora</th>
                <th className="py-3.5 px-4">Destinatário</th>
                <th className="py-3.5 px-4">Assunto</th>
                <th className="py-3.5 px-4">Tipo</th>
                <th className="py-3.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 px-4 text-center">
                    <p className="text-sm text-[#F4F4F6]">Nenhum log encontrado</p>
                    <p className="text-xs text-[#A1A1AA] mt-1">
                      Ajuste os filtros ou aguarde novos disparos automáticos ou manuais.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const isError = log.status === 'erro';
                  return (
                    <tr
                      key={log.id}
                      onClick={() => isError && setSelectedErrorLog(log)}
                      className={`hover:bg-[#1C1C26]/70 transition-colors ${
                        isError ? 'cursor-pointer' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 tabular-nums text-xs text-[#A1A1AA] whitespace-nowrap">
                        {log.enviado_em ? new Date(log.enviado_em).toLocaleString('pt-BR') : '—'}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs text-[#F4F4F6]">
                        {log.destinatario}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#F4F4F6]/90">{log.assunto}</td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center px-2 py-0.5 text-[11px] border border-white/10 bg-[#0A0A0D] text-[#A1A1AA]">
                          {log.tipo === 'transacional' ? 'Transacional' : 'Marketing'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        {log.status === 'enviado' ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium border bg-emerald-950/50 border-emerald-500/30 text-emerald-300">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Enviado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium border bg-rose-950/60 border-rose-500/35 text-rose-300 underline decoration-dotted">
                            <XCircle className="w-3.5 h-3.5" />
                            Erro (ver detalhe)
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        )}
        <div className="flex flex-col items-center gap-2 py-5 border-t border-white/10">
            <p className="tabular-nums text-[11px] text-[#A1A1AA]">
              Mostrando {logs.length} de {meta?.total ?? logs.length}
            </p>
            {meta && logs.length < meta.total && (
              <button
                type="button"
                onClick={() => void onLoadMore()}
                disabled={loadingMore}
                className="min-h-[40px] border border-white/10 bg-[#0A0A0D] px-4 py-2 text-xs font-medium uppercase tracking-[0.14em] text-[#F4F4F6] hover:border-[#FFD700]/60 transition-colors cursor-pointer disabled:opacity-50"
              >
                {loadingMore ? 'Carregando…' : 'Carregar mais envios'}
              </button>
            )}
          </div>
      </div>

      {/* Modal de Diagnóstico de Erro */}
      {selectedErrorLog && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-[#13131A] border border-rose-500/45 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-rose-400">
                <AlertCircle className="w-5 h-5" />
                <h3 className="font-display text-sm tracking-[0.08em] text-[#F4F4F6]">
                  Diagnóstico do Erro
                </h3>
              </div>
              <button
                type="button"
                aria-label="Fechar diagnóstico"
                onClick={() => setSelectedErrorLog(null)}
                className="p-1 text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs space-y-1.5 text-[#A1A1AA]">
              <p>
                <strong className="text-[#F4F4F6]">Destinatário:</strong>{' '}
                {selectedErrorLog.destinatario}
              </p>
              <p>
                <strong className="text-[#F4F4F6]">Assunto:</strong> {selectedErrorLog.assunto}
              </p>
              <p className="tabular-nums">
                <strong className="text-[#F4F4F6]">Data:</strong>{' '}
                {selectedErrorLog.enviado_em
                  ? new Date(selectedErrorLog.enviado_em).toLocaleString('pt-BR')
                  : '—'}
              </p>
            </div>

            <div className="bg-[#0A0A0D] border border-rose-500/35 p-4 font-mono text-xs text-rose-300 whitespace-pre-wrap break-words max-h-60 overflow-y-auto">
              {selectedErrorLog.erro_detalhe || 'Nenhum detalhe técnico retornado pelo servidor.'}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedErrorLog(null)}
                className="min-h-[40px] px-5 py-2 text-xs uppercase tracking-[0.16em] bg-[#FFD700] text-[#0A0A0D] font-bold hover:bg-[#F5F5DC] transition-colors cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
