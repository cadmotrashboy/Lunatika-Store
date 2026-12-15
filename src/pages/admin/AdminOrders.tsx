import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Copy,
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
  fetchAdminPedidos,
  updateAdminPedido,
  type NfeStatus,
  type PedidoAdmin,
  type PedidoStatus,
} from '../../services/mailApi';
import { formatCpfCnpj, maskCEP, maskPhone } from '../../utils/brValidation';

interface AdminOrdersProps {
  token: string;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

const STATUS_LABELS: Record<PedidoStatus, { label: string; badgeClass: string }> = {
  aguardando_pagamento: {
    label: 'Aguardando Pagamento',
    badgeClass: 'border-zinc-700 text-[#F5F5DC]/80 bg-black',
  },
  pago: {
    label: 'Pago',
    badgeClass: 'border-[#FFD700] text-[#FFD700] bg-[#FFD700]/10',
  },
  em_producao: {
    label: 'Em Produção',
    badgeClass: 'border-amber-500 text-amber-400 bg-amber-500/10',
  },
  enviado: {
    label: 'Enviado',
    badgeClass: 'border-sky-500 text-sky-400 bg-sky-500/10',
  },
  entregue: {
    label: 'Entregue',
    badgeClass: 'border-emerald-500 text-emerald-400 bg-emerald-500/10',
  },
  cancelado: {
    label: 'Cancelado',
    badgeClass: 'border-[#D30000] text-[#D30000] bg-[#D30000]/10',
  },
};

const NFE_LABELS: Record<NfeStatus, { label: string; badgeClass: string }> = {
  pendente: { label: 'NF-e Pendente', badgeClass: 'border-zinc-700 text-[#F5F5DC]/70' },
  emitida: { label: 'NF-e Emitida', badgeClass: 'border-emerald-500 text-emerald-400' },
  cancelada: { label: 'NF-e Cancelada', badgeClass: 'border-[#D30000] text-[#D30000]' },
};

export function AdminOrders({ token, onNotify }: AdminOrdersProps) {
  const [pedidos, setPedidos] = useState<PedidoAdmin[]>([]);
  const [loading, setLoading] = useState(false);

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

  const loadPedidos = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fetchAdminPedidos(token);
      setPedidos(items);
    } catch (err) {
      onNotify('err', err instanceof Error ? err.message : 'Erro ao carregar pedidos.');
    } finally {
      setLoading(false);
    }
  }, [token, onNotify]);

  useEffect(() => {
    void loadPedidos();
  }, [loadPedidos]);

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
      setPedidos((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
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

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <p className="text-[11px] uppercase tracking-[0.25em] text-[#FFD700]">
            E-commerce & Fiscal
          </p>
          <h1 className="text-2xl font-bold tracking-wide mt-1">Pedidos & NF-e</h1>
        </div>
        <button
          type="button"
          onClick={() => void loadPedidos()}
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
            placeholder="Buscar por número, cliente, CPF/CNPJ ou e-mail..."
            className="w-full bg-black border border-zinc-800 pl-9 pr-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-black border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
        >
          <option value="all">Todos os Status</option>
          <option value="aguardando_pagamento">Aguardando Pagamento</option>
          <option value="pago">Pago</option>
          <option value="em_producao">Em Produção</option>
          <option value="enviado">Enviado</option>
          <option value="entregue">Entregue</option>
          <option value="cancelado">Cancelado</option>
        </select>

        <select
          value={nfeFilter}
          onChange={(e) => setNfeFilter(e.target.value)}
          className="bg-black border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
        >
          <option value="all">NF-e: Todos</option>
          <option value="pendente">NF-e Pendente</option>
          <option value="emitida">NF-e Emitida</option>
          <option value="cancelada">NF-e Cancelada</option>
        </select>
      </div>

      {/* Tabela de Pedidos */}
      <div className="bg-[#0A0A0A] border border-zinc-800 overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-zinc-800 text-[11px] uppercase tracking-wider text-[#FFD700]">
              <th className="py-3 px-4">Número</th>
              <th className="py-3 px-4">Data</th>
              <th className="py-3 px-4">Cliente</th>
              <th className="py-3 px-4">Total</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">NF-e</th>
              <th className="py-3 px-4">Rastreio</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-xs text-[#F5F5DC]/50">
                  {loading ? 'Carregando pedidos...' : 'Nenhum pedido encontrado.'}
                </td>
              </tr>
            ) : (
              filtered.map((p) => {
                const st = STATUS_LABELS[p.status_pedido] || STATUS_LABELS.aguardando_pagamento;
                const nfe = NFE_LABELS[p.nfe_status] || NFE_LABELS.pendente;
                return (
                  <tr
                    key={p.id}
                    onClick={() => openDetails(p)}
                    className="hover:bg-black/75 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono text-xs font-bold text-[#FFD700] whitespace-nowrap">
                      {p.numero_pedido}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#F5F5DC]/70 whitespace-nowrap">
                      {p.criado_em ? new Date(p.criado_em).toLocaleString('pt-BR') : '-'}
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-xs font-semibold text-[#F5F5DC]">{p.nome_completo}</p>
                      <p className="text-[11px] font-mono text-[#F5F5DC]/55">
                        {formatCpfCnpj(p.cpf_cnpj)}
                      </p>
                    </td>
                    <td className="py-3 px-4 font-semibold text-xs text-[#F5F5DC] whitespace-nowrap">
                      {formatBRL(Number(p.valor_total || 0))}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block text-[10px] uppercase tracking-wider px-2 py-0.5 border ${st.badgeClass}`}
                      >
                        {st.label}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block text-[10px] uppercase tracking-wider px-2 py-0.5 border ${nfe.badgeClass}`}
                      >
                        {nfe.label}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#F5F5DC]/75">
                      {p.codigo_rastreio || '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Drawer de Detalhes do Pedido */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/80 flex justify-end">
          <button
            type="button"
            aria-label="Fechar detalhes"
            onClick={() => setSelected(null)}
            className="flex-1 cursor-pointer"
          />
          <div className="w-full max-w-2xl bg-[#0A0A0A] border-l border-zinc-800 h-full overflow-y-auto flex flex-col">
            <div className="p-5 border-b border-zinc-800 bg-black flex items-center justify-between sticky top-0 z-10">
              <div className="flex items-center gap-2.5">
                <Package className="w-5 h-5 text-[#FFD700]" />
                <div>
                  <p className="text-[10px] uppercase tracking-[0.25em] text-[#FFD700]">
                    Detalhes do Pedido
                  </p>
                  <h2 className="text-lg font-bold font-mono">{selected.numero_pedido}</h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="text-[#F5F5DC]/60 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDetails} className="p-6 space-y-6">
              {/* Bloco 1: Dados Fiscais (NF-e) */}
              <section className="border border-zinc-800 bg-black p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                  <h3 className="text-xs font-bold uppercase tracking-widest text-[#FFD700] inline-flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4" />
                    Dados Fiscais (NF-e)
                  </h3>
                  <button
                    type="button"
                    onClick={() => void copyText(buildNfeSummary(selected), 'Dados para NF-e')}
                    className="inline-flex items-center gap-1.5 bg-[#FFD700] text-black font-bold text-[11px] uppercase tracking-wider px-3 py-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar Dados para NF-e
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[#F5F5DC]/50 block">Nome / Razão Social ({selected.tipo_pessoa})</span>
                    <strong className="text-[#F5F5DC]">{selected.nome_completo}</strong>
                  </div>
                  <div>
                    <span className="text-[#F5F5DC]/50 block">CPF / CNPJ</span>
                    <strong className="font-mono text-[#FFD700]">
                      {formatCpfCnpj(selected.cpf_cnpj)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#F5F5DC]/50 block">Inscrição Estadual</span>
                    <span>{selected.inscricao_estadual || 'ISENTO'}</span>
                  </div>
                  <div>
                    <span className="text-[#F5F5DC]/50 block">Código IBGE (Município)</span>
                    <span className="font-mono">{selected.codigo_ibge || 'Não informado'}</span>
                  </div>
                  <div>
                    <span className="text-[#F5F5DC]/50 block">E-mail</span>
                    <span>{selected.email}</span>
                  </div>
                  <div>
                    <span className="text-[#F5F5DC]/50 block">WhatsApp</span>
                    <span>{maskPhone(selected.telefone)}</span>
                  </div>
                </div>

                {/* Itens com NCM/CFOP */}
                <div className="border-t border-zinc-800 pt-3">
                  <p className="text-[11px] uppercase tracking-wider text-[#F5F5DC]/60 mb-2">
                    Itens do Pedido
                  </p>
                  <div className="space-y-1.5 text-xs">
                    {(selected.itens || []).length === 0 ? (
                      <p className="text-[#F5F5DC]/40">Sem itens detalhados.</p>
                    ) : (
                      selected.itens.map((item, idx) => (
                        <div
                          key={`${item.produto_id}-${idx}`}
                          className="flex flex-wrap items-center justify-between gap-2 bg-[#0A0A0A] border border-zinc-800 px-3 py-2"
                        >
                          <div>
                            <p className="font-semibold">
                              {item.quantidade}x {item.nome}
                            </p>
                            <p className="text-[10px] font-mono text-[#F5F5DC]/55">
                              NCM: {item.ncm || '61091000'} • CFOP: {item.cfop || '5102'} • Peso:{' '}
                              {item.peso_kg ?? 0.3}kg
                            </p>
                          </div>
                          <span className="font-semibold text-[#FFD700]">
                            {formatBRL(item.preco_unitario * item.quantidade)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap justify-between text-xs border-t border-zinc-800 pt-2 text-[#F5F5DC]/80">
                    <span>Subtotal: {formatBRL(Number(selected.subtotal || 0))}</span>
                    <span>Frete: {formatBRL(Number(selected.valor_frete || 0))}</span>
                    <strong className="text-[#FFD700]">
                      Total: {formatBRL(Number(selected.valor_total || 0))}
                    </strong>
                  </div>
                </div>

                {/* Campos NF-e */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-zinc-800">
                  <div>
                    <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/65">
                      Status NF-e
                    </label>
                    <select
                      value={editNfeStatus}
                      onChange={(e) => setEditNfeStatus(e.target.value as NfeStatus)}
                      className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                    >
                      <option value="pendente">Pendente</option>
                      <option value="emitida">Emitida</option>
                      <option value="cancelada">Cancelada</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/65">
                      Número da NF-e
                    </label>
                    <input
                      type="text"
                      value={editNfeNumero}
                      onChange={(e) => setEditNfeNumero(e.target.value)}
                      placeholder="Ex: 000124"
                      className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/65">
                      Chave de Acesso (44 dígitos)
                    </label>
                    <input
                      type="text"
                      value={editNfeChave}
                      onChange={(e) => setEditNfeChave(e.target.value)}
                      placeholder="Chave de acesso da NF-e"
                      className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs font-mono text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/65">
                      URL DANFE (PDF)
                    </label>
                    <input
                      type="url"
                      value={editNfePdf}
                      onChange={(e) => setEditNfePdf(e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/65">
                      URL XML
                    </label>
                    <input
                      type="url"
                      value={editNfeXml}
                      onChange={(e) => setEditNfeXml(e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                    />
                  </div>
                </div>
              </section>

              {/* Bloco 2: Entrega & Rastreio */}
              <section className="border border-zinc-800 bg-black p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                  <h3 className="text-xs font-bold uppercase tracking-widest text-[#FFD700] inline-flex items-center gap-2">
                    <Truck className="w-4 h-4" />
                    Entrega & Logística
                  </h3>
                  <button
                    type="button"
                    onClick={() => void copyText(buildShippingAddress(selected), 'Endereço')}
                    className="inline-flex items-center gap-1.5 border border-zinc-700 text-[#F5F5DC] hover:border-[#FFD700] text-[11px] uppercase tracking-wider px-3 py-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copiar Endereço
                  </button>
                </div>

                <div className="text-xs space-y-1 bg-[#0A0A0A] border border-zinc-800 p-3">
                  <p className="font-semibold text-[#F5F5DC]">
                    {selected.logradouro}, {selected.numero}
                    {selected.complemento ? ` — ${selected.complemento}` : ''}
                  </p>
                  <p className="text-[#F5F5DC]/75">
                    {selected.bairro} • {selected.cidade}/{selected.uf} • CEP{' '}
                    {maskCEP(selected.cep)}
                  </p>
                  <p className="text-[#F5F5DC]/55">
                    Transportadora: {selected.transportadora || 'A definir'}
                    {selected.prazo_entrega_dias
                      ? ` (${selected.prazo_entrega_dias} dias úteis)`
                      : ''}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/65">
                      Status do Pedido
                    </label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as PedidoStatus)}
                      className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                    >
                      <option value="aguardando_pagamento">Aguardando Pagamento</option>
                      <option value="pago">Pago</option>
                      <option value="em_producao">Em Produção</option>
                      <option value="enviado">Enviado</option>
                      <option value="entregue">Entregue</option>
                      <option value="cancelado">Cancelado</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/65">
                      Código de Rastreio
                    </label>
                    <input
                      type="text"
                      value={editRastreio}
                      onChange={(e) => setEditRastreio(e.target.value)}
                      placeholder="Ex: BR123456789BR"
                      className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs font-mono text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/65">
                      Link de Rastreio
                    </label>
                    <input
                      type="url"
                      value={editLinkRastreio}
                      onChange={(e) => setEditLinkRastreio(e.target.value)}
                      placeholder="https://app.superfrete.com/..."
                      className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                    />
                  </div>
                </div>
              </section>

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2.5 text-xs uppercase tracking-widest border border-zinc-800 hover:border-zinc-600 cursor-pointer"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest px-6 py-2.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
