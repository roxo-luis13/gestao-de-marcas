-- 0001: esquema inicial do Gestão de Marcas no Postgres (Neon).
-- Roda como neondb_owner (dono das tabelas). O usuário 'leitura' recebe SELECT.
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

-- Permissões do usuário somente leitura (também para tabelas criadas no futuro por neondb_owner)
GRANT USAGE ON SCHEMA public TO leitura;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO leitura;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO leitura;
