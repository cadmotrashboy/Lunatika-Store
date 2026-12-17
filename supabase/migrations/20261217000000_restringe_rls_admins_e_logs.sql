-- Migration: restringe a leitura de admins_lunatika e logs_emails_lunatika
-- (as policies anteriores usavam USING (true): qualquer cliente logado lia tudo)

-- admins_lunatika: cada usuário só enxerga a própria linha
-- (suficiente para o painel e para as policies que fazem EXISTS nesta tabela)
DROP POLICY IF EXISTS "Permitir leitura de admins para usuarios autenticados" ON public.admins_lunatika;
DROP POLICY IF EXISTS "Usuario le apenas o proprio registro de admin" ON public.admins_lunatika;
CREATE POLICY "Usuario le apenas o proprio registro de admin"
  ON public.admins_lunatika
  FOR SELECT
  TO authenticated
  USING (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- logs_emails_lunatika: leitura apenas para administradores
DROP POLICY IF EXISTS "Permitir leitura de logs para usuarios autenticados" ON public.logs_emails_lunatika;
DROP POLICY IF EXISTS "Apenas admins leem logs de e-mails" ON public.logs_emails_lunatika;
CREATE POLICY "Apenas admins leem logs de e-mails"
  ON public.logs_emails_lunatika
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.admins_lunatika a
      WHERE lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

-- Remove o administrador que não pertence à loja
DELETE FROM public.admins_lunatika WHERE lower(email) = 'marketing@lunatika.com';
