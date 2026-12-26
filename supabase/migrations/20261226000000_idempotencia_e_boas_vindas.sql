-- Idempotência de pagamentos: a mesma Idempotency-Key devolve a mesma resposta, sem cobrar duas vezes.
CREATE TABLE IF NOT EXISTS public.idempotencia_lunatika (
  chave        TEXT PRIMARY KEY,
  escopo       TEXT NOT NULL,
  hash_corpo   TEXT NOT NULL,
  resposta     JSONB,
  criado_em    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_idempotencia_lunatika_criado_em
  ON public.idempotencia_lunatika (criado_em);

-- Só o backend (service_role) acessa; sem policies = nenhum acesso para anon/authenticated.
ALTER TABLE public.idempotencia_lunatika ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.idempotencia_lunatika FROM anon, authenticated;

-- Boas-vindas: permite ao backend confirmar que o e-mail pertence a uma conta criada há instantes.
CREATE OR REPLACE FUNCTION public.usuario_recente_por_email(p_email TEXT, p_minutos INT DEFAULT 30)
RETURNS TABLE (nome_completo TEXT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT COALESCE(u.raw_user_meta_data ->> 'nome_completo', '')::TEXT
  FROM auth.users u
  WHERE lower(u.email) = lower(p_email)
    AND u.created_at > now() - make_interval(mins => p_minutos)
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.usuario_recente_por_email(TEXT, INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.usuario_recente_por_email(TEXT, INT) TO service_role;
