-- 0004: lista de quem é da equipe (usuários liberados), para atribuir tarefas no ToDo.
-- Só quem é da equipe consegue ver a lista (e só id e e-mail).
CREATE OR REPLACE FUNCTION public.membros_equipe()
RETURNS TABLE (id uuid, email text)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.eh_importador() THEN
    RAISE EXCEPTION 'Sem permissão.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT u.id, u.email::text
    FROM public.importadores i
    JOIN auth.users u ON u.id = i.user_id
    ORDER BY u.email;
END $$;

REVOKE ALL ON FUNCTION public.membros_equipe() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.membros_equipe() TO authenticated;
NOTIFY pgrst, 'reload schema';
