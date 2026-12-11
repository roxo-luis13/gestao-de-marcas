-- 0003: ToDo compartilhado pela equipe.
-- Todos os usuários liberados (tabela importadores) veem e editam as MESMAS listas e tarefas, e as alterações
-- chegam na hora para os outros (Supabase Realtime). Cada lista/tarefa é uma linha, para que duas pessoas
-- mexendo em tarefas diferentes ao mesmo tempo não apaguem a alteração uma da outra.

CREATE TABLE IF NOT EXISTS todo_itens (
  id text PRIMARY KEY,
  tipo text NOT NULL CHECK (tipo IN ('lista', 'tarefa')),
  dados jsonb NOT NULL,
  ordem integer NOT NULL DEFAULT 0,       -- posição das listas na lateral
  cliente text,                           -- aba do navegador que gravou (para ignorar o próprio eco)
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON todo_itens FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON todo_itens TO authenticated;
ALTER TABLE todo_itens ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS equipe ON todo_itens;
CREATE POLICY equipe ON todo_itens FOR ALL TO authenticated
  USING ((SELECT public.eh_importador()))
  WITH CHECK ((SELECT public.eh_importador()));

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE todo_itens;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Junta as tarefas que cada pessoa já tinha guardado (todo_estado) na lista comum.
INSERT INTO todo_itens (id, tipo, dados, ordem)
SELECT DISTINCT ON (l->>'id') l->>'id', 'lista', l, (x.ord - 1)::int
FROM todo_estado e, jsonb_array_elements(e.dados->'listas') WITH ORDINALITY AS x(l, ord)
WHERE l->>'id' IS NOT NULL
ORDER BY l->>'id', x.ord
ON CONFLICT (id) DO NOTHING;

INSERT INTO todo_itens (id, tipo, dados)
SELECT DISTINCT ON (t->>'id') t->>'id', 'tarefa', t
FROM todo_estado e, jsonb_array_elements(e.dados->'tarefas') AS t
WHERE t->>'id' IS NOT NULL
ORDER BY t->>'id'
ON CONFLICT (id) DO NOTHING;

NOTIFY pgrst, 'reload schema';
