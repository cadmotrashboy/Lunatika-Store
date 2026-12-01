-- ============================================================================
-- LUNÁTIKA STORE — SUPABASE AUTH, PERFIS, PEDIDOS E ROW LEVEL SECURITY (RLS)
-- Execute este script completo no SQL Editor do Supabase.
-- ============================================================================

-- 1. Tabela de Perfis vinculada ao auth.users
CREATE TABLE IF NOT EXISTS public.perfis_lunatika (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nome_completo TEXT NOT NULL DEFAULT '',
  cpf TEXT DEFAULT '',
  telefone TEXT DEFAULT '',
  endereco_padrao TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.perfis_lunatika
  ADD COLUMN IF NOT EXISTS cpf TEXT DEFAULT '';

-- 2. Função e Trigger para criar o perfil automaticamente ao cadastrar em auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user_lunatika()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.perfis_lunatika (id, nome_completo, cpf, telefone, endereco_padrao)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'nome_completo', ''),
    COALESCE(NEW.raw_user_meta_data ->> 'cpf', ''),
    COALESCE(NEW.raw_user_meta_data ->> 'telefone', ''),
    COALESCE(NEW.raw_user_meta_data ->> 'endereco_padrao', '')
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_lunatika ON auth.users;
CREATE TRIGGER on_auth_user_created_lunatika
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user_lunatika();

-- 3. Alteração na tabela vendas_lunatika para vincular pedidos ao usuário autenticado
ALTER TABLE public.vendas_lunatika
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_vendas_lunatika_user_id
  ON public.vendas_lunatika (user_id);

-- 4. Habilitar Row Level Security (RLS)
ALTER TABLE public.perfis_lunatika ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendas_lunatika ENABLE ROW LEVEL SECURITY;

-- 5. Políticas RLS — perfis_lunatika (usuário só lê e edita o próprio perfil)
DROP POLICY IF EXISTS "Cliente visualiza apenas o proprio perfil" ON public.perfis_lunatika;
CREATE POLICY "Cliente visualiza apenas o proprio perfil"
  ON public.perfis_lunatika
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Cliente atualiza apenas o proprio perfil" ON public.perfis_lunatika;
CREATE POLICY "Cliente atualiza apenas o proprio perfil"
  ON public.perfis_lunatika
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 6. Políticas RLS — vendas_lunatika (usuário só visualiza os próprios pedidos)
DROP POLICY IF EXISTS "Cliente visualiza apenas os proprios pedidos" ON public.vendas_lunatika;
CREATE POLICY "Cliente visualiza apenas os proprios pedidos"
  ON public.vendas_lunatika
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);
