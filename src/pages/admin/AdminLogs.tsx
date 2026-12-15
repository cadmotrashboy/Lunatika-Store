import { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, Search, X, XCircle } from 'lucide-react';
import type { EmailLogItem } from '../../services/mailApi';

interface AdminLogsProps {
  logs: EmailLogItem[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}

export function AdminLogs({ logs, loading, onRefresh }: AdminLogsProps) {
  const [tipoFilter, setTipoFilter] = useState<'all' | 'transacional' | 'marketing'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'enviado' | 'erro'>('all');
  const [search, setSearch] = useState('');
  const [selectedErrorLog, setSelectedErrorLog] = useState<EmailLogItem | null>(null);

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

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <p className="text-[11px] uppercase tracking-[0.25em] text-[#FFD700]">Auditoria</p>
          <h1 className="text-2xl font-bold tracking-wide mt-1">Logs de Envio</h1>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          className="inline-flex items-center gap-2 border border-zinc-800 bg-[#0A0A0A] px-4 py-2 text-xs uppercase tracking-widest hover:border-[#FFD700] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {/* Filtros */}
      <div className="bg-[#0A0A0A] border border-zinc-800 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#F5F5DC]/50 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por destinatário ou assunto..."
            className="w-full bg-black border border-zinc-800 pl-9 pr-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
          />
        </div>

        <select
          value={tipoFilter}
          onChange={(e) => setTipoFilter(e.target.value as 'all' | 'transacional' | 'marketing')}
          className="bg-black border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
        >
          <option value="all">Todos os Tipos</option>
          <option value="transacional">Transacional</option>
          <option value="marketing">Marketing</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'enviado' | 'erro')}
          className="bg-black border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
        >
          <option value="all">Todos os Status</option>
          <option value="enviado">Enviado</option>
          <option value="erro">Erro</option>
        </select>
      </div>

      {/* Tabela */}
      <div className="bg-[#0A0A0A] border border-zinc-800 overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-zinc-800 text-[11px] uppercase tracking-wider text-[#FFD700]">
              <th className="py-3 px-4">Data / Hora</th>
              <th className="py-3 px-4">Destinatário</th>
              <th className="py-3 px-4">Assunto</th>
              <th className="py-3 px-4">Tipo</th>
              <th className="py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {filteredLogs.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-xs text-[#F5F5DC]/50">
                  {loading ? 'Carregando logs...' : 'Nenhum registro encontrado com esses filtros.'}
                </td>
              </tr>
            ) : (
              filteredLogs.map((log) => {
                const isError = log.status === 'erro';
                return (
                  <tr
                    key={log.id}
                    onClick={() => isError && setSelectedErrorLog(log)}
                    className={`hover:bg-black/70 transition-colors ${
                      isError ? 'cursor-pointer' : ''
                    }`}
                  >
                    <td className="py-3 px-4 text-xs text-[#F5F5DC]/70 whitespace-nowrap">
                      {log.enviado_em ? new Date(log.enviado_em).toLocaleString('pt-BR') : '-'}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs">{log.destinatario}</td>
                    <td className="py-3 px-4">{log.assunto}</td>
                    <td className="py-3 px-4">
                      <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 border border-zinc-700 text-[#F5F5DC]/80">
                        {log.tipo}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {log.status === 'enviado' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 text-xs font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          enviado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#D30000] text-xs font-semibold underline decoration-dotted">
                          <XCircle className="w-3.5 h-3.5" />
                          erro (ver detalhe)
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modal de Diagnóstico de Erro */}
      {selectedErrorLog && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-[#0A0A0A] border border-[#D30000] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <div className="flex items-center gap-2 text-[#D30000]">
                <AlertCircle className="w-5 h-5" />
                <h3 className="text-sm font-bold uppercase tracking-wider">Diagnóstico do Erro</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedErrorLog(null)}
                className="text-[#F5F5DC]/60 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="text-xs space-y-1.5 text-[#F5F5DC]/80">
              <p>
                <strong>Destinatário:</strong> {selectedErrorLog.destinatario}
              </p>
              <p>
                <strong>Assunto:</strong> {selectedErrorLog.assunto}
              </p>
              <p>
                <strong>Data:</strong>{' '}
                {selectedErrorLog.enviado_em
                  ? new Date(selectedErrorLog.enviado_em).toLocaleString('pt-BR')
                  : '-'}
              </p>
            </div>

            <div className="bg-black border border-[#D30000]/60 p-4 font-mono text-xs text-[#FF6B6B] whitespace-pre-wrap break-words max-h-60 overflow-y-auto">
              {selectedErrorLog.erro_detalhe || 'Nenhum detalhe técnico retornado pelo servidor.'}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedErrorLog(null)}
                className="px-4 py-2 text-xs uppercase tracking-widest bg-[#FFD700] text-black font-bold cursor-pointer"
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
