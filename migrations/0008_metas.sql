-- 0008: aba Meta — metas de faturamento (geral, por marca, por vendedor e por marca × vendedor)
--
-- * Meta mensal (mes 1..12) e anual (mes 0), separadas por operação: revenda, industrialização ou as duas juntas ("ambas").
-- * Marca = fornecedor das notas fiscais; vendedor = vendedor das notas. '' quer dizer "todas"/"todos".
-- * Realizado = soma das notas fiscais de Revenda e Industrialização (função metas_realizado).
-- * Quem tem 'editar_metas' vê e altera tudo. Quem só tem 'meta' vê a meta geral e as do próprio vendedor
--   (acessos.vendedor, escolhido pelo administrador em Acessos).

-- ---------- vendedor ligado a cada login ----------
ALTER TABLE public.acessos ADD COLUMN IF NOT EXISTS vendedor text;

-- ---------- permissões novas ----------
UPDATE public.niveis SET permissoes = array_append(permissoes, 'meta')
  WHERE nome IN ('Administrador', 'Gestor', 'Vendedor') AND NOT ('meta' = ANY (permissoes));
UPDATE public.niveis SET permissoes = array_append(permissoes, 'editar_metas')
  WHERE nome IN ('Administrador', 'Gestor') AND NOT ('editar_metas' = ANY (permissoes));

-- ---------- tabela ----------
CREATE TABLE IF NOT EXISTS public.metas (
  id bigserial PRIMARY KEY,
  ano integer NOT NULL CHECK (ano BETWEEN 2000 AND 2100),
  mes integer NOT NULL CHECK (mes BETWEEN 0 AND 12), -- 0 = meta do ano
  operacao text NOT NULL CHECK (operacao IN ('revenda', 'industrializacao', 'ambas')),
  marca text NOT NULL DEFAULT '',
  vendedor text NOT NULL DEFAULT '',
  valor numeric(14, 2) NOT NULL CHECK (valor >= 0),
  alterado_em timestamptz NOT NULL DEFAULT now(),
  alterado_por text,
  UNIQUE (ano, mes, operacao, marca, vendedor)
);
ALTER TABLE public.metas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.metas FROM anon, authenticated;
GRANT SELECT ON public.metas TO authenticated; -- gravar só pela função metas_salvar

CREATE OR REPLACE FUNCTION public.meu_vendedor()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT nullif(trim(a.vendedor), '') FROM public.acessos a WHERE a.user_id = auth.uid() AND a.ativo;
$$;

CREATE OR REPLACE FUNCTION public.ve_meta(marca text, vendedor text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.tem_permissao('editar_metas')
    OR (public.tem_permissao('meta') AND ((marca = '' AND vendedor = '') OR (vendedor <> '' AND vendedor = public.meu_vendedor())));
$$;

DROP POLICY IF EXISTS ver ON public.metas;
CREATE POLICY ver ON public.metas FOR SELECT TO authenticated USING (public.ve_meta(marca, vendedor));

-- ---------- gravar metas (lista de {ano, mes, operacao, marca, vendedor, valor}; valor vazio apaga) ----------
CREATE OR REPLACE FUNCTION public.metas_salvar(itens jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE quem text; it jsonb; n integer := 0;
  v_ano integer; v_mes integer; v_op text; v_marca text; v_vend text;
BEGIN
  IF NOT public.tem_permissao('editar_metas') THEN RAISE EXCEPTION 'Você não tem permissão para alterar metas.' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(itens) <> 'array' OR jsonb_array_length(itens) > 5000 THEN RAISE EXCEPTION 'Lista de metas inválida.'; END IF;
  SELECT u.email INTO quem FROM auth.users u WHERE u.id = auth.uid();
  FOR it IN SELECT * FROM jsonb_array_elements(itens) LOOP
    v_ano := (it ->> 'ano')::integer;
    v_mes := (it ->> 'mes')::integer;
    v_op := it ->> 'operacao';
    v_marca := coalesce(trim(it ->> 'marca'), '');
    v_vend := coalesce(trim(it ->> 'vendedor'), '');
    IF coalesce(it ->> 'valor', '') = '' THEN
      DELETE FROM public.metas m
        WHERE m.ano = v_ano AND m.mes = v_mes AND m.operacao = v_op AND m.marca = v_marca AND m.vendedor = v_vend;
    ELSE
      INSERT INTO public.metas AS m (ano, mes, operacao, marca, vendedor, valor, alterado_em, alterado_por)
      VALUES (v_ano, v_mes, v_op, v_marca, v_vend, (it ->> 'valor')::numeric, now(), quem)
      ON CONFLICT (ano, mes, operacao, marca, vendedor) DO UPDATE
        SET valor = excluded.valor, alterado_em = now(), alterado_por = quem
        WHERE m.valor IS DISTINCT FROM excluded.valor;
    END IF;
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- ---------- realizado (notas de Revenda e Industrialização) do ano pedido e do anterior ----------
-- nivel 'total': soma da empresa por mês e operação; nivel 'detalhe': por marca (fornecedor) e vendedor.
-- Quem só vê a própria meta recebe o total e o detalhe do próprio vendedor.
DROP FUNCTION IF EXISTS public.metas_realizado(integer);
CREATE OR REPLACE FUNCTION public.metas_realizado(p_ano integer)
RETURNS jsonb -- lista de {nivel, ano, mes, operacao, marca, vendedor, valor}; jsonb para não esbarrar no limite de linhas da API
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE tudo boolean := public.tem_permissao('editar_metas'); eu text := public.meu_vendedor(); r jsonb;
BEGIN
  IF NOT (tudo OR public.tem_permissao('meta')) THEN RAISE EXCEPTION 'Sem acesso às metas.' USING ERRCODE = '42501'; END IF;
  WITH base AS (
    SELECT substr(n.data, 1, 4)::integer AS a, substr(n.data, 6, 2)::integer AS m,
      CASE WHEN n.operacao = 'Revenda' THEN 'revenda' ELSE 'industrializacao' END AS op,
      coalesce(n.fornecedor, '') AS f, coalesce(n.vendedor, '') AS v, coalesce(n.total, 0) AS t
    FROM public.notas n
    WHERE n.operacao IN ('Revenda', 'Industrialização')
      AND n.data >= format('%s-01-01', p_ano - 1) AND n.data <= format('%s-12-31', p_ano)
  ), linhas AS (
    SELECT 'total' AS nivel, b.a AS ano, b.m AS mes, b.op AS operacao, '' AS marca, '' AS vendedor, sum(b.t) AS valor
      FROM base b GROUP BY b.a, b.m, b.op
    UNION ALL
    SELECT 'detalhe', b.a, b.m, b.op, b.f, b.v, sum(b.t) FROM base b
      WHERE tudo OR (eu IS NOT NULL AND b.v = eu)
      GROUP BY b.a, b.m, b.op, b.f, b.v
  )
  SELECT coalesce(jsonb_agg(to_jsonb(l)), '[]'::jsonb) INTO r FROM linhas l;
  RETURN r;
END $$;

-- ---------- Acessos: escolher o vendedor de cada login ----------
DROP FUNCTION IF EXISTS public.admin_usuarios();
CREATE FUNCTION public.admin_usuarios()
RETURNS TABLE (id uuid, email text, criado_em timestamptz, ultimo_acesso timestamptz, confirmado boolean, nivel_id uuid, nivel text, ativo boolean, alterado_em timestamptz, alterado_por text, vendedor text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._exigir_admin();
  RETURN QUERY
    SELECT u.id, u.email::text, u.created_at, u.last_sign_in_at, u.email_confirmed_at IS NOT NULL, a.nivel_id, n.nome, a.ativo, a.alterado_em, a.alterado_por, a.vendedor
    FROM auth.users u LEFT JOIN public.acessos a ON a.user_id = u.id LEFT JOIN public.niveis n ON n.id = a.nivel_id
    ORDER BY (a.user_id IS NULL) DESC, u.email;
END $$;

CREATE OR REPLACE FUNCTION public.admin_definir_vendedor(usuario uuid, vendedor text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_variable
DECLARE quem text := public._exigir_admin(); alvo text;
BEGIN
  SELECT u.email INTO alvo FROM auth.users u WHERE u.id = usuario;
  UPDATE public.acessos a SET vendedor = nullif(trim(vendedor), ''), alterado_em = now(), alterado_por = quem WHERE a.user_id = usuario;
  IF NOT FOUND THEN RAISE EXCEPTION 'Escolha antes o nível de acesso deste usuário.'; END IF;
  INSERT INTO public.acessos_log (quem, acao, detalhe) VALUES (quem, 'vendedor definido', format('%s → %s', alvo, coalesce(nullif(trim(vendedor), ''), '(nenhum)')));
END $$;

-- a lista de permissões válidas ganha 'meta' e 'editar_metas'
CREATE OR REPLACE FUNCTION public.admin_salvar_nivel(id uuid, nome text, descricao text, permissoes text[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_variable
DECLARE quem text := public._exigir_admin(); novo uuid;
  validas text[] := ARRAY['meta','editar_metas','propostas','pedidos','notas','visitas','todo','ia','importar','editar_situacao','exportar','acessos'];
BEGIN
  IF coalesce(trim(nome), '') = '' THEN RAISE EXCEPTION 'Dê um nome ao nível.'; END IF;
  IF NOT (permissoes <@ validas) THEN RAISE EXCEPTION 'Permissão desconhecida.'; END IF;
  IF id IS NULL THEN
    INSERT INTO public.niveis (nome, descricao, permissoes) VALUES (trim(nome), nullif(trim(descricao), ''), permissoes) RETURNING niveis.id INTO novo;
    INSERT INTO public.acessos_log (quem, acao, detalhe) VALUES (quem, 'nível criado', format('%s: %s', trim(nome), array_to_string(permissoes, ', ')));
  ELSE
    UPDATE public.niveis n SET nome = trim(admin_salvar_nivel.nome), descricao = nullif(trim(admin_salvar_nivel.descricao), ''),
      permissoes = admin_salvar_nivel.permissoes, atualizado_em = now() WHERE n.id = admin_salvar_nivel.id RETURNING n.id INTO novo;
    IF novo IS NULL THEN RAISE EXCEPTION 'Nível não encontrado.'; END IF;
    PERFORM public._conferir_admins();
    INSERT INTO public.acessos_log (quem, acao, detalhe) VALUES (quem, 'nível alterado', format('%s: %s', trim(nome), array_to_string(permissoes, ', ')));
  END IF;
  RETURN novo;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Já existe um nível com esse nome.';
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'meu_vendedor()', 've_meta(text, text)', 'metas_salvar(jsonb)', 'metas_realizado(integer)',
    'admin_usuarios()', 'admin_definir_vendedor(uuid, text)', 'admin_salvar_nivel(uuid, text, text, text[])'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
