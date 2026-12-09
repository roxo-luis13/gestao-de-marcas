-- 0001: esquema inicial do Gestão de Marcas no Postgres (Supabase).
-- Roda como o dono do banco (usuário postgres, via npm run migrar). O site lê com a chave pública (papel anon), somente leitura.
-- Datas ficam como texto AAAA-MM-DD (como nas consultas do app); valores como double precision.

CREATE TABLE IF NOT EXISTS propostas (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "numero" text,
  "data" text,
  "data_conclusao" text,
  "cliente" text,
  "situacao" text,
  "linha" text,
  "nome_linha" text,
  "caracteristica" text,
  "vendedor" text,
  "vendedor_aux" text,
  "item" double precision,
  "produto" text,
  "unidade" text,
  "qtde" double precision,
  "unitario" double precision,
  "total" double precision,
  "margem" double precision,
  "custo_liq" double precision,
  "venda_liq" double precision,
  "icms_fa" double precision,
  "icms" double precision,
  "ipi" double precision,
  "motivo" text,
  "obs_motivo" text,
  "pcm" text,
  "cod_cliente_fornecedor" text,
  arquivo text NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_propostas_data ON propostas ("data");
CREATE INDEX IF NOT EXISTS ix_propostas_arquivo ON propostas ("arquivo");
CREATE INDEX IF NOT EXISTS ix_propostas_cliente ON propostas ("cliente");
CREATE INDEX IF NOT EXISTS ix_propostas_numero ON propostas ("numero");

CREATE TABLE IF NOT EXISTS pedidos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "numero" text,
  "data" text,
  "status" text,
  "caracteristica" text,
  "modalidade" text,
  "vendedor" text,
  "cnpj" text,
  "cliente" text,
  "cod_cliente" text,
  "cidade" text,
  "uf" text,
  "fornecedor" text,
  "produto" text,
  "cod_equivalencia" text,
  "descricao" text,
  "qtde" double precision,
  "custo_medio" double precision,
  "unitario" double precision,
  "total" double precision,
  arquivo text NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_pedidos_data ON pedidos ("data");
CREATE INDEX IF NOT EXISTS ix_pedidos_arquivo ON pedidos ("arquivo");
CREATE INDEX IF NOT EXISTS ix_pedidos_cliente ON pedidos ("cliente");
CREATE INDEX IF NOT EXISTS ix_pedidos_numero ON pedidos ("numero");

CREATE TABLE IF NOT EXISTS notas (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  "numero" text,
  "data" text,
  "status" text,
  "bloco" text,
  "tipo_fat" text,
  "tipo_nota" text,
  "cfop" text,
  "cnpj" text,
  "cliente" text,
  "cod_cliente" text,
  "cod_cliente_fornecedor" text,
  "cidade" text,
  "uf" text,
  "fornecedor" text,
  "produto" text,
  "cod_equivalencia" text,
  "descricao" text,
  "unidade" text,
  "qtde" double precision,
  "unitario" double precision,
  "total" double precision,
  "frete" double precision,
  "vendedor" text,
  "custo_medio" double precision,
  "operacao" text,
  arquivo text NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_notas_data ON notas ("data");
CREATE INDEX IF NOT EXISTS ix_notas_arquivo ON notas ("arquivo");
CREATE INDEX IF NOT EXISTS ix_notas_cliente ON notas ("cliente");
CREATE INDEX IF NOT EXISTS ix_notas_bloco ON notas ("bloco");
CREATE INDEX IF NOT EXISTS ix_notas_numero ON notas ("numero");

CREATE TABLE IF NOT EXISTS arquivos (
  nome text PRIMARY KEY,
  tipo text NOT NULL,
  hash text NOT NULL,
  tamanho bigint,
  modificado_em text,
  importado_em text NOT NULL,
  linhas integer
);

CREATE TABLE IF NOT EXISTS importacoes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  inicio text NOT NULL,
  fim text,
  origem text,
  status text NOT NULL,
  resumo text,
  detalhes text
);

-- ---------------------------------------------------------------------------
-- Acesso do site (chave publishable = papel "anon"): SOMENTE LEITURA.
-- 1) O papel anon não pode gravar nem apagar nada nestas tabelas.
-- 2) RLS ligado com uma única regra: permitir SELECT.
-- ---------------------------------------------------------------------------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['propostas', 'pedidos', 'notas', 'arquivos', 'importacoes'] LOOP
    EXECUTE format('REVOKE ALL ON %I FROM anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON %I TO anon, authenticated', t);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY leitura_publica ON %I FOR SELECT TO anon, authenticated USING (true)', t);
  END LOOP;
END $$;

-- Controle das migrations: invisível para o site.
REVOKE ALL ON schema_migrations FROM anon, authenticated;
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;

-- Tabelas criadas no futuro também nascem sem permissão de escrita para o site.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon, authenticated;

-- ---------------------------------------------------------------------------
-- Consultas do site e do Assistente IA.
-- Funções STABLE: o Postgres recusa INSERT/UPDATE/DELETE dentro delas, e a API do
-- Supabase as executa numa transação somente leitura. Rodam com as permissões de
-- quem chama (anon), ou seja, só enxergam o que o SELECT acima libera.
-- Parâmetros: a consulta usa ($1->>0), ($1->>1)… e eles vêm no jsonb "parametros".
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.consultar(consulta text, parametros jsonb DEFAULT '[]'::jsonb)
RETURNS json
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = public
AS $$
DECLARE resultado json;
BEGIN
  IF consulta ~* '\m(set_config|pg_sleep\w*|pg_advisory\w*|dblink\w*|lo_\w+)\M' THEN
    RAISE EXCEPTION 'Função não permitida nesta consulta.';
  END IF;
  EXECUTE format('SELECT coalesce(json_agg(_linha), ''[]''::json) FROM (%s) AS _linha', consulta)
    INTO resultado USING parametros;
  RETURN resultado;
END $$;

-- Várias consultas numa só chamada (menos espera no site).
CREATE OR REPLACE FUNCTION public.consultar_lote(consultas jsonb)
RETURNS json
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = public
AS $$
DECLARE item jsonb; resultados json[] := '{}';
BEGIN
  FOR item IN SELECT value FROM jsonb_array_elements(consultas) LOOP
    resultados := resultados || public.consultar(item->>'q', coalesce(item->'p', '[]'::jsonb));
  END LOOP;
  RETURN array_to_json(resultados);
END $$;

REVOKE ALL ON FUNCTION public.consultar(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.consultar_lote(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consultar(text, jsonb) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consultar_lote(jsonb) TO anon, authenticated;

-- Limite de 30 s por consulta para o site (o padrão do Supabase para anon é 3 s).
DO $$
BEGIN
  ALTER ROLE anon SET statement_timeout = '30s';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Sem permissão para mudar o limite de tempo do papel anon; fica o padrão do Supabase.';
END $$;
NOTIFY pgrst, 'reload config';
NOTIFY pgrst, 'reload schema';
