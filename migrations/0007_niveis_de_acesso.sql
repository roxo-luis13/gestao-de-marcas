-- 0007: login obrigatório e níveis de acesso.
--
-- * Sem login, o banco não devolve NENHUM dado (antes, propostas/pedidos/notas eram públicos).
-- * Cada usuário tem um nível; cada nível tem uma lista de permissões:
--     propostas, pedidos, notas      ver a aba (e os dados da tabela, inclusive pelo Assistente IA)
--     visitas, todo, ia              usar a aba / o assistente
--     importar                       atualizar os dados com as planilhas
--     editar_situacao                alterar a situação das propostas
--     exportar                       baixar Excel/CSV
--     acessos                        administrar usuários e níveis
-- * Quem se cadastra fica sem nível (não vê nada) até um administrador liberar.
-- * Toda mudança de acesso fica registrada em acessos_log.

CREATE TABLE IF NOT EXISTS niveis (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE,
  descricao text,
  permissoes text[] NOT NULL DEFAULT '{}',
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS acessos (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  nivel_id uuid NOT NULL REFERENCES niveis (id) ON DELETE RESTRICT,
  ativo boolean NOT NULL DEFAULT true,
  alterado_em timestamptz NOT NULL DEFAULT now(),
  alterado_por text
);

CREATE TABLE IF NOT EXISTS acessos_log (
  id bigserial PRIMARY KEY,
  em timestamptz NOT NULL DEFAULT now(),
  quem text,
  acao text NOT NULL,
  detalhe text
);

INSERT INTO niveis (nome, descricao, permissoes) VALUES
  ('Administrador', 'Tudo, inclusive usuários e níveis de acesso',
   ARRAY['propostas','pedidos','notas','visitas','todo','ia','importar','editar_situacao','exportar','acessos']),
  ('Gestor', 'Vê tudo, atualiza os dados e altera situações',
   ARRAY['propostas','pedidos','notas','visitas','todo','ia','importar','editar_situacao','exportar']),
  ('Vendedor', 'Propostas, pedidos, visitas e ToDo',
   ARRAY['propostas','pedidos','visitas','todo','exportar']),
  ('Visualizador', 'Só consulta os painéis',
   ARRAY['propostas','pedidos','notas'])
ON CONFLICT (nome) DO NOTHING;

-- Quem já era liberado: o mais antigo (dono do projeto) vira Administrador, os demais Gestor
INSERT INTO acessos (user_id, nivel_id, alterado_por)
SELECT x.user_id, (SELECT id FROM niveis WHERE nome = CASE WHEN x.ordem = 1 THEN 'Administrador' ELSE 'Gestor' END), 'migração 0007'
FROM (SELECT i.user_id, row_number() OVER (ORDER BY u.created_at) AS ordem FROM importadores i JOIN auth.users u ON u.id = i.user_id) x
ON CONFLICT (user_id) DO NOTHING;

-- ---------- funções de permissão ----------
CREATE OR REPLACE FUNCTION public.tem_permissao(p text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.acessos a JOIN public.niveis n ON n.id = a.nivel_id
    WHERE a.user_id = auth.uid() AND a.ativo AND p = ANY (n.permissoes)
  );
$$;

CREATE OR REPLACE FUNCTION public.tem_acesso()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.acessos a WHERE a.user_id = auth.uid() AND a.ativo);
$$;

-- Compatibilidade: as funções de importação (0002/0006) continuam chamando eh_importador()
CREATE OR REPLACE FUNCTION public.eh_importador()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.tem_permissao('importar');
$$;

-- O que o usuário logado pode fazer (a tela usa para montar as abas)
CREATE OR REPLACE FUNCTION public.meu_acesso()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(
    (SELECT jsonb_build_object('nivel', n.nome, 'ativo', a.ativo, 'permissoes', CASE WHEN a.ativo THEN to_jsonb(n.permissoes) ELSE '[]'::jsonb END)
     FROM public.acessos a JOIN public.niveis n ON n.id = a.nivel_id WHERE a.user_id = auth.uid()),
    jsonb_build_object('nivel', NULL, 'ativo', false, 'permissoes', '[]'::jsonb));
$$;

-- ---------- dados: só com login e permissão ----------
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['propostas', 'pedidos', 'notas'] LOOP
    EXECUTE format('REVOKE ALL ON %I FROM anon', t);
    EXECUTE format('DROP POLICY IF EXISTS leitura_publica ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS por_nivel ON %I', t);
    EXECUTE format('CREATE POLICY por_nivel ON %I FOR SELECT TO authenticated USING ((SELECT public.tem_permissao(%L)))', t, t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['arquivos', 'importacoes'] LOOP
    EXECUTE format('REVOKE ALL ON %I FROM anon', t);
    EXECUTE format('DROP POLICY IF EXISTS leitura_publica ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS com_acesso ON %I', t);
    EXECUTE format('CREATE POLICY com_acesso ON %I FOR SELECT TO authenticated USING ((SELECT public.tem_acesso()))', t);
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.consultar(text, jsonb), public.consultar_lote(jsonb) FROM anon;

-- ToDo, visitas e situação: pela permissão de cada um
DROP POLICY IF EXISTS equipe ON todo_itens;
CREATE POLICY equipe ON todo_itens FOR ALL TO authenticated
  USING ((SELECT public.tem_permissao('todo'))) WITH CHECK ((SELECT public.tem_permissao('todo')));
DROP POLICY IF EXISTS equipe ON visitas;
CREATE POLICY equipe ON visitas FOR ALL TO authenticated
  USING ((SELECT public.tem_permissao('visitas'))) WITH CHECK ((SELECT public.tem_permissao('visitas')));
DROP POLICY IF EXISTS equipe ON situacao_alterada;
CREATE POLICY equipe ON situacao_alterada FOR SELECT TO authenticated USING ((SELECT public.tem_permissao('propostas')));
DROP POLICY IF EXISTS equipe ON situacao_historico;
CREATE POLICY equipe ON situacao_historico FOR SELECT TO authenticated USING ((SELECT public.tem_permissao('propostas')));

-- Alterar situação: permissão própria (antes era a de importar)
CREATE OR REPLACE FUNCTION public.alterar_situacao(numero text, situacao text, obs text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_column
DECLARE plan text; atual text; achou boolean; quem text;
BEGIN
  IF NOT public.tem_permissao('editar_situacao') THEN RAISE EXCEPTION 'Sem permissão para alterar a situação.' USING ERRCODE = '42501'; END IF;
  IF coalesce(trim(situacao), '') = '' THEN RAISE EXCEPTION 'Escolha a nova situação.'; END IF;
  SELECT MAX(p.situacao_planilha), MAX(p.situacao), count(*) > 0 INTO plan, atual, achou
  FROM public.propostas p WHERE p.numero = alterar_situacao.numero;
  IF NOT achou THEN RAISE EXCEPTION 'Proposta % não encontrada.', alterar_situacao.numero; END IF;
  IF atual IS NOT DISTINCT FROM alterar_situacao.situacao AND coalesce(trim(obs), '') = '' THEN RETURN; END IF;
  SELECT u.email INTO quem FROM auth.users u WHERE u.id = auth.uid();

  IF alterar_situacao.situacao IS NOT DISTINCT FROM plan THEN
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

-- Quem pode ser marcado nas tarefas: quem usa o ToDo
CREATE OR REPLACE FUNCTION public.membros_equipe()
RETURNS TABLE (id uuid, email text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.tem_permissao('todo') THEN RAISE EXCEPTION 'Sem permissão.' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT u.id, u.email::text FROM public.acessos a JOIN public.niveis n ON n.id = a.nivel_id JOIN auth.users u ON u.id = a.user_id
    WHERE a.ativo AND 'todo' = ANY (n.permissoes) ORDER BY u.email;
END $$;

-- ---------- administração (só quem tem a permissão "acessos") ----------
ALTER TABLE niveis ENABLE ROW LEVEL SECURITY;
ALTER TABLE acessos ENABLE ROW LEVEL SECURITY;
ALTER TABLE acessos_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON niveis, acessos, acessos_log FROM anon, authenticated;
GRANT SELECT ON niveis, acessos_log TO authenticated;
DROP POLICY IF EXISTS admin ON niveis;
CREATE POLICY admin ON niveis FOR SELECT TO authenticated USING ((SELECT public.tem_permissao('acessos')));
DROP POLICY IF EXISTS admin ON acessos_log;
CREATE POLICY admin ON acessos_log FOR SELECT TO authenticated USING ((SELECT public.tem_permissao('acessos')));

CREATE OR REPLACE FUNCTION public._exigir_admin()
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE quem text;
BEGIN
  IF NOT public.tem_permissao('acessos') THEN RAISE EXCEPTION 'Só administradores podem mexer nos acessos.' USING ERRCODE = '42501'; END IF;
  SELECT u.email INTO quem FROM auth.users u WHERE u.id = auth.uid();
  RETURN quem;
END $$;

-- Pelo menos um administrador ativo precisa sobrar
CREATE OR REPLACE FUNCTION public._conferir_admins()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.acessos a JOIN public.niveis n ON n.id = a.nivel_id WHERE a.ativo AND 'acessos' = ANY (n.permissoes)) THEN
    RAISE EXCEPTION 'Precisa sobrar pelo menos um administrador ativo.';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.admin_usuarios()
RETURNS TABLE (id uuid, email text, criado_em timestamptz, ultimo_acesso timestamptz, confirmado boolean, nivel_id uuid, nivel text, ativo boolean, alterado_em timestamptz, alterado_por text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM public._exigir_admin();
  RETURN QUERY
    SELECT u.id, u.email::text, u.created_at, u.last_sign_in_at, u.email_confirmed_at IS NOT NULL, a.nivel_id, n.nome, a.ativo, a.alterado_em, a.alterado_por
    FROM auth.users u LEFT JOIN public.acessos a ON a.user_id = u.id LEFT JOIN public.niveis n ON n.id = a.nivel_id
    ORDER BY (a.user_id IS NULL) DESC, u.email;
END $$;

CREATE OR REPLACE FUNCTION public.admin_definir_acesso(usuario uuid, nivel uuid, ativo boolean DEFAULT true)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_variable
DECLARE quem text := public._exigir_admin(); alvo text; nome_nivel text;
BEGIN
  SELECT u.email INTO alvo FROM auth.users u WHERE u.id = usuario;
  IF alvo IS NULL THEN RAISE EXCEPTION 'Usuário não encontrado.'; END IF;
  SELECT n.nome INTO nome_nivel FROM public.niveis n WHERE n.id = nivel;
  IF nome_nivel IS NULL THEN RAISE EXCEPTION 'Nível não encontrado.'; END IF;
  INSERT INTO public.acessos AS a (user_id, nivel_id, ativo, alterado_em, alterado_por)
  VALUES (usuario, nivel, ativo, now(), quem)
  ON CONFLICT (user_id) DO UPDATE SET nivel_id = excluded.nivel_id, ativo = excluded.ativo, alterado_em = now(), alterado_por = quem;
  PERFORM public._conferir_admins();
  INSERT INTO public.acessos_log (quem, acao, detalhe) VALUES (quem, 'acesso definido', format('%s → %s%s', alvo, nome_nivel, CASE WHEN ativo THEN '' ELSE ' (bloqueado)' END));
END $$;

CREATE OR REPLACE FUNCTION public.admin_remover_acesso(usuario uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_variable
DECLARE quem text := public._exigir_admin(); alvo text;
BEGIN
  SELECT u.email INTO alvo FROM auth.users u WHERE u.id = usuario;
  DELETE FROM public.acessos a WHERE a.user_id = usuario;
  PERFORM public._conferir_admins();
  INSERT INTO public.acessos_log (quem, acao, detalhe) VALUES (quem, 'acesso removido', alvo);
END $$;

CREATE OR REPLACE FUNCTION public.admin_excluir_usuario(usuario uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_variable
DECLARE quem text := public._exigir_admin(); alvo text;
BEGIN
  IF usuario = auth.uid() THEN RAISE EXCEPTION 'Você não pode excluir a própria conta.'; END IF;
  SELECT u.email INTO alvo FROM auth.users u WHERE u.id = usuario;
  IF alvo IS NULL THEN RAISE EXCEPTION 'Usuário não encontrado.'; END IF;
  DELETE FROM public.acessos a WHERE a.user_id = usuario;
  PERFORM public._conferir_admins();
  DELETE FROM auth.users u WHERE u.id = usuario;
  INSERT INTO public.acessos_log (quem, acao, detalhe) VALUES (quem, 'conta excluída', alvo);
END $$;

CREATE OR REPLACE FUNCTION public.admin_salvar_nivel(id uuid, nome text, descricao text, permissoes text[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_variable
DECLARE quem text := public._exigir_admin(); novo uuid;
  validas text[] := ARRAY['propostas','pedidos','notas','visitas','todo','ia','importar','editar_situacao','exportar','acessos'];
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

CREATE OR REPLACE FUNCTION public.admin_excluir_nivel(id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_variable
DECLARE quem text := public._exigir_admin(); nome_nivel text; em_uso integer;
BEGIN
  SELECT count(*) INTO em_uso FROM public.acessos a WHERE a.nivel_id = id;
  IF em_uso > 0 THEN RAISE EXCEPTION 'Há % usuário(s) neste nível. Mude o nível deles antes de excluir.', em_uso; END IF;
  DELETE FROM public.niveis n WHERE n.id = id RETURNING n.nome INTO nome_nivel;
  IF nome_nivel IS NULL THEN RAISE EXCEPTION 'Nível não encontrado.'; END IF;
  INSERT INTO public.acessos_log (quem, acao, detalhe) VALUES (quem, 'nível excluído', nome_nivel);
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'tem_permissao(text)', 'tem_acesso()', 'meu_acesso()', 'membros_equipe()', 'alterar_situacao(text, text, text)',
    'admin_usuarios()', 'admin_definir_acesso(uuid, uuid, boolean)', 'admin_remover_acesso(uuid)', 'admin_excluir_usuario(uuid)',
    'admin_salvar_nivel(uuid, text, text, text[])', 'admin_excluir_nivel(uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['_exigir_admin()', '_conferir_admins()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
