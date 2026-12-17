import { create } from 'zustand';
import type { Session, User } from '@supabase/supabase-js';
import { BACKEND_URL, isSupabaseConfigured, supabase } from '../lib/supabase';

export interface PerfilLunatika {
  id: string;
  nome_completo: string;
  cpf?: string;
  telefone: string;
  endereco_padrao: string;
}

export interface PedidoLunatika {
  id: string;
  transaction_id: string;
  customer_name: string;
  phone: string;
  value: number;
  status: string;
  rastreio: string | null;
  created_at: string;
}

interface SignUpPayload {
  email: string;
  password: string;
  nome_completo: string;
  cpf: string;
  telefone: string;
  cep: string;
  rua: string;
  numero: string;
  complemento?: string;
  bairro: string;
  cidade: string;
  estado: string;
}

interface AuthState {
  user: User | null;
  session: Session | null;
  profile: PerfilLunatika | null;
  orders: PedidoLunatika[];
  loading: boolean;
  initialized: boolean;
  error: string | null;

  initAuth: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<boolean>;
  signUp: (payload: SignUpPayload) => Promise<boolean>;
  signOut: () => Promise<void>;
  fetchProfileAndOrders: (userId: string) => Promise<void>;
  updateProfile: (
    updates: Pick<PerfilLunatika, 'nome_completo' | 'telefone' | 'endereco_padrao'>
  ) => Promise<boolean>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  session: null,
  profile: null,
  orders: [],
  loading: false,
  initialized: false,
  error: null,

  clearError: () => set({ error: null }),

  initAuth: async () => {
    if (get().initialized) return;

    if (!isSupabaseConfigured || !supabase) {
      set({ initialized: true });
      return;
    }

    const { data } = await supabase.auth.getSession();
    const session = data.session ?? null;
    const user = session?.user ?? null;

    set({ session, user, initialized: true });

    if (user) {
      await get().fetchProfileAndOrders(user.id);
    }

    supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      const nextUser = nextSession?.user ?? null;
      set({ session: nextSession, user: nextUser });
      if (nextUser) {
        await get().fetchProfileAndOrders(nextUser.id);
      } else {
        set({ profile: null, orders: [] });
      }
    });
  },

  fetchProfileAndOrders: async (userId: string) => {
    if (!supabase) return;
    set({ loading: true });

    const [profileRes, ordersRes] = await Promise.all([
      supabase
        .from('perfis_lunatika')
        .select('id, nome_completo, telefone, endereco_padrao')
        .eq('id', userId)
        .maybeSingle(),
      supabase
        .from('vendas_lunatika')
        .select('id, transaction_id, customer_name, phone, value, status, rastreio, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
    ]);

    set({
      profile: (profileRes.data as PerfilLunatika | null) ?? null,
      orders: (ordersRes.data as PedidoLunatika[] | null) ?? [],
      loading: false,
    });
  },

  signIn: async (email: string, password: string) => {
    if (!supabase) {
      set({
        error:
          'Supabase não configurado. Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env.',
      });
      return false;
    }

    set({ loading: true, error: null });
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      set({ loading: false, error: error.message });
      return false;
    }

    const user = data.user;
    set({ session: data.session, user, loading: false });
    if (user) {
      await get().fetchProfileAndOrders(user.id);
    }
    return true;
  },

  signUp: async ({
    email,
    password,
    nome_completo,
    cpf,
    telefone,
    cep,
    rua,
    numero,
    complemento,
    bairro,
    cidade,
    estado,
  }) => {
    if (!supabase) {
      set({
        error:
          'Supabase não configurado. Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env.',
      });
      return false;
    }

    const cleanCpf = cpf.replace(/\D/g, '');
    const cleanPhone = telefone.replace(/\D/g, '');
    const cleanCep = cep.replace(/\D/g, '');
    const compPart = complemento ? `, ${complemento}` : '';
    const endereco_padrao = `${rua}, ${numero}${compPart} - ${bairro}, ${cidade}/${estado} - CEP ${cleanCep}`;

    set({ loading: true, error: null });
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: 'https://lunatika.com.br',
        data: {
          nome_completo,
          cpf: cleanCpf,
          telefone: cleanPhone,
          endereco_padrao,
        },
      },
    });

    if (error) {
      set({ loading: false, error: error.message });
      return false;
    }

    // Garante persistência limpa em perfis_lunatika caso a sessão já esteja ativa
    if (data.user && data.session) {
      await supabase
        .from('perfis_lunatika')
        .upsert(
          {
            id: data.user.id,
            nome_completo,
            cpf: cleanCpf,
            telefone: cleanPhone,
            endereco_padrao,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'id' }
        );
    }

    // Dispara e-mail temático de boas-vindas no backend FastAPI (best-effort)
    fetch(`${BACKEND_URL}/emails/boas-vindas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, nome_completo }),
    }).catch(() => {});

    set({
      session: data.session ?? null,
      user: data.user ?? null,
      loading: false,
    });

    if (data.user) {
      await get().fetchProfileAndOrders(data.user.id);
    }
    return true;
  },

  updateProfile: async (updates) => {
    const user = get().user;
    if (!supabase || !user) return false;

    set({ loading: true, error: null });
    const { error } = await supabase
      .from('perfis_lunatika')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', user.id);

    if (error) {
      set({ loading: false, error: error.message });
      return false;
    }

    set({
      profile: { id: user.id, ...updates },
      loading: false,
    });
    return true;
  },

  signOut: async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    set({ user: null, session: null, profile: null, orders: [], error: null });
  },
}));
