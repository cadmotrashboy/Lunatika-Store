import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { formatBRL, type Product } from '../data/products';
import { BACKEND_URL } from '../lib/supabase';
import { useAuthStore } from '../store/useAuthStore';
import {
  isValidCNPJ,
  isValidCPF,
  maskCEP,
  maskCNPJ,
  maskCPF,
  maskPhone,
  onlyDigits,
} from '../utils/brValidation';

export interface CartItem {
  product: Product;
  quantity: number;
}

interface PacoteIdeal {
  weight: number;
  height: number;
  width: number;
  length: number;
}

interface ShippingOption {
  id: string;
  nome: string;
  preco: number;
  prazo_dias: number;
  /** Código do serviço SuperFrete (1=PAC, 2=SEDEX, 17=Mini Envios, 3=Jadlog, 31=Loggi) */
  servico_id?: number;
  /** Pacote retornado pela cotação /frete/calcular */
  pacote_ideal?: PacoteIdeal | null;
}

const DEFAULT_SHIPPING_OPTIONS: ShippingOption[] = [
  { id: 'pac', nome: 'Correios PAC', preco: 24.9, prazo_dias: 7, servico_id: 1 },
  { id: 'sedex', nome: 'Correios SEDEX', preco: 39.9, prazo_dias: 3, servico_id: 2 },
  { id: 'jadlog', nome: 'Jadlog Package', preco: 29.9, prazo_dias: 5, servico_id: 3 },
];

/** Normaliza o package da SuperFrete ({weight,height,width,length} ou com `dimensions`). */
function extrairPacote(raw: Record<string, unknown> | null | undefined): PacoteIdeal | null {
  if (!raw) return null;
  const dims = (raw.dimensions as Record<string, unknown> | undefined) ?? raw;
  const pacote = {
    weight: Number(raw.weight ?? dims.weight),
    height: Number(dims.height),
    width: Number(dims.width),
    length: Number(dims.length),
  };
  return Object.values(pacote).every((v) => Number.isFinite(v) && v > 0) ? pacote : null;
}

interface ViaCepResponse {
  erro?: boolean;
  logradouro?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
  ibge?: string;
}

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  onClose: () => void;
  onUpdateQty: (id: string, delta: number) => void;
  onRemove: (id: string) => void;
  onRequireAuth: () => void;
}

export function CartDrawer({
  open,
  items,
  onClose,
  onUpdateQty,
  onRemove,
}: CartDrawerProps) {
  const { user, profile } = useAuthStore();

  const [step, setStep] = useState<'cart' | 'checkout'>('cart');
  const [tipoPessoa, setTipoPessoa] = useState<'PF' | 'PJ'>('PF');
  const [nomeCompleto, setNomeCompleto] = useState('');
  const [cpfCnpj, setCpfCnpj] = useState('');
  const [inscricaoEstadual, setInscricaoEstadual] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');

  const [cep, setCep] = useState('');
  const [logradouro, setLogradouro] = useState('');
  const [numero, setNumero] = useState('');
  const [complemento, setComplemento] = useState('');
  const [bairro, setBairro] = useState('');
  const [cidade, setCidade] = useState('');
  const [uf, setUf] = useState('');
  const [codigoIbge, setCodigoIbge] = useState('');
  const [cepLoading, setCepLoading] = useState(false);
  const [cepError, setCepError] = useState<string | null>(null);
  const lastFetchedCep = useRef('');
  // Chave de idempotência do pagamento: clique duplo reaproveita a mesma cobrança
  const idempotencyKey = useRef<string | null>(null);

  const [shippingOptions, setShippingOptions] = useState<ShippingOption[]>(DEFAULT_SHIPPING_OPTIONS);
  const [selectedShippingId, setSelectedShippingId] = useState<string>(DEFAULT_SHIPPING_OPTIONS[0].id);
  const [metodoPagamento, setMetodoPagamento] = useState<'PIX' | 'CREDIT_CARD'>('PIX');

  // Mudou o pedido (itens, frete ou forma de pagamento): precisa de uma chave nova
  useEffect(() => {
    idempotencyKey.current = null;
  }, [items, selectedShippingId, metodoPagamento]);

  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [orderCreated, setOrderCreated] = useState<{
    numero_pedido: string;
    invoiceUrl?: string;
    pixPayload?: string;
  } | null>(null);

  // Pré-preenche dados do usuário logado ao abrir o checkout
  useEffect(() => {
    if (!open) return;
    if (profile?.nome_completo && !nomeCompleto) setNomeCompleto(profile.nome_completo);
    else if (user?.user_metadata?.nome_completo && !nomeCompleto) {
      setNomeCompleto(String(user.user_metadata.nome_completo));
    }
    if (user?.email && !email) setEmail(user.email);
    const savedCpf = profile?.cpf || (user?.user_metadata?.cpf as string | undefined) || '';
    if (savedCpf && !cpfCnpj) {
      const digits = onlyDigits(savedCpf);
      if (digits.length > 11) {
        setTipoPessoa('PJ');
        setCpfCnpj(maskCNPJ(digits));
      } else if (digits.length > 0) {
        setCpfCnpj(maskCPF(digits));
      }
    }
    const savedPhone = profile?.telefone || (user?.user_metadata?.telefone as string | undefined) || '';
    if (savedPhone && !telefone) setTelefone(maskPhone(savedPhone));
  }, [open, user, profile, nomeCompleto, email, cpfCnpj, telefone]);

  // Busca automática de CEP (ViaCEP + código IBGE + cotação de frete)
  useEffect(() => {
    const digits = onlyDigits(cep);
    if (digits.length !== 8 || digits === lastFetchedCep.current) {
      if (digits.length < 8) setCepError(null);
      return;
    }

    let cancelled = false;
    const lookupCep = async () => {
      setCepLoading(true);
      setCepError(null);
      try {
        const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
        if (!res.ok) throw new Error('Falha ao consultar ViaCEP.');
        const data = (await res.json()) as ViaCepResponse;
        if (cancelled) return;
        if (data.erro) {
          setCepError('CEP não encontrado.');
          return;
        }
        lastFetchedCep.current = digits;
        setLogradouro(data.logradouro || '');
        setBairro(data.bairro || '');
        setCidade(data.localidade || '');
        setUf((data.uf || '').toUpperCase());
        setCodigoIbge(data.ibge || '');

        // Tenta cotar frete real via backend (fallback silencioso para opções padrão)
        try {
          const freteResp = await fetch(`${BACKEND_URL}/frete/calcular`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              cep_destino: digits,
              itens: items.map((i) => ({ produto_id: i.product.id, quantity: i.quantity })),
            }),
          });
          if (freteResp.ok && !cancelled) {
            const freteData = (await freteResp.json()) as {
              opcoes?: Array<{
                id?: number | string;
                nome?: string;
                transportadora?: string;
                preco?: number;
                prazo_dias?: number;
                pacote_ideal?: Record<string, unknown> | null;
              }>;
            };
            const validQuotes = (freteData.opcoes || [])
              .filter((q) => typeof q.preco === 'number' && q.preco > 0)
              .map((q, idx) => ({
                id: String(q.id ?? idx),
                nome: [q.transportadora, q.nome].filter(Boolean).join(' - ') || 'Transportadora',
                preco: Number(q.preco),
                prazo_dias: Number(q.prazo_dias || 5),
                servico_id: Number.isFinite(Number(q.id)) ? Number(q.id) : undefined,
                pacote_ideal: extrairPacote(q.pacote_ideal),
              }));
            if (validQuotes.length > 0) {
              setShippingOptions(validQuotes);
              setSelectedShippingId(validQuotes[0].id);
            }
          }
        } catch {
          // Mantém DEFAULT_SHIPPING_OPTIONS
        }
      } catch {
        if (!cancelled) {
          setCepError('Não foi possível consultar o CEP. Preencha o endereço manualmente.');
        }
      } finally {
        if (!cancelled) setCepLoading(false);
      }
    };

    void lookupCep();
    return () => {
      cancelled = true;
    };
  }, [cep, items]);

  const subtotal = items.reduce((acc, item) => acc + item.product.price * item.quantity, 0);
  const selectedShipping =
    shippingOptions.find((s) => s.id === selectedShippingId) || shippingOptions[0];
  const valorFrete = selectedShipping?.preco ?? 0;
  const valorTotal = Number((subtotal + valorFrete).toFixed(2));

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);

    const docDigits = onlyDigits(cpfCnpj);
    const phoneDigits = onlyDigits(telefone);
    const cepDigits = onlyDigits(cep);

    if (nomeCompleto.trim().length < 3) {
      setCheckoutError(
        tipoPessoa === 'PJ' ? 'Informe a Razão Social completa.' : 'Informe seu nome completo.'
      );
      return;
    }
    if (tipoPessoa === 'PF' && !isValidCPF(docDigits)) {
      setCheckoutError('CPF inválido. Verifique os 11 dígitos.');
      return;
    }
    if (tipoPessoa === 'PJ' && !isValidCNPJ(docDigits)) {
      setCheckoutError('CNPJ inválido. Verifique os 14 dígitos.');
      return;
    }
    if (!email.includes('@')) {
      setCheckoutError('Informe um e-mail válido para NF-e e rastreio.');
      return;
    }
    if (phoneDigits.length < 10 || phoneDigits.length > 11) {
      setCheckoutError('Informe um WhatsApp válido com DDD.');
      return;
    }
    if (cepDigits.length !== 8 || !logradouro.trim() || !numero.trim() || !bairro.trim() || !cidade.trim() || uf.trim().length !== 2) {
      setCheckoutError('Preencha todos os campos obrigatórios do endereço de entrega.');
      return;
    }

    setCheckoutLoading(true);
    try {
      const descricao = items.map((i) => `${i.quantity}x ${i.product.name}`).join(', ');
      const itensPayload = items.map(({ product, quantity }) => ({
        produto_id: product.id,
        nome: product.name,
        variacao: product.categoryLabel || null,
        quantidade: quantity,
        preco_unitario: product.price,
        ncm: '61091000',
        cfop: '5102',
        peso_kg: 0.3,
      }));

      if (!idempotencyKey.current) idempotencyKey.current = crypto.randomUUID();
      const res = await fetch(`${BACKEND_URL}/pagamento/processar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey.current,
        },
        body: JSON.stringify({
          billingType: metodoPagamento,
          tipo_pessoa: tipoPessoa,
          nome_completo: nomeCompleto.trim(),
          cpf: docDigits,
          inscricao_estadual: tipoPessoa === 'PJ' ? inscricaoEstadual.trim() || 'ISENTO' : null,
          email: email.trim().toLowerCase(),
          telefone: phoneDigits,
          cep: cepDigits,
          logradouro: logradouro.trim(),
          numero: numero.trim(),
          complemento: complemento.trim() || null,
          bairro: bairro.trim(),
          cidade: cidade.trim(),
          uf: uf.trim().toUpperCase(),
          codigo_ibge: codigoIbge || null,
          subtotal,
          valor_frete: valorFrete,
          desconto: 0,
          valor: valorTotal,
          transportadora: selectedShipping?.nome || null,
          prazo_entrega_dias: selectedShipping?.prazo_dias || null,
          servico_id: selectedShipping?.servico_id ?? null,
          pacote_ideal: selectedShipping?.pacote_ideal ?? null,
          descricao,
          user_id: user?.id || null,
          itens: itensPayload,
        }),
      });

      const rawText = await res.text();
      let data: {
        detail?: string;
        numero_pedido?: string;
        invoiceUrl?: string;
        payload?: string;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }

      if (!res.ok) {
        idempotencyKey.current = null; // falhou: a próxima tentativa usa uma chave nova
        throw new Error(data.detail || `Não foi possível processar o pedido (HTTP ${res.status}).`);
      }

      setOrderCreated({
        numero_pedido: data.numero_pedido || 'PEDIDO',
        invoiceUrl: data.invoiceUrl,
        pixPayload: data.payload,
      });

      if (data.invoiceUrl) {
        window.open(data.invoiceUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err) {
      setCheckoutError(
        err instanceof Error ? err.message : 'Erro ao conectar com o servidor de pagamentos.'
      );
    } finally {
      setCheckoutLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm"
          />

          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 260 }}
            className="fixed top-0 right-0 bottom-0 z-50 flex w-full max-w-lg flex-col border-l border-zinc-800 bg-[#0A0A0A] shadow-[-20px_0_60px_rgba(0,0,0,0.9)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4 bg-black">
              <div className="flex items-center gap-2.5">
                {step === 'checkout' && !orderCreated ? (
                  <button
                    type="button"
                    onClick={() => setStep('cart')}
                    className="p-1 text-[#FFD700] hover:opacity-80 cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                ) : (
                  <ShoppingBag className="h-4 w-4 text-[#FFD700]" />
                )}
                <h2 className="font-display text-sm tracking-[0.2em] uppercase text-[#F5F5DC]">
                  {orderCreated
                    ? `Pedido ${orderCreated.numero_pedido}`
                    : step === 'checkout'
                      ? 'Entrega & Dados Fiscais (NF-e)'
                      : `Seu Altar (${items.reduce((a, b) => a + b.quantity, 0)})`}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar carrinho"
                className="p-1.5 text-[#F5F5DC]/70 hover:text-white cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {orderCreated ? (
                <div className="space-y-4 bg-black border border-[#FFD700] p-6 text-center">
                  <CheckCircle2 className="w-10 h-10 text-[#FFD700] mx-auto" />
                  <h3 className="text-lg font-bold uppercase tracking-wider text-[#FFD700]">
                    Pedido Registrado!
                  </h3>
                  <p className="text-sm text-[#F5F5DC]/80">
                    Número do pedido:{' '}
                    <strong className="font-mono text-[#FFD700]">
                      {orderCreated.numero_pedido}
                    </strong>
                  </p>
                  {orderCreated.pixPayload && (
                    <div className="text-left space-y-1">
                      <p className="text-[11px] uppercase tracking-wider text-[#F5F5DC]/60">
                        PIX Copia e Cola:
                      </p>
                      <textarea
                        readOnly
                        rows={3}
                        value={orderCreated.pixPayload}
                        className="w-full bg-[#0A0A0A] border border-zinc-800 p-2 text-[11px] font-mono text-[#F5F5DC]"
                      />
                    </div>
                  )}
                  {orderCreated.invoiceUrl && (
                    <a
                      href={orderCreated.invoiceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block w-full bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest py-3"
                    >
                      Abrir Fatura / Pagamento Asaas
                    </a>
                  )}
                </div>
              ) : items.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <ShoppingBag className="h-10 w-10 text-[#F5F5DC]/25" />
                  <p className="mt-4 font-display text-lg text-[#F5F5DC]/80">
                    Nenhuma relíquia invocada
                  </p>
                  <p className="mt-1 text-xs text-[#F5F5DC]/50">
                    Explore a noite e adicione peças ao seu altar.
                  </p>
                </div>
              ) : step === 'cart' ? (
                <ul className="space-y-5">
                  {items.map(({ product, quantity }) => (
                    <li
                      key={product.id}
                      className="flex gap-4 border-b border-zinc-800 pb-5"
                    >
                      <img
                        src={product.image}
                        alt={product.name}
                        className="h-24 w-20 border border-zinc-800 bg-black object-cover"
                      />
                      <div className="flex flex-1 flex-col justify-between">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-display text-sm text-[#F5F5DC]">
                              {product.name}
                            </h3>
                            <button
                              type="button"
                              onClick={() => onRemove(product.id)}
                              aria-label="Remover item"
                              className="text-[#F5F5DC]/40 hover:text-[#D30000] cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#F5F5DC]/55">
                            {product.categoryLabel}
                          </p>
                        </div>

                        <div className="flex items-center justify-between">
                          <div className="flex items-center border border-zinc-800">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(product.id, -1)}
                              className="p-1.5 text-[#F5F5DC]/80 hover:text-white cursor-pointer"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="px-2.5 text-xs text-[#F5F5DC]">{quantity}</span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(product.id, 1)}
                              className="p-1.5 text-[#F5F5DC]/80 hover:text-white cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                          <span className="text-sm font-semibold text-[#FFD700]">
                            {formatBRL(product.price * quantity)}
                          </span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <form id="lunatika-checkout-form" onSubmit={handleCheckoutSubmit} className="space-y-4">
                  {/* Seletor PF / PJ */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTipoPessoa('PF');
                        setCpfCnpj('');
                      }}
                      className={`py-2 text-xs uppercase tracking-widest border cursor-pointer ${
                        tipoPessoa === 'PF'
                          ? 'bg-[#FFD700] text-black border-[#FFD700] font-bold'
                          : 'bg-black text-[#F5F5DC]/75 border-zinc-800'
                      }`}
                    >
                      Pessoa Física (CPF)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTipoPessoa('PJ');
                        setCpfCnpj('');
                      }}
                      className={`py-2 text-xs uppercase tracking-widest border cursor-pointer ${
                        tipoPessoa === 'PJ'
                          ? 'bg-[#FFD700] text-black border-[#FFD700] font-bold'
                          : 'bg-black text-[#F5F5DC]/75 border-zinc-800'
                      }`}
                    >
                      Pessoa Jurídica (CNPJ)
                    </button>
                  </div>

                  {/* Dados Fiscais */}
                  <div className="space-y-3 border border-zinc-800 bg-black p-4">
                    <p className="text-[11px] font-bold uppercase tracking-widest text-[#FFD700]">
                      Dados do Comprador (NF-e)
                    </p>
                    <div>
                      <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/70">
                        {tipoPessoa === 'PJ' ? 'Razão Social *' : 'Nome Completo *'}
                      </label>
                      <input
                        type="text"
                        required
                        value={nomeCompleto}
                        onChange={(e) => setNomeCompleto(e.target.value)}
                        className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/70">
                          {tipoPessoa === 'PJ' ? 'CNPJ *' : 'CPF *'}
                        </label>
                        <input
                          type="text"
                          required
                          value={cpfCnpj}
                          onChange={(e) =>
                            setCpfCnpj(
                              tipoPessoa === 'PJ'
                                ? maskCNPJ(e.target.value)
                                : maskCPF(e.target.value)
                            )
                          }
                          placeholder={
                            tipoPessoa === 'PJ' ? '00.000.000/0000-00' : '000.000.000-00'
                          }
                          className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/70">
                          WhatsApp (com DDD) *
                        </label>
                        <input
                          type="text"
                          required
                          value={telefone}
                          onChange={(e) => setTelefone(maskPhone(e.target.value))}
                          placeholder="(11) 99999-9999"
                          className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                        />
                      </div>
                    </div>

                    {tipoPessoa === 'PJ' && (
                      <div>
                        <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/70">
                          Inscrição Estadual (opcional — padrão ISENTO)
                        </label>
                        <input
                          type="text"
                          value={inscricaoEstadual}
                          onChange={(e) => setInscricaoEstadual(e.target.value)}
                          placeholder="ISENTO ou número da IE"
                          className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/70">
                        E-mail (para NF-e e Rastreio) *
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="cliente@exemplo.com"
                        className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                      />
                    </div>
                  </div>

                  {/* Endereço de Entrega (ViaCEP) */}
                  <div className="space-y-3 border border-zinc-800 bg-black p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold uppercase tracking-widest text-[#FFD700] inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5" />
                        Endereço de Entrega
                      </p>
                      {cepLoading && (
                        <span className="text-[10px] text-[#FFD700] inline-flex items-center gap-1">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Buscando CEP...
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/70">
                          CEP *
                        </label>
                        <input
                          type="text"
                          required
                          value={cep}
                          onChange={(e) => setCep(maskCEP(e.target.value))}
                          placeholder="00000-000"
                          className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/70">
                          Número *
                        </label>
                        <input
                          type="text"
                          required
                          value={numero}
                          onChange={(e) => setNumero(e.target.value)}
                          placeholder="123 ou S/N"
                          className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                        />
                      </div>
                    </div>
                    {cepError && <p className="text-[11px] text-[#D30000]">{cepError}</p>}

                    <div>
                      <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/70">
                        Logradouro (Rua / Av.) *
                      </label>
                      <input
                        type="text"
                        required
                        value={logradouro}
                        onChange={(e) => setLogradouro(e.target.value)}
                        className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/70">
                          Complemento
                        </label>
                        <input
                          type="text"
                          value={complemento}
                          onChange={(e) => setComplemento(e.target.value)}
                          placeholder="Apto, Bloco..."
                          className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/70">
                          Bairro *
                        </label>
                        <input
                          type="text"
                          required
                          value={bairro}
                          onChange={(e) => setBairro(e.target.value)}
                          className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div className="col-span-2">
                        <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/70">
                          Cidade *
                        </label>
                        <input
                          type="text"
                          required
                          value={cidade}
                          onChange={(e) => setCidade(e.target.value)}
                          className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] uppercase mb-1 text-[#F5F5DC]/70">
                          UF *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={2}
                          value={uf}
                          onChange={(e) => setUf(e.target.value.toUpperCase())}
                          placeholder="SP"
                          className="w-full bg-[#0A0A0A] border border-zinc-800 px-3 py-2 text-xs text-[#F5F5DC] uppercase focus:outline-none focus:border-[#FFD700]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Frete e Forma de Pagamento */}
                  <div className="space-y-3 border border-zinc-800 bg-black p-4">
                    <p className="text-[11px] font-bold uppercase tracking-widest text-[#FFD700] inline-flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5" />
                      Método de Frete & Pagamento
                    </p>

                    <div className="space-y-2">
                      {shippingOptions.map((opt) => (
                        <label
                          key={opt.id}
                          className={`flex items-center justify-between border px-3 py-2 text-xs cursor-pointer ${
                            selectedShippingId === opt.id
                              ? 'border-[#FFD700] bg-[#0A0A0A]'
                              : 'border-zinc-800'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="radio"
                              name="shipping"
                              checked={selectedShippingId === opt.id}
                              onChange={() => setSelectedShippingId(opt.id)}
                              className="accent-[#FFD700]"
                            />
                            <span>
                              {opt.nome}{' '}
                              <span className="text-[#F5F5DC]/50">
                                ({opt.prazo_dias} dias úteis)
                              </span>
                            </span>
                          </span>
                          <span className="font-semibold text-[#FFD700]">
                            {formatBRL(opt.preco)}
                          </span>
                        </label>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setMetodoPagamento('PIX')}
                        className={`py-2 text-xs uppercase tracking-widest border cursor-pointer ${
                          metodoPagamento === 'PIX'
                            ? 'bg-[#FFD700] text-black border-[#FFD700] font-bold'
                            : 'bg-[#0A0A0A] text-[#F5F5DC]/75 border-zinc-800'
                        }`}
                      >
                        PIX
                      </button>
                      <button
                        type="button"
                        onClick={() => setMetodoPagamento('CREDIT_CARD')}
                        className={`py-2 text-xs uppercase tracking-widest border cursor-pointer ${
                          metodoPagamento === 'CREDIT_CARD'
                            ? 'bg-[#FFD700] text-black border-[#FFD700] font-bold'
                            : 'bg-[#0A0A0A] text-[#F5F5DC]/75 border-zinc-800'
                        }`}
                      >
                        Cartão (Fatura)
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>

            {/* Footer */}
            {items.length > 0 && !orderCreated && (
              <div className="border-t border-zinc-800 bg-black px-6 py-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-[#F5F5DC]/70">
                  <span>Subtotal</span>
                  <span>{formatBRL(subtotal)}</span>
                </div>
                {step === 'checkout' && (
                  <div className="flex items-center justify-between text-xs text-[#F5F5DC]/70">
                    <span>Frete ({selectedShipping?.nome})</span>
                    <span>{formatBRL(valorFrete)}</span>
                  </div>
                )}
                <div className="flex items-center justify-between text-sm pt-1 border-t border-zinc-800">
                  <span className="tracking-[0.18em] uppercase font-bold text-[#F5F5DC]">
                    Total
                  </span>
                  <span className="font-display text-xl text-[#FFD700]">
                    {formatBRL(step === 'checkout' ? valorTotal : subtotal)}
                  </span>
                </div>

                {checkoutError && (
                  <p className="text-xs font-medium text-[#D30000] pt-1">{checkoutError}</p>
                )}

                {step === 'cart' ? (
                  <button
                    type="button"
                    onClick={() => setStep('checkout')}
                    className="mt-2 flex w-full items-center justify-center gap-2 bg-[#FFD700] text-black font-bold py-3.5 text-xs tracking-[0.2em] uppercase cursor-pointer hover:opacity-90"
                  >
                    Continuar para Entrega & NF-e
                  </button>
                ) : (
                  <button
                    type="submit"
                    form="lunatika-checkout-form"
                    disabled={checkoutLoading}
                    className="mt-2 flex w-full items-center justify-center gap-2 bg-[#FFD700] text-black font-bold py-3.5 text-xs tracking-[0.2em] uppercase cursor-pointer hover:opacity-90 disabled:opacity-50"
                  >
                    {checkoutLoading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Gerando Pedido & Cobrança...</span>
                      </>
                    ) : (
                      <span>Finalizar Pedido ({metodoPagamento})</span>
                    )}
                  </button>
                )}
              </div>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
