-- Conquistas: catálogo de referência, leitura somente por contas autenticadas (papel explícito)
DROP POLICY IF EXISTS "Achievements are viewable by authenticated users" ON public.achievements;
CREATE POLICY "Achievements catalog readable by signed-in users" ON public.achievements
  FOR SELECT TO authenticated USING (true);

-- Resultados de testes: gravados apenas pela função do servidor (service_role ignora RLS)
DROP POLICY IF EXISTS "System can insert test results" ON public.test_results;
REVOKE INSERT ON public.test_results FROM PUBLIC, anon, authenticated;

-- Conversas: o criador precisa ser o próprio usuário autenticado
DROP POLICY IF EXISTS "Authenticated users can create conversations" ON public.conversations;
CREATE POLICY "Users create conversations as themselves" ON public.conversations
  FOR INSERT TO authenticated
  WITH CHECK (created_by = (select auth.uid()) AND type IN ('direct','group'));