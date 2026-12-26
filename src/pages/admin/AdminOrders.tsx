import { useMemo, useState } from 'react';
import {
  Banknote,
  Clock,
  Copy,
  Eye,
  FileSpreadsheet,
  Package,
  RefreshCw,
  Save,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { formatBRL } from '../../data/products';
import {
  updateAdminPedido,
  type NfeStatus,
  type PageMeta,
  type PedidoAdmin,
  type PedidoStatus,
} from '../../services/mailApi';
import { formatCpfCnpj, maskCEP, maskPhone } from '../../utils/brValidation';

interface AdminOrdersProps {
  token: string;
  pedidos: PedidoAdmin[];
  meta: PageMeta | null;
  loading: boolean;
  loadingMore: boolean;
  onLoadMore: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onPedidoUpdated: (updated: PedidoAdmin) => void;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

function getPaymentBadge(status: PedidoStatus) {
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

function getLogisticsBadge(pedido: PedidoAdmin) {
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

const NFE_LABELS: Record<NfeStatus, { label: string; badgeClass: string }> = {
  pendente: { label: 'Pendente', badgeClass: 'bg-[#1C1C26] border-white/10 text-[#A1A1AA]' },
  emitida: {
    label: 'Emitida',
    badgeClass: 'bg-emerald-950/50 border-emerald-500/30 text-emerald-300',
  },
  cancelada: {
    label: 'Cancelada',
    badgeClass: 'bg-rose-950/60 border-rose-500/30 text-rose-300',
  },
};

export function AdminOrders({
  token,
  pedidos,
  meta,
  loading,
  loadingMore,
  onLoadMore,
  onRefresh,
  onPedidoUpdated,
  onNotify,
}: AdminOrdersProps) {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [nfeFilter, setNfeFilter] = useState<string>('all');
  const [search, setSearch] = useState('');

  const [selected, setSelected] = useState<PedidoAdmin | null>(null);

  // Campos editáveis do Drawer de Detalhes
  const [editStatus, setEditStatus] = useState<PedidoStatus>('aguardando_pagamento');
  const [editRastreio, setEditRastreio] = useState('');
  const [editLinkRastreio, setEditLinkRastreio] = useState('');
  const [editNfeStatus, setEditNfeStatus] = useState<NfeStatus>('pendente');
  const [editNfeNumero, setEditNfeNumero] = useState('');
  const [editNfeChave, setEditNfeChave] = useState('');
  const [editNfePdf, setEditNfePdf] = useState('');
  const [editNfeXml, setEditNfeXml] = useState('');
  const [saving, setSaving] = useState(false);

  const openDetails = (pedido: PedidoAdmin) => {
    setSelected(pedido);
    setEditStatus(pedido.status_pedido);
    setEditRastreio(pedido.codigo_rastreio || '');
    setEditLinkRastreio(pedido.link_rastreio || '');
    setEditNfeStatus(pedido.nfe_status);
    setEditNfeNumero(pedido.nfe_numero || '');
    setEditNfeChave(pedido.nfe_chave_acesso || '');
    setEditNfePdf(pedido.nfe_pdf_url || '');
    setEditNfeXml(pedido.nfe_xml_url || '');
  };

  const summary = useMemo(() => {
    const paidSet = new Set<PedidoStatus>(['pago', 'em_producao', 'enviado', 'entregue']);
    return {
      faturamento: pedidos
        .filter((p) => paidSet.has(p.status_pedido))
        .reduce((acc, p) => acc + Number(p.valor_total || 0), 0),
      aguardando: pedidos.filter((p) => p.status_pedido === 'aguardando_pagamento').length,
      paraEnvio: pedidos.filter(
        (p) => p.status_pedido === 'pago' || p.status_pedido === 'em_producao'
      ).length,
      nfePendente: pedidos.filter(
        (p) => paidSet.has(p.status_pedido) && p.nfe_status === 'pendente'
      ).length,
    };
  }, [pedidos]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pedidos.filter((p) => {
      if (statusFilter !== 'all' && p.status_pedido !== statusFilter) return false;
      if (nfeFilter !== 'all' && p.nfe_status !== nfeFilter) return false;
      if (!q) return true;
      return (
        p.numero_pedido.toLowerCase().includes(q) ||
        p.nome_completo.toLowerCase().includes(q) ||
        p.cpf_cnpj.includes(q.replace(/\D/g, '') || q) ||
        p.email.toLowerCase().includes(q)
      );
    });
  }, [pedidos, statusFilter, nfeFilter, search]);

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      const updated = await updateAdminPedido(token, selected.id, {
        status_pedido: editStatus,
        codigo_rastreio: editRastreio,
        link_rastreio: editLinkRastreio,
        nfe_status: editNfeStatus,
        nfe_numero: editNfeNumero,
        nfe_chave_acesso: editNfeChave,
        nfe_pdf_url: editNfePdf,
        nfe_xml_url: editNfeXml,
      });
      onPedidoUpdated(updated);
      setSelected(updated);
      onNotify('ok', `Pedido ${updated.numero_pedido} atualizado com sucesso.`);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Erro ao atualizar pedido.');
    } finally {
      setSaving(false);
    }
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify('ok', `${label} copiado para a área de transferência.`);
    } catch {
      onNotify('err', `Não foi possível copiar ${label}.`);
    }
  };

  const buildNfeSummary = (p: PedidoAdmin) => {
    const itensLines = (p.itens || [])
      .map(
        (i, idx) =>
          `  ${idx + 1}. ${i.nome}${i.variacao ? ` (${i.variacao})` : ''} | Qtd: ${i.quantidade} | Unit: R$ ${Number(i.preco_unitario).toFixed(2)} | NCM: ${i.ncm || '61091000'} | CFOP: ${i.cfop || '5102'}`
      )
      .join('\n');

    return [
      `=== DADOS FISCAIS NF-e — ${p.numero_pedido} ===`,
      `Tipo: ${p.tipo_pessoa}`,
      `Nome / Razão Social: ${p.nome_completo}`,
      `CPF / CNPJ: ${formatCpfCnpj(p.cpf_cnpj)} (${p.cpf_cnpj})`,
      `Inscrição Estadual: ${p.inscricao_estadual || 'ISENTO'}`,
      `E-mail: ${p.email}`,
      `Telefone: ${maskPhone(p.telefone)}`,
      `Endereço: ${p.logradouro}, ${p.numero}${p.complemento ? ` - ${p.complemento}` : ''}`,
      `Bairro: ${p.bairro} | Cidade/UF: ${p.cidade}/${p.uf}`,
      `CEP: ${maskCEP(p.cep)} | Código IBGE: ${p.codigo_ibge || 'N/I'}`,
      `Frete: R$ ${Number(p.valor_frete).toFixed(2)} (${p.transportadora || 'N/I'})`,
      `Desconto: R$ ${Number(p.desconto).toFixed(2)}`,
      `Valor Total: R$ ${Number(p.valor_total).toFixed(2)}`,
      `Itens:`,
      itensLines || '  (sem itens detalhados)',
    ].join('\n');
  };

  const buildShippingAddress = (p: PedidoAdmin) =>
    [
      p.nome_completo,
      `${p.logradouro}, ${p.numero}${p.complemento ? ` - ${p.complemento}` : ''}`,
      `${p.bairro} — ${p.cidade}/${p.uf}`,
      `CEP: ${maskCEP(p.cep)}`,
      `WhatsApp: ${maskPhone(p.telefone)}`,
    ].join('\n');

  const showSkeleton = loading && pedidos.length === 0;

  return (
    <div className="p-5 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <p className="font-sans text-[11px] uppercase tracking-[0.26em] text-[#FFD700]">
            E-commerce & Fiscal
          </p>
          <h1 className="font-display text-2xl sm:text-3xl tracking-[0.06em] text-[#F4F4F6] mt-1">
            Pedidos & NF-e
          </h1>
          <p className="font-sans text-xs text-[#A1A1AA] mt-1">
            Clique em qualquer pedido para abrir os dados fiscais, copiar endereço ou atualizar o rastreio.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          className="min-h-[42px] inline-flex items-center gap-2 border border-white/10 bg-[#13131A] px-4 py-2 text-xs font-medium uppercase tracking-[0.16em] text-[#F4F4F6] transition-colors duration-200 hover:border-[#FFD700]/60 hover:bg-[#1C1C26] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#FFD700] ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {/* Cards Compactos de Resumo */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-[#13131A] border border-white/10 px-4 py-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA]">
            <span>Faturamento</span>
            <Banknote className="w-3.5 h-3.5 text-[#FFD700]" />
          </div>
          <p className="tabular-nums text-lg sm:text-xl font-semibold text-[#F4F4F6]">
            {formatBRL(summary.faturamento)}
          </p>
        </div>

        <div className="bg-[#13131A] border border-white/10 px-4 py-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA]">
            <span>Aguard. Pagamento</span>
            <Clock className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <p className="tabular-nums text-lg sm:text-xl font-semibold text-amber-300">
            {summary.aguardando}
          </p>
        </div>

        <div className="bg-[#13131A] border border-white/10 px-4 py-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA]">
            <span>Fila de Envio</span>
            <Truck className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <p className="tabular-nums text-lg sm:text-xl font-semibold text-[#FFD700]">
            {summary.paraEnvio}
          </p>
        </div>

        <div className="bg-[#13131A] border border-white/10 px-4 py-3.5 space-y-1">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA]">
            <span>NF-e Pendente</span>
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#A1A1AA]" />
          </div>
          <p className="tabular-nums text-lg sm:text-xl font-semibold text-[#F4F4F6]">
            {summary.nfePendente}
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
            placeholder="Buscar por número, cliente, CPF/CNPJ ou e-mail…"
            className="w-full min-h-[42px] bg-[#0A0A0D] border border-white/10 pl-10 pr-3 py-2 text-xs text-[#F4F4F6] placeholder:text-[#A1A1AA]/70 focus:outline-none focus:border-[#FFD700]"
          />
        </div>

        <select
          aria-label="Filtrar por status do pedido"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[42px] bg-[#0A0A0D] border border-white/10 px-3 py-2 text-xs text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
        >
          <option value="all">Todos os status</option>
          <option value="aguardando_pagamento">Aguardando pagamento</option>
          <option value="pago">Pago</option>
          <option value="em_producao">Em produção</option>
          <option value="enviado">Enviado</option>
          <option value="entregue">Entregue</option>
          <option value="cancelado">Cancelado</option>
        </select>

        <select
          aria-label="Filtrar por status da NF-e"
          value={nfeFilter}
          onChange={(e) => setNfeFilter(e.target.value)}
          className="min-h-[42px] bg-[#0A0A0D] border border-white/10 px-3 py-2 text-xs text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
        >
          <option value="all">NF-e: Todos</option>
          <option value="pendente">NF-e pendente</option>
          <option value="emitida">NF-e emitida</option>
          <option value="cancelada">NF-e cancelada</option>
        </select>
      </div>

      {/* Tabela de Pedidos */}
      <div className="bg-[#13131A] border border-white/10 overflow-x-auto">
        {showSkeleton ? (
          <div className="p-5 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-12 bg-[#1C1C26] animate-pulse" />
            ))}
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/10 bg-[#181822] text-[11px] font-medium uppercase tracking-[0.14em] text-[#A1A1AA]">
                <th className="py-3.5 px-4">Pedido</th>
                <th className="py-3.5 px-4">Cliente</th>
                <th className="py-3.5 px-4">Total</th>
                <th className="py-3.5 px-4">Asaas</th>
                <th className="py-3.5 px-4">Envio</th>
                <th className="py-3.5 px-4">NF-e</th>
                <th className="py-3.5 px-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/8">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center">
                    <p className="text-sm text-[#F4F4F6]">Nenhum pedido encontrado</p>
                    <p className="text-xs text-[#A1A1AA] mt-1">
                      Tente limpar os filtros ou aguarde novas vendas na vitrine.
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const pay = getPaymentBadge(p.status_pedido);
                  const ship = getLogisticsBadge(p);
                  const nfe = NFE_LABELS[p.nfe_status] || NFE_LABELS.pendente;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => openDetails(p)}
                      className="hover:bg-[#1C1C26]/70 cursor-pointer transition-colors duration-150"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <p className="font-mono text-xs font-semibold text-[#FFD700]">
                          {p.numero_pedido}
                        </p>
                        <p className="tabular-nums text-[11px] text-[#A1A1AA] mt-0.5">
                          {p.criado_em ? new Date(p.criado_em).toLocaleDateString('pt-BR') : '—'}
                        </p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-xs font-medium text-[#F4F4F6]">{p.nome_completo}</p>
                        <p className="tabular-nums font-mono text-[11px] text-[#A1A1AA] mt-0.5">
                          {formatCpfCnpj(p.cpf_cnpj)}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 tabular-nums font-semibold text-xs text-[#F4F4F6] whitespace-nowrap">
                        {formatBRL(Number(p.valor_total || 0))}
                        <span className="block font-normal text-[10px] text-[#A1A1AA]">
                          {p.metodo_pagamento === 'PIX' ? 'PIX' : 'Cartão'}
                        </span>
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
                        {p.codigo_rastreio && (
                          <span className="block font-mono text-[10px] text-[#A1A1AA] mt-1">
                            {p.codigo_rastreio}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[11px] font-medium border ${nfe.badgeClass}`}
                        >
                          {nfe.label}
                        </span>
                      </td>
                      <td
                        className="py-3.5 px-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            title="Copiar endereço de entrega"
                            aria-label={`Copiar endereço do pedido ${p.numero_pedido}`}
                            onClick={() => void copyText(buildShippingAddress(p), 'Endereço')}
                            className="p-2 border border-white/10 bg-[#0A0A0D] text-[#A1A1AA] hover:text-[#F4F4F6] hover:border-white/25 cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Abrir detalhes e NF-e"
                            aria-label={`Ver detalhes do pedido ${p.numero_pedido}`}
                            onClick={() => openDetails(p)}
                            className="p-2 border border-white/10 bg-[#0A0A0D] text-[#FFD700] hover:border-[#FFD700]/60 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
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
              Mostrando {pedidos.length} de {meta?.total ?? pedidos.length}
            </p>
            {meta && pedidos.length < meta.total && (
              <button
                type="button"
                onClick={() => void onLoadMore()}
                disabled={loadingMore}
                className="min-h-[40px] border border-white/10 bg-[#0A0A0D] px-4 py-2 text-xs font-medium uppercase tracking-[0.14em] text-[#F4F4F6] hover:border-[#FFD700]/60 transition-colors cursor-pointer disabled:opacity-50"
              >
                {loadingMore ? 'Carregando…' : 'Carregar mais pedidos'}
              </button>
            )}
          </div>
      </div>

      {/* Drawer Lateral Slide-over de Detalhes do Pedido */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex justify-end">
          <button
            type="button"
            aria-label="Fechar painel lateral"
            onClick={() => setSelected(null)}
            className="flex-1 cursor-pointer"
          />
          <div className="w-full max-w-2xl bg-[#111118] border-l border-white/10 h-full overflow-y-auto flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-white/10 bg-[#0D0D13] flex items-center justify-between sticky top-0 z-10">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-[#1C1C26] border border-white/10 flex items-center justify-center">
                  <Package className="w-4 h-4 text-[#FFD700]" />
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.22em] text-[#A1A1AA]">
                    Detalhes do Pedido
                  </p>
                  <h2 className="font-display text-lg tracking-[0.06em] text-[#F4F4F6]">
                    {selected.numero_pedido}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                aria-label="Fechar detalhes do pedido"
                onClick={() => setSelected(null)}
                className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F6] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDetails} className="p-6 space-y-6">
              {/* Bloco 1: Dados Fiscais (NF-e) */}
              <section className="border border-white/10 bg-[#13131A] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <h3 className="font-display text-sm tracking-[0.1em] text-[#F4F4F6] inline-flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-[#FFD700]" />
                    Dados Fiscais (NF-e)
                  </h3>
                  <button
                    type="button"
                    onClick={() => void copyText(buildNfeSummary(selected), 'Dados para NF-e')}
                    className="inline-flex items-center gap-1.5 bg-[#FFD700] text-[#0A0A0D] font-bold text-[11px] uppercase tracking-[0.14em] px-3 py-2 hover:bg-[#F5F5DC] transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar p/ NF-e
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[#A1A1AA] block">
                      Nome / Razão Social ({selected.tipo_pessoa})
                    </span>
                    <strong className="text-[#F4F4F6] font-medium">{selected.nome_completo}</strong>
                  </div>
                  <div>
                    <span className="text-[#A1A1AA] block">CPF / CNPJ</span>
                    <strong className="tabular-nums font-mono text-[#FFD700]">
                      {formatCpfCnpj(selected.cpf_cnpj)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#A1A1AA] block">Inscrição Estadual</span>
                    <span>{selected.inscricao_estadual || 'ISENTO'}</span>
                  </div>
                  <div>
                    <span className="text-[#A1A1AA] block">Código IBGE</span>
                    <span className="tabular-nums font-mono">
                      {selected.codigo_ibge || 'Não informado'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#A1A1AA] block">E-mail</span>
                    <span className="break-all">{selected.email}</span>
                  </div>
                  <div>
                    <span className="text-[#A1A1AA] block">WhatsApp</span>
                    <span className="tabular-nums">{maskPhone(selected.telefone)}</span>
                  </div>
                </div>

                {/* Itens com NCM/CFOP */}
                <div className="border-t border-white/10 pt-3">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-[#A1A1AA] mb-2">
                    Itens do Pedido
                  </p>
                  <div className="space-y-2 text-xs">
                    {(selected.itens || []).length === 0 ? (
                      <p className="text-[#A1A1AA]">Sem itens detalhados.</p>
                    ) : (
                      selected.itens.map((item, idx) => (
                        <div
                          key={`${item.produto_id}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-2 bg-[#0A0A0D] border border-white/8 px-3.5 py-2.5"
                        >
                          <div>
                            <p className="font-medium text-[#F4F4F6]">
                              <span className="tabular-nums">{item.quantidade}×</span> {item.nome}
                            </p>
                            <p className="tabular-nums text-[11px] font-mono text-[#A1A1AA] mt-0.5">
                              NCM {item.ncm || '61091000'} · CFOP {item.cfop || '5102'} ·{' '}
                              {item.peso_kg ?? 0.3} kg
                            </p>
                          </div>
                          <span className="tabular-nums font-semibold text-[#FFD700]">
                            {formatBRL(item.preco_unitario * item.quantidade)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs border-t border-white/10 pt-2.5 text-[#A1A1AA] tabular-nums">
                    <span>Subtotal: {formatBRL(Number(selected.subtotal || 0))}</span>
                    <span>Frete: {formatBRL(Number(selected.valor_frete || 0))}</span>
                    <strong className="text-[#FFD700] font-semibold">
                      Total: {formatBRL(Number(selected.valor_total || 0))}
                    </strong>
                  </div>
                </div>

                {/* Campos NF-e */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/10">
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.12em] mb-1.5 text-[#A1A1AA]">
                      Status NF-e
                    </label>
                    <select
                      value={editNfeStatus}
                      onChange={(e) => setEditNfeStatus(e.target.value as NfeStatus)}
                      className="w-full min-h-[40px] bg-[#0A0A0D] border border-white/10 px-3 py-2 text-xs text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
                    >
                      <option value="pendente">Pendente</option>
                      <option value="emitida">Emitida</option>
                      <option value="cancelada">Cancelada</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.12em] mb-1.5 text-[#A1A1AA]">
                      Número da NF-e
                    </label>
                    <input
                      type="text"
                      value={editNfeNumero}
                      onChange={(e) => setEditNfeNumero(e.target.value)}
                      placeholder="Ex.: 000124"
                      className="w-full min-h-[40px] tabular-nums bg-[#0A0A0D] border border-white/10 px-3 py-2 text-xs text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] uppercase tracking-[0.12em] mb-1.5 text-[#A1A1AA]">
                      Chave de Acesso (44 dígitos)
                    </label>
                    <input
                      type="text"
                      value={editNfeChave}
                      onChange={(e) => setEditNfeChave(e.target.value)}
                      placeholder="Chave numérica da NF-e"
                      className="w-full min-h-[40px] tabular-nums bg-[#0A0A0D] border border-white/10 px-3 py-2 text-xs font-mono text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.12em] mb-1.5 text-[#A1A1AA]">
                      URL DANFE (PDF)
                    </label>
                    <input
                      type="url"
                      value={editNfePdf}
                      onChange={(e) => setEditNfePdf(e.target.value)}
                      placeholder="https://…"
                      className="w-full min-h-[40px] bg-[#0A0A0D] border border-white/10 px-3 py-2 text-xs text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.12em] mb-1.5 text-[#A1A1AA]">
                      URL XML
                    </label>
                    <input
                      type="url"
                      value={editNfeXml}
                      onChange={(e) => setEditNfeXml(e.target.value)}
                      placeholder="https://…"
                      className="w-full min-h-[40px] bg-[#0A0A0D] border border-white/10 px-3 py-2 text-xs text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
                    />
                  </div>
                </div>
              </section>

              {/* Bloco 2: Entrega & Rastreio */}
              <section className="border border-white/10 bg-[#13131A] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                  <h3 className="font-display text-sm tracking-[0.1em] text-[#F4F4F6] inline-flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#FFD700]" />
                    Entrega & Logística (SuperFrete)
                  </h3>
                  <button
                    type="button"
                    onClick={() => void copyText(buildShippingAddress(selected), 'Endereço')}
                    className="inline-flex items-center gap-1.5 border border-white/15 bg-[#1C1C26] text-[#F4F4F6] hover:border-[#FFD700] text-[11px] uppercase tracking-[0.14em] px-3 py-2 transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar Endereço
                  </button>
                </div>

                <div className="text-xs space-y-1 bg-[#0A0A0D] border border-white/8 p-3.5">
                  <p className="font-medium text-[#F4F4F6]">
                    {selected.logradouro}, {selected.numero}
                    {selected.complemento ? ` — ${selected.complemento}` : ''}
                  </p>
                  <p className="text-[#A1A1AA] tabular-nums">
                    {selected.bairro} · {selected.cidade}/{selected.uf} · CEP{' '}
                    {maskCEP(selected.cep)}
                  </p>
                  <p className="text-[#A1A1AA] tabular-nums">
                    Transportadora: {selected.transportadora || 'A definir'}
                    {selected.prazo_entrega_dias
                      ? ` (${selected.prazo_entrega_dias} dias úteis)`
                      : ''}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] uppercase tracking-[0.12em] mb-1.5 text-[#A1A1AA]">
                      Status do Pedido
                    </label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as PedidoStatus)}
                      className="w-full min-h-[40px] bg-[#0A0A0D] border border-white/10 px-3 py-2 text-xs text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
                    >
                      <option value="aguardando_pagamento">Aguardando Pagamento</option>
                      <option value="pago">Pago</option>
                      <option value="em_producao">Em Produção</option>
                      <option value="enviado">Enviado (Postado)</option>
                      <option value="entregue">Entregue</option>
                      <option value="cancelado">Cancelado</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.12em] mb-1.5 text-[#A1A1AA]">
                      Código de Rastreio
                    </label>
                    <input
                      type="text"
                      value={editRastreio}
                      onChange={(e) => setEditRastreio(e.target.value)}
                      placeholder="Ex.: BR123456789BR"
                      className="w-full min-h-[40px] bg-[#0A0A0D] border border-white/10 px-3 py-2 text-xs font-mono text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase tracking-[0.12em] mb-1.5 text-[#A1A1AA]">
                      Link de Rastreio
                    </label>
                    <input
                      type="url"
                      value={editLinkRastreio}
                      onChange={(e) => setEditLinkRastreio(e.target.value)}
                      placeholder="https://app.superfrete.com/…"
                      className="w-full min-h-[40px] bg-[#0A0A0D] border border-white/10 px-3 py-2 text-xs text-[#F4F4F6] focus:outline-none focus:border-[#FFD700]"
                    />
                  </div>
                </div>
              </section>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="min-h-[44px] px-5 py-2.5 text-xs uppercase tracking-[0.16em] border border-white/10 bg-[#13131A] text-[#F4F4F6] hover:border-white/25 cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] inline-flex items-center gap-2 bg-[#FFD700] text-[#0A0A0D] font-bold text-xs uppercase tracking-[0.16em] px-6 py-2.5 hover:bg-[#F5F5DC] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Salvando…' : 'Salvar alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
