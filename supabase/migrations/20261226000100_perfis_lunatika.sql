-- ============================================================================
-- perfis_lunatika: perfil do cliente ligado a auth.users (PROPOSTA — revisar antes de aplicar)
-- Só cria/ajusta objetos; não apaga dados nem remove tabelas existentes.
-- ============================================================================

-- 1. Tabela (com e-mail, que o disparo de campanhas do backend precisa ler)
CREATE TABLE IF NOT EXISTS public.perfis_lunatika (
  id               UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email            TEXT NOT NULL DEFAULT '',
  nome_completo    TEXT NOT NULL DEFAULT '',
  cpf              TEXT DEFAULT '',
  telefone         TEXT DEFAULT '',
  endereco_padrao  TEXT DEFAULT '',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_perfis_lunatika_email ON public.perfis_lunatika (lower(email));

-- 2. Trigger: cria o perfil quando o usuário se cadastra (dados vêm de raw_user_meta_data)
CREATE OR REPLACE FUNCTION public.handle_new_user_lunatika()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.perfis_lunatika (id, email, nome_completo, cpf, telefone, endereco_padrao)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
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

-- 3. Perfis dos usuários que já existem (hoje são 2 e não têm perfil)
INSERT INTO public.perfis_lunatika (id, email, nome_completo, cpf, telefone, endereco_padrao)
SELECT
  u.id,
  COALESCE(u.email, ''),
  COALESCE(u.raw_user_meta_data ->> 'nome_completo', ''),
  COALESCE(u.raw_user_meta_data ->> 'cpf', ''),
  COALESCE(u.raw_user_meta_data ->> 'telefone', ''),
  COALESCE(u.raw_user_meta_data ->> 'endereco_padrao', '')
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- 4. RLS: o cliente lê, cria e edita apenas o próprio perfil
ALTER TABLE public.perfis_lunatika ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Cliente visualiza apenas o proprio perfil" ON public.perfis_lunatika;
CREATE POLICY "Cliente visualiza apenas o proprio perfil"
  ON public.perfis_lunatika FOR SELECT TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Cliente cria apenas o proprio perfil" ON public.perfis_lunatika;
CREATE POLICY "Cliente cria apenas o proprio perfil"
  ON public.perfis_lunatika FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Cliente atualiza apenas o proprio perfil" ON public.perfis_lunatika;
CREATE POLICY "Cliente atualiza apenas o proprio perfil"
  ON public.perfis_lunatika FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

-- 5. Permissões mínimas: anon não acessa; o cliente não pode trocar o próprio e-mail
--    (o disparo de campanhas usa essa coluna, então ela só pode vir de auth.users)
REVOKE ALL ON public.perfis_lunatika FROM anon;
REVOKE UPDATE ON public.perfis_lunatika FROM authenticated;
GRANT SELECT, INSERT ON public.perfis_lunatika TO authenticated;
GRANT UPDATE (nome_completo, cpf, telefone, endereco_padrao, updated_at)
  ON public.perfis_lunatika TO authenticated;

-- 6. vendas_lunatika: vínculo com o usuário e leitura dos próprios pedidos
--    (o app lê essa tabela filtrando por user_id; hoje a coluna não existe em produção)
ALTER TABLE public.vendas_lunatika
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_vendas_lunatika_user_id ON public.vendas_lunatika (user_id);

ALTER TABLE public.vendas_lunatika ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Cliente visualiza apenas os proprios pedidos" ON public.vendas_lunatika;
CREATE POLICY "Cliente visualiza apenas os proprios pedidos"
  ON public.vendas_lunatika FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
