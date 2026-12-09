-- 0002: importação pelo próprio site (com login) e ToDo guardado na nuvem.
--
-- Quem só consulta continua usando a chave pública (papel anon), SOMENTE LEITURA.
-- Para importar, a pessoa entra com e-mail e senha (Supabase Auth) e precisa estar na tabela
-- "importadores". As gravações passam só pelas funções imp_* abaixo, que conferem isso.

-- Chave de cada documento (mesma regra do app: número; nas NFs, bloco|número), para substituir
-- sem duplicar quando o mesmo documento aparece em outro arquivo.
ALTER TABLE propostas ADD COLUMN IF NOT EXISTS chave text GENERATED ALWAYS AS (COALESCE("numero", '')) STORED;
ALTER TABLE pedidos ADD COLUMN IF NOT EXISTS chave text GENERATED ALWAYS AS (COALESCE("numero", '')) STORED;
ALTER TABLE notas ADD COLUMN IF NOT EXISTS chave text GENERATED ALWAYS AS (COALESCE("bloco", '') || '|' || COALESCE("numero", '')) STORED;
CREATE INDEX IF NOT EXISTS ix_propostas_chave ON propostas (chave);
CREATE INDEX IF NOT EXISTS ix_pedidos_chave ON pedidos (chave);
CREATE INDEX IF NOT EXISTS ix_notas_chave ON notas (chave);

-- ---------------------------------------------------------------------------
-- Quem pode importar
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS importadores (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  criado_em timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON importadores FROM anon, authenticated;
ALTER TABLE importadores ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.eh_importador()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$ SELECT EXISTS (SELECT 1 FROM public.importadores WHERE user_id = auth.uid()) $$;

-- Confere a permissão e devolve o nome da tabela (só as três bases são aceitas).
CREATE OR REPLACE FUNCTION public._imp_tabela(tipo text)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.eh_importador() THEN
    RAISE EXCEPTION 'Sem permissão para importar. Peça para liberarem o seu usuário.' USING ERRCODE = '42501';
  END IF;
  IF tipo IN ('propostas', 'pedidos', 'notas') THEN RETURN tipo; END IF;
  RAISE EXCEPTION 'Base desconhecida: %', tipo;
END $$;

-- Apaga as linhas que vieram antes deste mesmo arquivo.
CREATE OR REPLACE FUNCTION public.imp_apagar_arquivo(tipo text, arquivo text)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE t text := public._imp_tabela(tipo); n integer;
BEGIN
  EXECUTE format('DELETE FROM public.%I WHERE arquivo = $1', t) USING arquivo;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Insere um lote de linhas (jsonb: lista de objetos com as colunas da tabela, inclusive "arquivo").
CREATE OR REPLACE FUNCTION public.imp_inserir(tipo text, linhas jsonb)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE t text := public._imp_tabela(tipo); cols text; n integer;
BEGIN
  SELECT string_agg(quote_ident(column_name), ',' ORDER BY ordinal_position) INTO cols
  FROM information_schema.columns
  WHERE table_schema = 'public' AND table_name = t AND column_name NOT IN ('id', 'chave');
  EXECUTE format('INSERT INTO public.%I (%s) SELECT %s FROM jsonb_populate_recordset(NULL::public.%I, $1)', t, cols, cols, t)
    USING linhas;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- Documentos deste arquivo que estavam em OUTRO arquivo: a versão antiga sai (sem duplicar).
CREATE OR REPLACE FUNCTION public.imp_substituir(tipo text, arquivo text, chaves text[])
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE t text := public._imp_tabela(tipo); n integer;
BEGIN
  EXECUTE format('DELETE FROM public.%I WHERE chave = ANY($1) AND arquivo <> $2', t) USING chaves, arquivo;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.imp_registrar_arquivo(nome text, tipo text, hash text, tamanho bigint, modificado text, linhas integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public._imp_tabela(tipo);
  INSERT INTO public.arquivos (nome, tipo, hash, tamanho, modificado_em, importado_em, linhas)
  VALUES (nome, tipo, hash, tamanho, modificado, to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), linhas)
  ON CONFLICT ON CONSTRAINT arquivos_pkey DO UPDATE SET tipo = excluded.tipo, hash = excluded.hash, tamanho = excluded.tamanho,
    modificado_em = excluded.modificado_em, importado_em = excluded.importado_em, linhas = excluded.linhas;
END $$;

-- Arquivo com data nova mas conteúdo igual: só atualiza tamanho e data.
CREATE OR REPLACE FUNCTION public.imp_tocar_arquivo(nome text, tamanho bigint, modificado text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.eh_importador() THEN RAISE EXCEPTION 'Sem permissão para importar.' USING ERRCODE = '42501'; END IF;
  UPDATE public.arquivos a SET tamanho = imp_tocar_arquivo.tamanho, modificado_em = modificado WHERE a.nome = imp_tocar_arquivo.nome;
END $$;

CREATE OR REPLACE FUNCTION public.imp_inicio(origem text)
RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE novo bigint;
BEGIN
  IF NOT public.eh_importador() THEN RAISE EXCEPTION 'Sem permissão para importar.' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.importacoes (inicio, origem, status)
  VALUES (to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), origem, 'rodando')
  RETURNING id INTO novo;
  RETURN novo;
END $$;

CREATE OR REPLACE FUNCTION public.imp_fim(id bigint, status text, resumo text, detalhes text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.eh_importador() THEN RAISE EXCEPTION 'Sem permissão para importar.' USING ERRCODE = '42501'; END IF;
  UPDATE public.importacoes i
  SET fim = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      status = imp_fim.status, resumo = imp_fim.resumo, detalhes = imp_fim.detalhes
  WHERE i.id = imp_fim.id;
END $$;

-- Apaga todos os dados das três bases (as planilhas no computador não são afetadas).
CREATE OR REPLACE FUNCTION public.imp_apagar_tudo()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.eh_importador() THEN RAISE EXCEPTION 'Sem permissão para importar.' USING ERRCODE = '42501'; END IF;
  TRUNCATE public.propostas, public.pedidos, public.notas, public.arquivos;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'eh_importador()', '_imp_tabela(text)', 'imp_apagar_arquivo(text, text)', 'imp_inserir(text, jsonb)',
    'imp_substituir(text, text, text[])', 'imp_registrar_arquivo(text, text, text, bigint, text, integer)',
    'imp_tocar_arquivo(text, bigint, text)', 'imp_inicio(text)', 'imp_fim(bigint, text, text, text)', 'imp_apagar_tudo()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
-- _imp_tabela é só para uso interno das outras funções.
REVOKE ALL ON FUNCTION public._imp_tabela(text) FROM authenticated;

-- Importar arquivos grandes leva mais que o limite padrão (8 s) do papel authenticated.
DO $$
BEGIN
  ALTER ROLE authenticated SET statement_timeout = '120s';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Sem permissão para mudar o limite de tempo do papel authenticated.';
END $$;

-- ---------------------------------------------------------------------------
-- ToDo: cada pessoa logada guarda as suas tarefas (só ela vê e altera).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS todo_estado (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users (id) ON DELETE CASCADE,
  dados jsonb NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON todo_estado FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON todo_estado TO authenticated;
ALTER TABLE todo_estado ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS dono ON todo_estado;
CREATE POLICY dono ON todo_estado FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';
