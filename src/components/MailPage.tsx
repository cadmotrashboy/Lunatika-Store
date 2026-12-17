import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Inbox,
  LogIn,
  Mail,
  PenSquare,
  RefreshCw,
  Reply,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  BACKEND_URL,
  checkIsAdminUser,
  isSupabaseConfigured,
  supabase,
} from '../lib/supabase';
import { AuthModal } from './AuthModal';

interface InboxItem {
  uid: string;
  remetente: string;
  assunto: string;
  data: string;
  lido: boolean;
  resumo: string;
}

interface FullMessage {
  uid: string;
  remetente: string;
  assunto: string;
  data: string;
  message_id?: string;
  texto: string;
  html: string;
}

interface SentItem {
  id: string;
  destinatario: string;
  assunto: string;
  tipo: string;
  status: string;
  erro_detalhe: string | null;
  enviado_em: string;
}

function sanitizeEmailHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  return rawHtml
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son\w+="[^"]*"/gi, '')
    .replace(/\son\w+='[^']*'/gi, '')
    .replace(/javascript:/gi, '');
}

function extractEmailAddress(raw: string): string {
  const match = raw.match(/<([^>]+)>/);
  return (match ? match[1] : raw).trim();
}

export function MailPage() {
  const [token, setToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [tab, setTab] = useState<'inbox' | 'sent'>('inbox');
  const [search, setSearch] = useState('');
  const [inbox, setInbox] = useState<InboxItem[]>([]);
  const [sent, setSent] = useState<SentItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<FullMessage | null>(null);
  const [loadingMessage, setLoadingMessage] = useState(false);
  const [selectedSent, setSelectedSent] = useState<SentItem | null>(null);

  const [composeOpen, setComposeOpen] = useState(false);
  const [toEmail, setToEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [useTemplate, setUseTemplate] = useState(true);
  const [inReplyTo, setInReplyTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 4500);
  };

  const fetchInbox = useCallback(async (accessToken: string) => {
    setLoadingList(true);
    try {
      const resp = await fetch(`${BACKEND_URL}/mail/inbox?limit=30`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const rawText = await resp.text();
      let data: { items?: InboxItem[]; detail?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!resp.ok) throw new Error(data.detail || 'Erro ao carregar caixa de entrada.');
      setInbox(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      showToast(
        'err',
        err instanceof Error ? err.message : 'Falha de conexão ou CORS ao carregar inbox.'
      );
    } finally {
      setLoadingList(false);
    }
  }, []);

  const fetchSent = useCallback(async (accessToken: string) => {
    setLoadingList(true);
    try {
      const resp = await fetch(`${BACKEND_URL}/mail/sent`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const rawText = await resp.text();
      let data: { items?: SentItem[]; detail?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!resp.ok) throw new Error(data.detail || 'Erro ao carregar enviados.');
      setSent(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      showToast(
        'err',
        err instanceof Error ? err.message : 'Falha de conexão ou CORS ao carregar enviados.'
      );
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setCheckingAuth(false);
      return;
    }
    let active = true;
    const syncSession = async (accessToken: string | null, email: string | null) => {
      if (!active) return;
      setToken(accessToken);
      setUserEmail(email);
      if (accessToken && email) {
        const authorized = await checkIsAdminUser(email);
        if (!active) return;
        setIsAdmin(authorized);
        setCheckingAuth(false);
        if (authorized) {
          void fetchInbox(accessToken);
          void fetchSent(accessToken);
        }
      } else {
        setIsAdmin(false);
        setCheckingAuth(false);
      }
    };

    supabase.auth
      .getSession()
      .then(({ data }) => {
        const accessToken = data.session?.access_token ?? null;
        const email = data.session?.user?.email ?? null;
        void syncSession(accessToken, email);
      })
      .catch(() => {
        if (!active) return;
        setToken(null);
        setUserEmail(null);
        setIsAdmin(false);
        setCheckingAuth(false);
      });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const accessToken = session?.access_token ?? null;
      const email = session?.user?.email ?? null;
      if (accessToken) {
        setAuthModalOpen(false);
      }
      void syncSession(accessToken, email);
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [fetchInbox, fetchSent]);

  const handleSelectInbox = async (item: InboxItem) => {
    if (!token) return;
    setSelectedSent(null);
    setSelectedUid(item.uid);
    setLoadingMessage(true);
    try {
      const resp = await fetch(`${BACKEND_URL}/mail/message/${encodeURIComponent(item.uid)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || 'Erro ao abrir e-mail.');
      setSelectedMessage(data as FullMessage);
      setInbox((prev) => prev.map((m) => (m.uid === item.uid ? { ...m, lido: true } : m)));
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Erro ao abrir e-mail.');
    } finally {
      setLoadingMessage(false);
    }
  };

  const handleDelete = async (uid: string) => {
    if (!token) return;
    try {
      const resp = await fetch(`${BACKEND_URL}/mail/message/${encodeURIComponent(uid)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || 'Erro ao excluir e-mail.');
      setInbox((prev) => prev.filter((m) => m.uid !== uid));
      if (selectedUid === uid) {
        setSelectedUid(null);
        setSelectedMessage(null);
      }
      showToast('ok', 'E-mail movido para a lixeira.');
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Falha ao excluir.');
    }
  };

  const handleReply = () => {
    if (!selectedMessage) return;
    setToEmail(extractEmailAddress(selectedMessage.remetente));
    setSubject(
      selectedMessage.assunto.toLowerCase().startsWith('re:')
        ? selectedMessage.assunto
        : `Re: ${selectedMessage.assunto}`
    );
    setInReplyTo(selectedMessage.message_id || null);
    setBody('');
    setComposeOpen(true);
  };

  const handleOpenCompose = () => {
    setToEmail('');
    setSubject('');
    setBody('');
    setInReplyTo(null);
    setUseTemplate(true);
    setComposeOpen(true);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSending(true);
    try {
      const resp = await fetch(`${BACKEND_URL}/mail/send`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          destinatario: toEmail,
          assunto: subject,
          corpo: body,
          usar_template_lunatika: useTemplate,
          in_reply_to: inReplyTo,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.detail || 'Erro ao enviar e-mail.');
      showToast('ok', `E-mail enviado para ${toEmail}.`);
      setComposeOpen(false);
      void fetchSent(token);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Falha ao enviar e-mail.');
    } finally {
      setSending(false);
    }
  };

  const unreadCount = useMemo(() => inbox.filter((m) => !m.lido).length, [inbox]);

  const filteredInbox = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return inbox;
    return inbox.filter(
      (m) =>
        m.assunto.toLowerCase().includes(q) ||
        m.remetente.toLowerCase().includes(q) ||
        m.resumo.toLowerCase().includes(q)
    );
  }, [inbox, search]);

  const filteredSent = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sent;
    return sent.filter(
      (m) =>
        m.assunto.toLowerCase().includes(q) || m.destinatario.toLowerCase().includes(q)
    );
  }, [sent, search]);

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-black text-[#F5F5DC] flex flex-col items-center justify-center gap-3 p-6">
        <RefreshCw className="w-6 h-6 text-[#FFD700] animate-spin" />
        <p className="text-xs uppercase tracking-[0.25em]">Carregando santuário...</p>
      </div>
    );
  }

  if (!isSupabaseConfigured || !supabase) {
    return (
      <div className="min-h-screen bg-black text-[#F5F5DC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0A0A0A] border border-[#D30000] p-8 text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-[#D30000] mx-auto" />
          <h1 className="text-lg font-bold uppercase tracking-wider text-[#FFD700]">
            Supabase Não Configurado
          </h1>
          <p className="text-sm text-[#F5F5DC]/80">
            Configure <code className="text-[#FFD700]">VITE_SUPABASE_URL</code> e{' '}
            <code className="text-[#FFD700]">VITE_SUPABASE_ANON_KEY</code> no arquivo{' '}
            <code className="text-[#FFD700]">.env</code> local para acessar o webmail.
          </p>
          <a
            href="/"
            className="inline-flex items-center gap-2 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest px-5 py-3"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar à Loja
          </a>
        </div>
      </div>
    );
  }

  if (!token || !isAdmin) {
    return (
      <div className="min-h-screen bg-black text-[#F5F5DC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0A0A0A] border border-[#D30000] p-8 text-center space-y-5">
          <ShieldAlert className="w-10 h-10 text-[#D30000] mx-auto" />
          <h1 className="text-lg font-bold uppercase tracking-wider">Acesso Restrito</h1>
          <p className="text-sm text-[#F5F5DC]/75">
            {token ? (
              <>
                A conta <code className="text-[#FFD700]">{userEmail}</code> não tem permissão
                administrativa. Entre com <code className="text-[#FFD700]">marketing@lunatika.com.br</code>.
              </>
            ) : (
              <>
                Autentique-se como administrador (<code className="text-[#FFD700]">marketing@lunatika.com.br</code>)
                para acessar o webmail.
              </>
            )}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={async () => {
                if (token && supabase) {
                  await supabase.auth.signOut();
                }
                setAuthModalOpen(true);
              }}
              className="inline-flex items-center gap-2 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest px-5 py-3 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {token ? 'Trocar Conta' : 'Fazer Login'}
            </button>
            <a
              href="/"
              className="inline-flex items-center gap-2 border border-zinc-800 text-[#F5F5DC] text-xs uppercase tracking-widest px-5 py-3 hover:border-[#FFD700]"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar à Loja
            </a>
          </div>
        </div>
        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onAuthSuccess={() => setAuthModalOpen(false)}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-[#F5F5DC] flex flex-col">
      {/* Topbar */}
      <header className="h-14 border-b border-zinc-800 bg-[#0A0A0A] px-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Mail className="w-5 h-5 text-[#FFD700]" />
          <span className="text-xs uppercase tracking-[0.2em] font-bold">
            Lunátika Webmail • marketing@lunatika.com.br
          </span>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/admin/emails"
            className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest border border-zinc-800 px-3 py-1.5 hover:border-[#FFD700]"
          >
            Campanhas
          </a>
          <a
            href="/"
            className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest border border-zinc-800 px-3 py-1.5 hover:border-[#FFD700]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Loja
          </a>
        </div>
      </header>

      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 border text-xs uppercase tracking-wider ${
            toast.type === 'ok'
              ? 'bg-[#0A0A0A] border-[#FFD700] text-[#FFD700]'
              : 'bg-[#0A0A0A] border-[#D30000] text-[#FF6B6B]'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* 3-Column Layout */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-12 min-h-0">
        {/* Barra Lateral Esquerda */}
        <aside className="md:col-span-2 border-b md:border-b-0 md:border-r border-zinc-800 bg-[#0A0A0A] p-4 flex flex-col gap-3">
          <button
            type="button"
            onClick={handleOpenCompose}
            className="w-full inline-flex items-center justify-center gap-2 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest py-3 px-4 cursor-pointer hover:opacity-90"
          >
            <PenSquare className="w-4 h-4" />
            Escrever
          </button>

          <nav className="flex md:flex-col gap-1.5 mt-2">
            <button
              type="button"
              onClick={() => {
                setTab('inbox');
                setSelectedSent(null);
              }}
              className={`flex-1 md:flex-none flex items-center justify-between px-3 py-2.5 text-xs uppercase tracking-wider border cursor-pointer ${
                tab === 'inbox'
                  ? 'border-[#FFD700] bg-black text-[#FFD700]'
                  : 'border-zinc-800 text-[#F5F5DC]/80 hover:border-zinc-700'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Inbox className="w-4 h-4" />
                Entrada
              </span>
              {unreadCount > 0 && (
                <span className="bg-[#D30000] text-white text-[10px] font-bold px-1.5 py-0.5">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('sent');
                setSelectedMessage(null);
                setSelectedUid(null);
              }}
              className={`flex-1 md:flex-none flex items-center gap-2 px-3 py-2.5 text-xs uppercase tracking-wider border cursor-pointer ${
                tab === 'sent'
                  ? 'border-[#FFD700] bg-black text-[#FFD700]'
                  : 'border-zinc-800 text-[#F5F5DC]/80 hover:border-zinc-700'
              }`}
            >
              <Send className="w-4 h-4" />
              Enviados
            </button>

            <button
              type="button"
              onClick={() => {
                if (!token) return;
                if (tab === 'inbox') void fetchInbox(token);
                else void fetchSent(token);
              }}
              disabled={loadingList}
              className="flex items-center justify-center gap-2 px-3 py-2.5 text-xs uppercase tracking-wider border border-zinc-800 text-[#F5F5DC]/80 hover:border-[#FFD700] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
              Sync
            </button>
          </nav>
        </aside>

        {/* Lista Central */}
        <section className="md:col-span-4 border-b md:border-b-0 md:border-r border-zinc-800 bg-black flex flex-col min-h-[320px] max-h-[calc(100vh-3.5rem)]">
          <div className="p-3 border-b border-zinc-800 bg-[#0A0A0A]">
            <div className="relative">
              <Search className="w-4 h-4 text-[#F5F5DC]/50 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por assunto ou remetente..."
                className="w-full bg-black border border-zinc-800 pl-9 pr-3 py-2 text-xs text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-zinc-800">
            {tab === 'inbox' ? (
              filteredInbox.length === 0 ? (
                <p className="p-6 text-xs text-center text-[#F5F5DC]/50">
                  {loadingList ? 'Sincronizando...' : 'Nenhum e-mail na caixa de entrada.'}
                </p>
              ) : (
                filteredInbox.map((item) => (
                  <button
                    key={item.uid}
                    type="button"
                    onClick={() => void handleSelectInbox(item)}
                    className={`w-full text-left p-4 hover:bg-[#0A0A0A] transition-colors cursor-pointer ${
                      selectedUid === item.uid ? 'bg-[#0A0A0A] border-l-2 border-l-[#FFD700]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-xs font-semibold truncate flex items-center gap-2">
                        {!item.lido && <span className="w-2 h-2 bg-[#D30000] inline-block shrink-0" />}
                        {item.remetente}
                      </span>
                    </div>
                    <p className={`text-sm truncate ${!item.lido ? 'font-bold text-[#FFD700]' : 'text-[#F5F5DC]'}`}>
                      {item.assunto}
                    </p>
                    <p className="text-xs text-[#F5F5DC]/60 truncate mt-1">{item.resumo}</p>
                  </button>
                ))
              )
            ) : filteredSent.length === 0 ? (
              <p className="p-6 text-xs text-center text-[#F5F5DC]/50">
                {loadingList ? 'Carregando...' : 'Nenhum e-mail enviado registrado.'}
              </p>
            ) : (
              filteredSent.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedSent(item)}
                  className={`w-full text-left p-4 hover:bg-[#0A0A0A] cursor-pointer ${
                    selectedSent?.id === item.id ? 'bg-[#0A0A0A] border-l-2 border-l-[#FFD700]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-mono truncate">{item.destinatario}</span>
                    <span
                      className={`text-[10px] uppercase px-1.5 py-0.5 ${
                        item.status === 'enviado' ? 'text-[#FFD700]' : 'text-[#D30000]'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <p className="text-sm truncate">{item.assunto}</p>
                  <p className="text-[11px] text-[#F5F5DC]/50 mt-1">
                    {new Date(item.enviado_em).toLocaleString('pt-BR')}
                  </p>
                </button>
              ))
            )}
          </div>
        </section>

        {/* Painel de Leitura (Direita) */}
        <main className="md:col-span-6 bg-[#0A0A0A] flex flex-col min-h-[360px] max-h-[calc(100vh-3.5rem)]">
          {loadingMessage ? (
            <div className="flex-1 flex items-center justify-center text-xs uppercase tracking-widest text-[#F5F5DC]/60">
              Carregando mensagem...
            </div>
          ) : selectedMessage ? (
            <>
              <div className="p-5 border-b border-zinc-800 flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-lg font-bold text-[#FFD700]">{selectedMessage.assunto}</h2>
                  <p className="text-xs text-[#F5F5DC]/80">De: {selectedMessage.remetente}</p>
                  <p className="text-[11px] text-[#F5F5DC]/50">{selectedMessage.data}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleReply}
                    className="inline-flex items-center gap-1.5 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-wider px-3 py-2 cursor-pointer"
                  >
                    <Reply className="w-3.5 h-3.5" />
                    Responder
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(selectedMessage.uid)}
                    className="inline-flex items-center gap-1.5 border border-[#D30000] text-[#D30000] text-xs uppercase tracking-wider px-3 py-2 hover:bg-[#D30000] hover:text-white cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Excluir
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-5 bg-black">
                {selectedMessage.html ? (
                  <div
                    className="prose prose-invert max-w-none text-sm text-[#F5F5DC]"
                    dangerouslySetInnerHTML={{ __html: sanitizeEmailHtml(selectedMessage.html) }}
                  />
                ) : (
                  <pre className="whitespace-pre-wrap font-sans text-sm text-[#F5F5DC]">
                    {selectedMessage.texto || '(Mensagem sem conteúdo)'}
                  </pre>
                )}
              </div>
            </>
          ) : selectedSent ? (
            <div className="p-6 space-y-4">
              <h2 className="text-lg font-bold text-[#FFD700]">{selectedSent.assunto}</h2>
              <div className="border border-zinc-800 bg-black p-4 text-xs space-y-2">
                <p><strong>Para:</strong> {selectedSent.destinatario}</p>
                <p><strong>Tipo:</strong> {selectedSent.tipo}</p>
                <p><strong>Status:</strong> {selectedSent.status}</p>
                <p><strong>Data:</strong> {new Date(selectedSent.enviado_em).toLocaleString('pt-BR')}</p>
                {selectedSent.erro_detalhe && (
                  <p className="text-[#D30000]"><strong>Erro:</strong> {selectedSent.erro_detalhe}</p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-xs uppercase tracking-widest text-[#F5F5DC]/40">
              Selecione um e-mail para ler
            </div>
          )}
        </main>
      </div>

      {/* Modal Escrever E-mail */}
      {composeOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#0A0A0A] border border-zinc-800 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-bold uppercase tracking-widest text-[#FFD700]">
                {inReplyTo ? 'Responder E-mail' : 'Novo E-mail'}
              </h3>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                className="text-[#F5F5DC]/60 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSend} className="space-y-4">
              <div>
                <label className="block text-[11px] uppercase tracking-widest mb-1">Para</label>
                <input
                  type="email"
                  required
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  placeholder="cliente@exemplo.com"
                  className="w-full bg-black border border-zinc-800 px-3 py-2 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-widest mb-1">Assunto</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Assunto do e-mail"
                  className="w-full bg-black border border-zinc-800 px-3 py-2 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                />
              </div>
              <div>
                <label className="block text-[11px] uppercase tracking-widest mb-1">Mensagem</label>
                <textarea
                  required
                  rows={7}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Escreva sua mensagem (aceita HTML)..."
                  className="w-full bg-black border border-zinc-800 px-3 py-2 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                />
              </div>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={useTemplate}
                  onChange={(e) => setUseTemplate(e.target.checked)}
                  className="accent-[#FFD700]"
                />
                Aplicar template visual da Lunátika
              </label>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setComposeOpen(false)}
                  className="px-4 py-2 text-xs uppercase tracking-widest border border-zinc-800 hover:border-zinc-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex items-center gap-2 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest px-5 py-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sending ? 'Enviando...' : 'Enviar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
