import { BACKEND_URL } from '../lib/supabase';

export interface InboxItem {
  uid: string;
  remetente: string;
  assunto: string;
  data: string;
  lido: boolean;
  resumo: string;
}

export interface InboxMeta {
  account: string;
  imap_host: string;
  folder: string;
  total_in_folder: number;
  folders: string[];
  has_more?: boolean;
  next_before_uid?: number | null;
}

export interface InboxResponse {
  items: InboxItem[];
  meta?: InboxMeta;
}

export interface PageMeta {
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}

export interface Page<T> {
  items: T[];
  meta: PageMeta;
}

export interface FullMessage {
  uid: string;
  remetente: string;
  assunto: string;
  data: string;
  message_id?: string;
  texto: string;
  html: string;
}

export interface EmailLogItem {
  id: string;
  destinatario: string;
  assunto: string;
  tipo: 'transacional' | 'marketing';
  status: 'enviado' | 'erro';
  erro_detalhe: string | null;
  enviado_em: string;
}

export interface CampaignSendPayload {
  assunto: string;
  conteudo: string;
  modo: 'teste' | 'todos';
  email_teste: string | null;
}

export interface CampaignSendResult {
  total: number;
  enviados: number;
  erros: number;
}

export interface WebmailSendPayload {
  destinatario: string;
  assunto: string;
  corpo: string;
  usar_template_lunatika: boolean;
  in_reply_to?: string | null;
}

export interface BackendHealth {
  online: boolean;
  latencyMs: number | null;
  error?: string;
}

export interface PedidoItem {
  produto_id: string;
  nome: string;
  variacao?: string | null;
  quantidade: number;
  preco_unitario: number;
  ncm?: string | null;
  cfop?: string | null;
  peso_kg?: number | null;
}

export type PedidoStatus =
  | 'aguardando_pagamento'
  | 'pago'
  | 'em_producao'
  | 'enviado'
  | 'entregue'
  | 'cancelado';

export type NfeStatus = 'pendente' | 'emitida' | 'cancelada';

export interface PedidoAdmin {
  id: string;
  numero_pedido: string;
  user_id: string | null;
  criado_em: string;
  atualizado_em: string;
  tipo_pessoa: 'PF' | 'PJ';
  nome_completo: string;
  cpf_cnpj: string;
  inscricao_estadual: string | null;
  email: string;
  telefone: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string | null;
  bairro: string;
  cidade: string;
  uf: string;
  codigo_ibge: string | null;
  status_pedido: PedidoStatus;
  metodo_pagamento: 'PIX' | 'CREDIT_CARD';
  asaas_payment_id: string | null;
  subtotal: number;
  valor_frete: number;
  desconto: number;
  valor_total: number;
  transportadora: string | null;
  prazo_entrega_dias: number | null;
  codigo_rastreio: string | null;
  link_rastreio: string | null;
  nfe_status: NfeStatus;
  nfe_numero: string | null;
  nfe_chave_acesso: string | null;
  nfe_pdf_url: string | null;
  nfe_xml_url: string | null;
  itens: PedidoItem[];
}

export interface PedidoUpdatePayload {
  status_pedido?: PedidoStatus;
  codigo_rastreio?: string;
  link_rastreio?: string;
  nfe_status?: NfeStatus;
  nfe_numero?: string;
  nfe_chave_acesso?: string;
  nfe_pdf_url?: string;
  nfe_xml_url?: string;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// Backend ainda sem as rotas /v1 (ex.: VPS não atualizada): usa a rota antiga
function isMissingRoute(err: unknown): boolean {
  return err instanceof ApiError && (err.status === 404 || err.status === 405);
}

// Aceita o formato novo ({data, meta}) e o antigo ({items})
function toPage<T>(raw: { data?: T[]; items?: T[]; meta?: Partial<PageMeta> }, perPage: number, page: number): Page<T> {
  const items = Array.isArray(raw.data) ? raw.data : Array.isArray(raw.items) ? raw.items : [];
  const total = typeof raw.meta?.total === 'number' ? raw.meta.total : items.length;
  return {
    items,
    meta: {
      total,
      page: raw.meta?.page ?? page,
      per_page: raw.meta?.per_page ?? perPage,
      total_pages: raw.meta?.total_pages ?? 1,
    },
  };
}

async function apiRequest<T>(
  path: string,
  token: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const cacheBust =
    method === 'GET' ? `${path.includes('?') ? '&' : '?'}_ts=${Date.now()}` : '';
  const url = `${BACKEND_URL}${path}${cacheBust}`;
  let resp: Response;
  try {
    resp = await fetch(url, {
      cache: 'no-store',
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(method === 'GET' ? { 'Cache-Control': 'no-cache' } : {}),
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro de rede ou CORS';
    throw new Error(`Não foi possível conectar ao backend (${BACKEND_URL}): ${msg}`);
  }

  const rawText = await resp.text();
  let data: Record<string, unknown> = {};
  let isJson = true;
  try {
    data = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    isJson = false;
  }

  if (!resp.ok) {
    const apiError = data.error as { message?: unknown } | undefined;
    const detail =
      typeof apiError?.message === 'string'
        ? apiError.message
        : typeof data.detail === 'string'
          ? data.detail
          : `Erro HTTP ${resp.status}`;
    throw new ApiError(detail, resp.status);
  }

  // 200 sem JSON = a chamada não chegou na API (ex.: o site devolveu o index.html)
  if (!isJson) {
    throw new Error(`Resposta inválida do backend (${url}): não é JSON.`);
  }

  return data as T;
}

export async function checkBackendHealth(): Promise<BackendHealth> {
  const start = performance.now();
  try {
    const resp = await fetch(`${BACKEND_URL}/health?_ts=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
    });
    const latencyMs = Math.round(performance.now() - start);
    const body = (await resp.json().catch(() => null)) as { status?: string } | null;
    const online = resp.ok && body?.status === 'ok';
    return {
      online,
      latencyMs,
      error: online ? undefined : resp.ok ? 'Resposta inválida do backend' : `HTTP ${resp.status}`,
    };
  } catch (err) {
    return {
      online: false,
      latencyMs: null,
      error: err instanceof Error ? err.message : 'Offline / CORS',
    };
  }
}

export async function fetchInbox(
  token: string,
  limit = 30,
  folder = 'INBOX',
  beforeUid?: number
): Promise<InboxResponse> {
  const qs = `limit=${encodeURIComponent(String(limit))}&folder=${encodeURIComponent(folder)}`;
  try {
    const v1 = `/v1/admin/mail/mensagens?${qs}${beforeUid ? `&before_uid=${beforeUid}` : ''}`;
    const data = await apiRequest<{ data?: InboxItem[]; meta?: InboxMeta }>(v1, token);
    return { items: Array.isArray(data.data) ? data.data : [], meta: data.meta };
  } catch (err) {
    if (!isMissingRoute(err) || beforeUid) throw err;
  }
  const data = await apiRequest<{ items?: InboxItem[]; meta?: InboxMeta }>(`/mail/inbox?${qs}`, token);
  return {
    items: Array.isArray(data.items) ? data.items : [],
    meta: data.meta,
  };
}

export async function fetchMessage(
  token: string,
  uid: string,
  folder = 'INBOX'
): Promise<FullMessage> {
  return apiRequest<FullMessage>(
    `/mail/message/${encodeURIComponent(uid)}?folder=${encodeURIComponent(folder)}`,
    token
  );
}

export function isTrashFolder(folder: string): boolean {
  return /(trash|lixeira)/i.test(folder);
}

export async function deleteMessage(token: string, uid: string, folder = 'INBOX'): Promise<void> {
  if (folder === 'INBOX') {
    await apiRequest<{ status: string }>(`/mail/message/${encodeURIComponent(uid)}`, token, {
      method: 'DELETE',
    });
    return;
  }
  // Rota com a pasta no caminho: um backend antigo responde 404 (e nunca apaga da INBOX por engano)
  try {
    await apiRequest<{ status: string }>(
      `/v1/admin/mail/pastas/${encodeURIComponent(folder)}/mensagens/${encodeURIComponent(uid)}`,
      token,
      { method: 'DELETE' }
    );
  } catch (err) {
    if (isMissingRoute(err)) {
      throw new Error('O backend ainda não permite excluir fora da caixa de entrada. Atualize o servidor.');
    }
    throw err;
  }
}

export async function sendWebmail(
  token: string,
  payload: WebmailSendPayload
): Promise<{ status: string; destinatario: string }> {
  return apiRequest<{ status: string; destinatario: string }>('/mail/send', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchEmailLogs(token: string, limit = 100): Promise<EmailLogItem[]> {
  const data = await apiRequest<{ items?: EmailLogItem[] }>(
    `/admin/emails/historico?limit=${encodeURIComponent(String(limit))}`,
    token
  );
  return Array.isArray(data.items) ? data.items : [];
}

export async function fetchEmailLogsPage(
  token: string,
  page = 1,
  perPage = 100
): Promise<Page<EmailLogItem>> {
  const qs = `page=${page}&per_page=${perPage}`;
  try {
    return toPage(await apiRequest(`/v1/admin/campanhas?${qs}`, token), perPage, page);
  } catch (err) {
    if (!isMissingRoute(err) || page > 1) throw err;
  }
  return toPage(await apiRequest(`/admin/emails/historico?limit=${perPage}`, token), perPage, page);
}

export async function dispatchCampaign(
  token: string,
  payload: CampaignSendPayload
): Promise<CampaignSendResult> {
  return apiRequest<CampaignSendResult>('/admin/emails/disparar', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function fetchAdminPedidos(
  token: string,
  filters?: { status_pedido?: string; nfe_status?: string; q?: string }
): Promise<PedidoAdmin[]> {
  const params = new URLSearchParams();
  if (filters?.status_pedido && filters.status_pedido !== 'all') {
    params.set('status_pedido', filters.status_pedido);
  }
  if (filters?.nfe_status && filters.nfe_status !== 'all') {
    params.set('nfe_status', filters.nfe_status);
  }
  if (filters?.q?.trim()) {
    params.set('q', filters.q.trim());
  }
  const qs = params.toString() ? `?${params.toString()}` : '';
  const data = await apiRequest<{ items?: PedidoAdmin[] }>(`/admin/pedidos${qs}`, token);
  return Array.isArray(data.items) ? data.items : [];
}

export async function fetchAdminPedidosPage(
  token: string,
  opts: {
    page?: number;
    perPage?: number;
    status_pedido?: string;
    nfe_status?: string;
    q?: string;
    sort?: string;
  } = {}
): Promise<Page<PedidoAdmin>> {
  const page = opts.page ?? 1;
  const perPage = opts.perPage ?? 100;
  const params = new URLSearchParams({ page: String(page), per_page: String(perPage) });
  if (opts.status_pedido && opts.status_pedido !== 'all') params.set('status_pedido', opts.status_pedido);
  if (opts.nfe_status && opts.nfe_status !== 'all') params.set('nfe_status', opts.nfe_status);
  if (opts.q?.trim()) params.set('q', opts.q.trim());
  if (opts.sort) params.set('sort', opts.sort);
  try {
    return toPage(await apiRequest(`/v1/admin/pedidos?${params.toString()}`, token), perPage, page);
  } catch (err) {
    if (!isMissingRoute(err) || page > 1) throw err;
  }
  const legacy = await fetchAdminPedidos(token, {
    status_pedido: opts.status_pedido,
    nfe_status: opts.nfe_status,
    q: opts.q,
  });
  return toPage({ items: legacy }, perPage, page);
}

export async function updateAdminPedido(
  token: string,
  pedidoId: string,
  payload: PedidoUpdatePayload
): Promise<PedidoAdmin> {
  const data = await apiRequest<{ pedido: PedidoAdmin }>(
    `/admin/pedidos/${encodeURIComponent(pedidoId)}`,
    token,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return data.pedido;
}
