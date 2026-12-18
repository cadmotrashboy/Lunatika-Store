import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, LogIn, ShieldAlert } from 'lucide-react';
import { checkIsAdminUser, isSupabaseConfigured, supabase } from '../../lib/supabase';
import { AuthModal } from '../../components/AuthModal';

export interface AdminAuthContext {
  token: string;
  userEmail: string;
  onSignOut: () => Promise<void>;
}

interface AdminGuardProps {
  children: (auth: AdminAuthContext) => ReactNode;
}

export function AdminGuard({ children }: AdminGuardProps) {
  const [token, setToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);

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
      } else {
        setIsAdmin(false);
        setCheckingAuth(false);
      }
    };

    supabase.auth
      .getSession()
      .then(({ data }) => {
        void syncSession(data.session?.access_token ?? null, data.session?.user?.email ?? null);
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
      if (session?.access_token) {
        setAuthModalOpen(false);
      }
      void syncSession(session?.access_token ?? null, session?.user?.email ?? null);
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  const handleSignOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setToken(null);
    setUserEmail(null);
    setIsAdmin(false);
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#0A0A0D] text-[#F4F4F6] flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-[#13131A] border border-white/10 p-8 text-center space-y-5">
          <img
            src="/brand/lobo_branco.png"
            alt="Lunátika"
            className="w-10 h-10 mx-auto opacity-85 animate-pulse"
          />
          <div className="space-y-2.5">
            <div className="h-3 w-36 mx-auto bg-[#1C1C26] animate-pulse" />
            <div className="h-2.5 w-48 mx-auto bg-[#1C1C26]/70 animate-pulse" />
          </div>
          <p className="font-sans text-[11px] uppercase tracking-[0.25em] text-[#A1A1AA]">
            Verificando credenciais do santuário…
          </p>
        </div>
      </div>
    );
  }

  if (!isSupabaseConfigured || !supabase) {
    return (
      <div className="min-h-screen bg-[#0A0A0D] text-[#F4F4F6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#13131A] border border-white/10 p-8 text-center space-y-5">
          <div className="w-12 h-12 mx-auto flex items-center justify-center bg-rose-950/50 border border-rose-500/30">
            <ShieldAlert className="w-6 h-6 text-rose-400" />
          </div>
          <div className="space-y-2">
            <p className="font-sans text-[11px] uppercase tracking-[0.25em] text-[#A1A1AA]">
              Configuração pendente
            </p>
            <h1 className="font-display text-xl tracking-[0.08em] text-[#F4F4F6]">
              Supabase não configurado
            </h1>
            <p className="font-sans text-sm leading-relaxed text-[#A1A1AA]">
              Defina <code className="text-[#FFD700] bg-[#1C1C26] px-1.5 py-0.5">VITE_SUPABASE_URL</code> e{' '}
              <code className="text-[#FFD700] bg-[#1C1C26] px-1.5 py-0.5">VITE_SUPABASE_ANON_KEY</code> no
              arquivo <code className="text-[#F4F4F6]">.env</code> para autenticar no painel.
            </p>
          </div>
          <a
            href="/"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 bg-[#FFD700] text-[#0A0A0D] font-sans font-bold text-xs uppercase tracking-[0.18em] px-6 py-3 transition-colors duration-200 hover:bg-[#F5F5DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar à vitrine
          </a>
        </div>
      </div>
    );
  }

  if (!token || !userEmail || !isAdmin) {
    return (
      <div className="min-h-screen bg-[#0A0A0D] text-[#F4F4F6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#13131A] border border-white/10 p-8 text-center space-y-6">
          <img
            src="/brand/lobo_branco.png"
            alt="Lunátika"
            className="w-11 h-11 mx-auto opacity-90"
          />
          <div className="space-y-2">
            <p className="font-sans text-[11px] uppercase tracking-[0.28em] text-[#FFD700]">
              Lunátika • Área Administrativa
            </p>
            <h1 className="font-display text-2xl tracking-[0.08em] text-[#F4F4F6]">
              Acesso Restrito
            </h1>
            <p className="font-sans text-sm leading-relaxed text-[#A1A1AA]">
              {token ? (
                <>
                  A conta <code className="text-[#F4F4F6] bg-[#1C1C26] px-1.5 py-0.5">{userEmail}</code> não
                  possui permissão administrativa. Troque para uma conta autorizada da equipe.
                </>
              ) : (
                <>
                  Autentique-se com sua conta administrativa para gerenciar pedidos, etiquetas,
                  webmail e campanhas da Lunátika Store.
                </>
              )}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={async () => {
                if (token && supabase) {
                  await supabase.auth.signOut();
                }
                setAuthModalOpen(true);
              }}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 bg-[#FFD700] text-[#0A0A0D] font-sans font-bold text-xs uppercase tracking-[0.18em] px-6 py-3 transition-colors duration-200 hover:bg-[#F5F5DC] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
            >
              <LogIn className="w-4 h-4" />
              {token ? 'Trocar conta' : 'Entrar no painel'}
            </button>
            <a
              href="/"
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 border border-white/10 bg-[#1C1C26]/60 text-[#F4F4F6] font-sans text-xs uppercase tracking-[0.16em] px-5 py-3 transition-colors duration-200 hover:border-white/25 hover:bg-[#1C1C26] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFD700]"
            >
              <ArrowLeft className="w-4 h-4" />
              Voltar à loja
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

  return <>{children({ token, userEmail, onSignOut: handleSignOut })}</>;
}
