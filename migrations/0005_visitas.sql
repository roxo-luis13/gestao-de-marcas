-- 0005: Visitas a clientes.
-- Cada visita guarda a data, a empresa, a transcrição do áudio (o áudio em si não é guardado) e o resumo
-- gerado pela IA. Toda a equipe liberada (tabela importadores) vê, busca e edita as visitas.

CREATE TABLE IF NOT EXISTS visitas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data date NOT NULL DEFAULT current_date,
  empresa text NOT NULL DEFAULT '',
  contato text,
  resumo text,
  assuntos text,
  proximos_passos text,
  oportunidades text,
  transcricao text,
  autor uuid DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE SET NULL,
  autor_email text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS visitas_data ON visitas (data DESC);
CREATE INDEX IF NOT EXISTS visitas_empresa ON visitas (lower(empresa));

REVOKE ALL ON visitas FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON visitas TO authenticated;
ALTER TABLE visitas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS equipe ON visitas;
CREATE POLICY equipe ON visitas FOR ALL TO authenticated
  USING ((SELECT public.eh_importador()))
  WITH CHECK ((SELECT public.eh_importador()));
