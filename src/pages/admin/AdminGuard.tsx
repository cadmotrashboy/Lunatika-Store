import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, LogIn, RefreshCw, ShieldAlert } from 'lucide-react';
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
            <code className="text-[#FFD700]">.env</code> local para autenticar no painel.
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

  if (!token || !userEmail || !isAdmin) {
    return (
      <div className="min-h-screen bg-black text-[#F5F5DC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#0A0A0A] border border-[#D30000] p-8 text-center space-y-5">
          <ShieldAlert className="w-10 h-10 text-[#D30000] mx-auto" />
          <h1 className="text-lg font-bold uppercase tracking-wider">Acesso Restrito</h1>
          <p className="text-sm text-[#F5F5DC]/80">
            {token ? (
              <>
                A conta <code className="text-[#FFD700]">{userEmail}</code> não possui permissão
                administrativa. Entre com uma conta autorizada da Lunátika Store.
              </>
            ) : (
              <>
                Faça login com sua conta administrativa para acessar o painel{' '}
                <code className="text-[#FFD700]">LUNÁTIKA // ADMIN</code>.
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

  return <>{children({ token, userEmail, onSignOut: handleSignOut })}</>;
}
