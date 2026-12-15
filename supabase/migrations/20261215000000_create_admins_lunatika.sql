-- Migration: Tabela de administradores autorizados da Lunátika Store
CREATE TABLE IF NOT EXISTS public.admins_lunatika (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  nome text,
  criado_por text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admins_lunatika_email
  ON public.admins_lunatika (lower(email));

-- E-mails administradores iniciais
INSERT INTO public.admins_lunatika (email, nome, criado_por)
VALUES
  ('marketing@lunatika.com', 'Marketing Lunátika', 'seed'),
  ('marketing@lunatika.com.br', 'Marketing Lunátika BR', 'seed')
ON CONFLICT (email) DO NOTHING;

ALTER TABLE public.admins_lunatika ENABLE ROW LEVEL SECURITY;

-- Usuários autenticados podem consultar se seu e-mail está na lista de admins
DROP POLICY IF EXISTS "Permitir leitura de admins para usuarios autenticados" ON public.admins_lunatika;
CREATE POLICY "Permitir leitura de admins para usuarios autenticados"
  ON public.admins_lunatika
  FOR SELECT
  TO authenticated
  USING (true);

-- Escrita apenas via service_role (backend FastAPI)
DROP POLICY IF EXISTS "Permitir gerencia de admins pelo backend service_role" ON public.admins_lunatika;
CREATE POLICY "Permitir gerencia de admins pelo backend service_role"
  ON public.admins_lunatika
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);
