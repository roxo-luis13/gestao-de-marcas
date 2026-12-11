-- 0006: situação das propostas editável no site, com histórico.
--
-- Regra: vale a alteração mais recente.
--  * Alterar no site grava em situacao_alterada (com o valor que a planilha tinha naquele momento) e muda a
--    situação da proposta na hora.
--  * A cada importação, imp_situacoes():
--      1. registra no histórico toda situação que a PLANILHA mudou desde a importação anterior;
--      2. se a planilha trouxe um valor NOVO para uma proposta alterada no site, vale a planilha
--         (a alteração do site é encerrada e isso fica no histórico);
--      3. senão, reaplica as alterações do site sobre os dados recém-importados.
--  Nada é apagado do histórico.

-- Valor original da planilha, separado da situação em vigor
ALTER TABLE propostas ADD COLUMN IF NOT EXISTS situacao_planilha text;
UPDATE propostas SET situacao_planilha = situacao WHERE situacao_planilha IS NULL;

CREATE OR REPLACE FUNCTION public._prop_situacao_planilha()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.situacao_planilha := NEW.situacao;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS propostas_situacao_planilha ON propostas;
CREATE TRIGGER propostas_situacao_planilha BEFORE INSERT ON propostas
  FOR EACH ROW EXECUTE FUNCTION public._prop_situacao_planilha();
CREATE INDEX IF NOT EXISTS ix_propostas_numero ON propostas (numero);

-- Alterações feitas no site que estão valendo (uma por proposta)
CREATE TABLE IF NOT EXISTS situacao_alterada (
  numero text PRIMARY KEY,
  situacao text NOT NULL,
  situacao_planilha text,          -- o que a planilha dizia quando alteraram no site
  obs text,
  autor uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  autor_email text,
  alterado_em timestamptz NOT NULL DEFAULT now()
);

-- Histórico de todas as mudanças de situação (site e planilha)
CREATE TABLE IF NOT EXISTS situacao_historico (
  id bigserial PRIMARY KEY,
  numero text NOT NULL,
  de text,
  para text,
  origem text NOT NULL CHECK (origem IN ('site', 'planilha', 'planilha_substituiu')),
  obs text,
  autor_email text,
  em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ix_situacao_historico ON situacao_historico (numero, em DESC);

-- Última situação vista na planilha de cada proposta (para perceber o que a planilha mudou)
CREATE TABLE IF NOT EXISTS situacao_planilha_vista (
  numero text PRIMARY KEY,
  situacao text
);
INSERT INTO situacao_planilha_vista (numero, situacao)
SELECT numero, MAX(situacao_planilha) FROM propostas WHERE numero IS NOT NULL GROUP BY numero
ON CONFLICT (numero) DO NOTHING;

-- Leitura só para a equipe liberada; gravação só pelas funções abaixo
REVOKE ALL ON situacao_alterada, situacao_historico, situacao_planilha_vista FROM anon, authenticated;
GRANT SELECT ON situacao_alterada, situacao_historico TO authenticated;
ALTER TABLE situacao_alterada ENABLE ROW LEVEL SECURITY;
ALTER TABLE situacao_historico ENABLE ROW LEVEL SECURITY;
ALTER TABLE situacao_planilha_vista ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS equipe ON situacao_alterada;
CREATE POLICY equipe ON situacao_alterada FOR SELECT TO authenticated USING ((SELECT public.eh_importador()));
DROP POLICY IF EXISTS equipe ON situacao_historico;
CREATE POLICY equipe ON situacao_historico FOR SELECT TO authenticated USING ((SELECT public.eh_importador()));

-- Alterar a situação de uma proposta pelo site
CREATE OR REPLACE FUNCTION public.alterar_situacao(numero text, situacao text, obs text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE plan text; atual text; achou boolean; quem text;
BEGIN
  IF NOT public.eh_importador() THEN RAISE EXCEPTION 'Sem permissão para alterar.' USING ERRCODE = '42501'; END IF;
  IF coalesce(trim(situacao), '') = '' THEN RAISE EXCEPTION 'Escolha a nova situação.'; END IF;
  SELECT MAX(p.situacao_planilha), MAX(p.situacao), count(*) > 0 INTO plan, atual, achou
  FROM public.propostas p WHERE p.numero = alterar_situacao.numero;
  IF NOT achou THEN RAISE EXCEPTION 'Proposta % não encontrada.', alterar_situacao.numero; END IF;
  IF atual IS NOT DISTINCT FROM alterar_situacao.situacao AND coalesce(trim(obs), '') = '' THEN RETURN; END IF;
  SELECT u.email INTO quem FROM auth.users u WHERE u.id = auth.uid();

  IF alterar_situacao.situacao IS NOT DISTINCT FROM plan THEN
    -- voltou ao que a planilha diz: não há mais alteração do site valendo
    DELETE FROM public.situacao_alterada a WHERE a.numero = alterar_situacao.numero;
  ELSE
    INSERT INTO public.situacao_alterada (numero, situacao, situacao_planilha, obs, autor, autor_email, alterado_em)
    VALUES (alterar_situacao.numero, alterar_situacao.situacao, plan, nullif(trim(alterar_situacao.obs), ''), auth.uid(), quem, now())
    ON CONFLICT (numero) DO UPDATE SET situacao = excluded.situacao, situacao_planilha = excluded.situacao_planilha,
      obs = excluded.obs, autor = excluded.autor, autor_email = excluded.autor_email, alterado_em = excluded.alterado_em;
  END IF;

  UPDATE public.propostas p SET situacao = alterar_situacao.situacao WHERE p.numero = alterar_situacao.numero;
  INSERT INTO public.situacao_historico (numero, de, para, origem, obs, autor_email)
  VALUES (alterar_situacao.numero, atual, alterar_situacao.situacao, 'site', nullif(trim(alterar_situacao.obs), ''), quem);
END $$;

-- Depois de cada importação de propostas
CREATE OR REPLACE FUNCTION public.imp_situacoes()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE n_plan integer; n_sub integer; n_apl integer;
BEGIN
  IF NOT public.eh_importador() THEN RAISE EXCEPTION 'Sem permissão para importar.' USING ERRCODE = '42501'; END IF;

  DROP TABLE IF EXISTS pg_temp._plan;
  CREATE TEMP TABLE _plan ON COMMIT DROP AS
    SELECT p.numero, MAX(p.situacao_planilha) AS s FROM public.propostas p WHERE p.numero IS NOT NULL GROUP BY p.numero;

  -- 1. o que a planilha mudou
  INSERT INTO public.situacao_historico (numero, de, para, origem)
  SELECT p.numero, v.situacao, p.s, 'planilha'
  FROM _plan p JOIN public.situacao_planilha_vista v ON v.numero = p.numero
  WHERE v.situacao IS DISTINCT FROM p.s;
  GET DIAGNOSTICS n_plan = ROW_COUNT;

  INSERT INTO public.situacao_planilha_vista (numero, situacao)
  SELECT p.numero, p.s FROM _plan p
  ON CONFLICT (numero) DO UPDATE SET situacao = excluded.situacao
  WHERE public.situacao_planilha_vista.situacao IS DISTINCT FROM excluded.situacao;

  -- 2. planilha trouxe valor novo para proposta alterada no site: vale a planilha
  WITH sub AS (
    DELETE FROM public.situacao_alterada a USING _plan p
    WHERE a.numero = p.numero AND a.situacao_planilha IS DISTINCT FROM p.s
    RETURNING a.numero, a.situacao, p.s
  )
  INSERT INTO public.situacao_historico (numero, de, para, origem, obs)
  SELECT numero, situacao, s, 'planilha_substituiu', 'A planilha trouxe uma situação nova; a alteração feita no site deixou de valer.' FROM sub;
  GET DIAGNOSTICS n_sub = ROW_COUNT;

  -- 3. reaplica as alterações do site que continuam valendo
  UPDATE public.propostas p SET situacao = a.situacao
  FROM public.situacao_alterada a WHERE p.numero = a.numero AND p.situacao IS DISTINCT FROM a.situacao;
  GET DIAGNOSTICS n_apl = ROW_COUNT;

  RETURN jsonb_build_object('mudancas_planilha', n_plan, 'alteracoes_encerradas', n_sub, 'linhas_reaplicadas', n_apl);
END $$;

REVOKE ALL ON FUNCTION public.alterar_situacao(text, text, text), public.imp_situacoes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alterar_situacao(text, text, text), public.imp_situacoes() TO authenticated;
REVOKE ALL ON FUNCTION public._prop_situacao_planilha() FROM PUBLIC, anon, authenticated;
