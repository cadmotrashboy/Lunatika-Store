import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Inbox,
  LogIn,
  Mail,
  RefreshCw,
  Send,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import {
  BACKEND_URL,
  checkIsAdminUser,
  isSupabaseConfigured,
  supabase,
} from '../lib/supabase';
import { AuthModal } from './AuthModal';

interface EmailLog {
  id: string;
  destinatario: string;
  assunto: string;
  tipo: 'transacional' | 'marketing';
  status: 'enviado' | 'erro';
  erro_detalhe: string | null;
  enviado_em: string;
}

interface AdminMember {
  id?: string;
  email: string;
  nome?: string | null;
  criado_por?: string | null;
  criado_em?: string | null;
  fixo?: boolean;
}

const API_BASE_URL = BACKEND_URL;

export function AdminEmailsPage() {
  const [token, setToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [assunto, setAssunto] = useState('');
  const [conteudo, setConteudo] = useState('');
  const [modo, setModo] = useState<'teste' | 'todos'>('teste');
  const [emailTeste, setEmailTeste] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [logs, setLogs] = useState<EmailLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const [admins, setAdmins] = useState<AdminMember[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);
  const [newAdminNome, setNewAdminNome] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminSenha, setNewAdminSenha] = useState('');
  const [savingAdmin, setSavingAdmin] = useState(false);

  const fetchHistorico = useCallback(async (accessToken: string) => {
    setLoadingLogs(true);
    try {
      const resp = await fetch(`${API_BASE_URL}/admin/emails/historico`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const rawText = await resp.text();
      let data: { items?: EmailLog[]; detail?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as { items?: EmailLog[]; detail?: string }) : {};
      } catch {
        data = {};
      }
      if (!resp.ok) {
        throw new Error(data.detail || `Erro ${resp.status} ao carregar histórico.`);
      }
      setLogs(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? `Falha ao conectar com o backend (${API_BASE_URL}): ${err.message}`
            : 'Falha de conexão ou CORS ao buscar histórico.',
      });
    } finally {
      setLoadingLogs(false);
    }
  }, []);

  const fetchAdmins = useCallback(async (accessToken: string) => {
    setLoadingAdmins(true);
    try {
      const resp = await fetch(`${API_BASE_URL}/admin/admins`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const rawText = await resp.text();
      let data: { items?: AdminMember[]; detail?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!resp.ok) {
        throw new Error(data.detail || `Erro ${resp.status} ao listar administradores.`);
      }
      setAdmins(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? `Erro ao carregar equipe admin (${API_BASE_URL}): ${err.message}`
            : 'Falha ao carregar lista de administradores.',
      });
    } finally {
      setLoadingAdmins(false);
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
          void fetchHistorico(accessToken);
          void fetchAdmins(accessToken);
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
  }, [fetchAdmins, fetchHistorico]);

  const handleDisparar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSending(true);
    setFeedback(null);

    try {
      const resp = await fetch(`${API_BASE_URL}/admin/emails/disparar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          assunto,
          conteudo,
          modo,
          email_teste: modo === 'teste' ? emailTeste : null,
        }),
      });

      const rawText = await resp.text();
      let data: { detail?: string; enviados?: number; erros?: number; total?: number } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!resp.ok) {
        throw new Error(data.detail || `Erro ${resp.status} ao disparar campanha.`);
      }

      setFeedback({
        type: 'ok',
        text: `Disparo concluído: ${data.enviados ?? 0} enviado(s), ${data.erros ?? 0} erro(s) de ${data.total ?? 0} destinatário(s).`,
      });
      await fetchHistorico(token);
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? `Erro ao disparar (${API_BASE_URL}): ${err.message}`
            : 'Erro inesperado de conexão ou CORS ao disparar.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingAdmin(true);
    setFeedback(null);

    try {
      const resp = await fetch(`${API_BASE_URL}/admin/admins`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          nome: newAdminNome.trim() || null,
          email: newAdminEmail.trim(),
          senha: newAdminSenha.trim() || null,
        }),
      });
      const rawText = await resp.text();
      let data: { detail?: string; email?: string; auth_status?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!resp.ok) {
        throw new Error(data.detail || `Erro ${resp.status} ao cadastrar admin.`);
      }

      setFeedback({
        type: 'ok',
        text:
          data.auth_status === 'usuario_criado_no_auth'
            ? `Admin ${data.email} adicionado e conta criada no Supabase Auth.`
            : `Admin ${data.email} autorizado no sistema (${data.auth_status ?? 'ok'}).`,
      });
      setNewAdminNome('');
      setNewAdminEmail('');
      setNewAdminSenha('');
      await fetchAdmins(token);
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? `Erro ao adicionar admin: ${err.message}`
            : 'Falha ao adicionar novo administrador.',
      });
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleDeleteAdmin = async (emailToRemove: string) => {
    if (!token) return;
    setFeedback(null);
    try {
      const resp = await fetch(
        `${API_BASE_URL}/admin/admins/${encodeURIComponent(emailToRemove)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const rawText = await resp.text();
      let data: { detail?: string } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!resp.ok) {
        throw new Error(data.detail || `Erro ${resp.status} ao remover admin.`);
      }
      setFeedback({
        type: 'ok',
        text: `Administrador ${emailToRemove} removido.`,
      });
      await fetchAdmins(token);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao remover administrador.',
      });
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-black text-[#F5F5DC] flex flex-col items-center justify-center gap-3 p-6">
        <RefreshCw className="w-6 h-6 text-[#FFD700] animate-spin" />
        <p className="text-sm tracking-widest uppercase">Carregando santuário...</p>
      </div>
    );
  }

  if (!isSupabaseConfigured || !supabase) {
    return (
      <div className="min-h-screen bg-black text-[#F5F5DC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0A0A0A] border border-[#D30000] p-8 rounded text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-[#D30000] mx-auto" />
          <h1 className="text-xl font-bold tracking-wider uppercase text-[#FFD700]">
            Supabase Não Configurado
          </h1>
          <p className="text-sm text-[#F5F5DC]/80">
            Configure <code className="text-[#FFD700]">VITE_SUPABASE_URL</code> e{' '}
            <code className="text-[#FFD700]">VITE_SUPABASE_ANON_KEY</code> no arquivo{' '}
            <code className="text-[#FFD700]">.env</code> local para autenticar no painel de e-mails.
          </p>
          <a
            href="/"
            className="inline-flex items-center gap-2 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest px-5 py-3 rounded border border-[#D30000]"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar para a Loja
          </a>
        </div>
      </div>
    );
  }

  if (!token || !isAdmin) {
    return (
      <div className="min-h-screen bg-black text-[#F5F5DC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0A0A0A] border border-[#D30000] p-8 rounded text-center space-y-5">
          <ShieldAlert className="w-10 h-10 text-[#FFD700] mx-auto" />
          <h1 className="text-xl font-bold tracking-wider uppercase">Acesso Restrito</h1>
          <p className="text-sm text-[#F5F5DC]/80">
            {token ? (
              <>
                A conta <code className="text-[#FFD700]">{userEmail}</code> não tem permissão
                administrativa. Entre com <code className="text-[#FFD700]">marketing@lunatika.com.br</code>.
              </>
            ) : (
              <>
                Faça login na conta administrativa (<code className="text-[#FFD700]">marketing@lunatika.com.br</code>)
                para acessar o painel de campanhas e histórico de e-mails.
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
              className="inline-flex items-center gap-2 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest px-5 py-3 rounded border border-[#D30000] cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {token ? 'Trocar Conta' : 'Fazer Login'}
            </button>
            <a
              href="/"
              className="inline-flex items-center gap-2 border border-zinc-800 text-[#F5F5DC] text-xs uppercase tracking-widest px-5 py-3 rounded hover:border-[#FFD700]"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar para a Loja
            </a>
          </div>
        </div>

        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onAuthSuccess={() => {
            setAuthModalOpen(false);
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-[#F5F5DC] p-6 md:p-10">
      <div className="max-w-6xl mx-auto space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D30000] pb-5">
          <div className="flex items-center gap-3">
            <Mail className="w-7 h-7 text-[#FFD700]" />
            <div>
              <p className="text-xs uppercase tracking-[0.25em] text-[#FFD700]">
                Lunátika Store • Admin
              </p>
              <h1 className="text-2xl font-bold tracking-wide">Central de E-mails & Campanhas</h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="/mail"
              className="inline-flex items-center gap-2 text-xs uppercase tracking-widest bg-[#FFD700] text-black font-bold px-4 py-2 rounded border border-[#D30000]"
            >
              <Inbox className="w-4 h-4" />
              Webmail
            </a>
            <a
              href="/"
              className="inline-flex items-center gap-2 text-xs uppercase tracking-widest border border-[#D30000] px-4 py-2 rounded hover:bg-[#0A0A0A]"
            >
              <ArrowLeft className="w-4 h-4" />
              Loja
            </a>
          </div>
        </header>

        {feedback && (
          <div
            className={`p-4 rounded border text-sm ${
              feedback.type === 'ok'
                ? 'bg-[#0A0A0A] border-[#FFD700] text-[#FFD700]'
                : 'bg-[#0A0A0A] border-[#D30000] text-[#FF6B6B]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <section className="bg-[#0A0A0A] border border-[#D30000] rounded p-6">
          <h2 className="text-lg font-bold tracking-wider uppercase mb-4 text-[#FFD700]">
            Disparar Campanha Manual
          </h2>
          <form onSubmit={handleDisparar} className="space-y-4">
            <div>
              <label className="block text-xs uppercase tracking-widest mb-1.5">Assunto</label>
              <input
                type="text"
                required
                value={assunto}
                onChange={(e) => setAssunto(e.target.value)}
                placeholder="Ex: Nova Coleção Nocturne disponível"
                className="w-full bg-black border border-[#D30000]/60 rounded px-3 py-2.5 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs uppercase tracking-widest mb-1.5">
                  Público-alvo
                </label>
                <select
                  value={modo}
                  onChange={(e) => setModo(e.target.value as 'teste' | 'todos')}
                  className="w-full bg-black border border-[#D30000]/60 rounded px-3 py-2.5 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                >
                  <option value="teste">E-mail específico (Teste)</option>
                  <option value="todos">Todos os clientes (perfis_lunatika)</option>
                </select>
              </div>

              {modo === 'teste' && (
                <div>
                  <label className="block text-xs uppercase tracking-widest mb-1.5">
                    E-mail de Teste
                  </label>
                  <input
                    type="email"
                    required
                    value={emailTeste}
                    onChange={(e) => setEmailTeste(e.target.value)}
                    placeholder="cliente@exemplo.com"
                    className="w-full bg-black border border-[#D30000]/60 rounded px-3 py-2.5 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
                  />
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs uppercase tracking-widest mb-1.5">
                Conteúdo (Texto ou HTML)
              </label>
              <textarea
                required
                rows={6}
                value={conteudo}
                onChange={(e) => setConteudo(e.target.value)}
                placeholder="<p>Olá! Confira as novas relíquias da Lunátika Store...</p>"
                className="w-full bg-black border border-[#D30000]/60 rounded px-3 py-2.5 text-sm font-mono text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
              />
            </div>

            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-2 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest px-6 py-3 rounded border border-[#D30000] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {sending ? 'Disparando...' : 'Disparar E-mail'}
            </button>
          </form>
        </section>

        <section className="bg-[#0A0A0A] border border-[#D30000] rounded p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[#FFD700]" />
              <h2 className="text-lg font-bold tracking-wider uppercase text-[#FFD700]">
                Equipe Administrativa (Novos E-mails de Admin)
              </h2>
            </div>
            <button
              type="button"
              onClick={() => token && void fetchAdmins(token)}
              disabled={loadingAdmins}
              className="inline-flex items-center gap-2 text-xs uppercase tracking-widest border border-[#D30000] px-3 py-2 rounded hover:bg-black cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingAdmins ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
          </div>

          <form onSubmit={handleCreateAdmin} className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-6">
            <input
              type="text"
              value={newAdminNome}
              onChange={(e) => setNewAdminNome(e.target.value)}
              placeholder="Nome do sócio/admin"
              className="bg-black border border-[#D30000]/60 rounded px-3 py-2.5 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
            />
            <input
              type="email"
              required
              value={newAdminEmail}
              onChange={(e) => setNewAdminEmail(e.target.value)}
              placeholder="novo-admin@lunatika.com.br"
              className="bg-black border border-[#D30000]/60 rounded px-3 py-2.5 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
            />
            <input
              type="password"
              minLength={6}
              value={newAdminSenha}
              onChange={(e) => setNewAdminSenha(e.target.value)}
              placeholder="Senha inicial (opcional, mín. 6)"
              className="bg-black border border-[#D30000]/60 rounded px-3 py-2.5 text-sm text-[#F5F5DC] focus:outline-none focus:border-[#FFD700]"
            />
            <button
              type="submit"
              disabled={savingAdmin}
              className="inline-flex items-center justify-center gap-2 bg-[#FFD700] text-black font-bold text-xs uppercase tracking-widest px-4 py-2.5 rounded border border-[#D30000] hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {savingAdmin ? 'Salvando...' : 'Adicionar Admin'}
            </button>
          </form>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#D30000] text-xs uppercase tracking-wider text-[#FFD700]">
                  <th className="py-2.5 px-3">Nome</th>
                  <th className="py-2.5 px-3">E-mail</th>
                  <th className="py-2.5 px-3">Origem</th>
                  <th className="py-2.5 px-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody>
                {admins.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-5 text-center text-[#F5F5DC]/60">
                      {loadingAdmins ? 'Carregando equipe...' : 'Nenhum administrador listado.'}
                    </td>
                  </tr>
                ) : (
                  admins.map((admin) => (
                    <tr key={admin.email} className="border-b border-[#D30000]/25 hover:bg-black/60">
                      <td className="py-2.5 px-3">{admin.nome || 'Administrador'}</td>
                      <td className="py-2.5 px-3 font-mono text-xs text-[#FFD700]">{admin.email}</td>
                      <td className="py-2.5 px-3 text-xs uppercase text-[#F5F5DC]/70">
                        {admin.fixo ? 'Padrão' : admin.criado_por || 'Manual'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {admin.fixo || admin.email.toLowerCase() === (userEmail || '').toLowerCase() ? (
                          <span className="text-[11px] uppercase text-[#F5F5DC]/40">Protegido</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleDeleteAdmin(admin.email)}
                            className="inline-flex items-center gap-1 text-xs text-[#FF6B6B] hover:underline cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remover
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-[#0A0A0A] border border-[#D30000] rounded p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold tracking-wider uppercase text-[#FFD700]">
              Histórico de Disparos
            </h2>
            <button
              type="button"
              onClick={() => token && void fetchHistorico(token)}
              disabled={loadingLogs}
              className="inline-flex items-center gap-2 text-xs uppercase tracking-widest border border-[#D30000] px-3 py-2 rounded hover:bg-black cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#D30000] text-xs uppercase tracking-wider text-[#FFD700]">
                  <th className="py-3 px-3">Destinatário</th>
                  <th className="py-3 px-3">Assunto</th>
                  <th className="py-3 px-3">Tipo</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Data</th>
                </tr>
              </thead>
              <tbody>
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#F5F5DC]/60">
                      {loadingLogs ? 'Carregando registros...' : 'Nenhum e-mail registrado ainda.'}
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="border-b border-[#D30000]/25 hover:bg-black/60">
                      <td className="py-3 px-3 font-mono text-xs">{log.destinatario}</td>
                      <td className="py-3 px-3">{log.assunto}</td>
                      <td className="py-3 px-3 uppercase text-xs">{log.tipo}</td>
                      <td className="py-3 px-3">
                        {log.status === 'enviado' ? (
                          <span className="inline-flex items-center gap-1 text-[#FFD700] text-xs font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Enviado
                          </span>
                        ) : (
                          <span
                            title={log.erro_detalhe ?? 'Erro no envio'}
                            className="inline-flex items-center gap-1 text-[#FF6B6B] text-xs font-semibold"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Erro
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-[#F5F5DC]/75">
                        {log.enviado_em ? new Date(log.enviado_em).toLocaleString('pt-BR') : '-'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
