-- ==============================================================================
-- SAAS IACASE - SALAS DE GRUPO DO VARGASCODE IACASE
-- Tudo aqui usa o prefixo 'saas_iacase_', para conviver com os outros SaaS do mesmo banco.
-- Como instalar: no painel do Supabase, SQL Editor, cole o arquivo inteiro e clique em Run.
-- Pode ser rodado de novo: não apaga nenhuma sala e não mexe em tabela de outro SaaS.
-- ==============================================================================

-- 1. Uma sala é um projeto do IACASE. O id é o código que o grupo passa entre si (GRUPO-7KQ2MXP4RT).
CREATE TABLE IF NOT EXISTS public.saas_iacase_projects (
    id TEXT PRIMARY KEY CHECK (id ~ '^GRUPO-[A-Z2-9]{10}$'),
    name TEXT NOT NULL,
    data JSONB NOT NULL,
    revision BIGINT NOT NULL DEFAULT 1, -- cresce a cada gravação: quem grava diz de qual versão partiu
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_saas_iacase_projects_created_at ON public.saas_iacase_projects (created_at);

-- 2. Ninguém lê nem grava a tabela pela API. O IACASE não tem login, e a chave dele é pública: com a tabela aberta,
--    qualquer pessoa listaria os projetos de todos os grupos. Só as duas funções abaixo chegam a ela, e elas pedem o código.
ALTER TABLE public.saas_iacase_projects ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.saas_iacase_projects FROM PUBLIC, anon, authenticated;

-- 3. Abre a sala do código: {"revision": 7, "project": {...}}. Sem sala com ele, devolve nulo.
CREATE OR REPLACE FUNCTION public.saas_iacase_open_project(p_code TEXT)
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT jsonb_build_object('revision', revision, 'project', data) FROM public.saas_iacase_projects WHERE id = upper(trim(p_code));
$$;

-- 4. Grava o projeto da sala ou, sem p_revision, cria a sala.
--    Devolve {"revision": 8}. Se um colega gravou antes, não grava nada e devolve também o "project" dele, para o IACASE juntar os dois.
--    O banco é dividido com outros SaaS, e por isso há limites: 3 MB por projeto, 200 salas novas por dia e a soma dos projetos das
--    salas (com 60 MB, nenhuma sala nova; com 120 MB, nenhuma gravação). Criar uma sala apaga as que estão paradas há um ano.
--    A soma é a dos projetos, e não a do disco: cada gravação deixa a versão anterior no disco até a limpeza automática do PostgreSQL,
--    que em geral roda a cada minuto. Com 150 MB à espera dessa limpeza, a gravação é recusada por um instante, e o IACASE tenta de novo sozinho.
CREATE OR REPLACE FUNCTION public.saas_iacase_save_project(p_code TEXT, p_name TEXT, p_data JSONB, p_revision BIGINT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_code TEXT := upper(trim(p_code));
    v_name TEXT := left(coalesce(p_name, ''), 200);
    v_size BIGINT;
    v_revision BIGINT;
    v_data JSONB;
BEGIN
    IF v_code IS NULL OR v_code !~ '^GRUPO-[A-Z2-9]{10}$' THEN
        RAISE EXCEPTION 'O código da sala não é válido.' USING ERRCODE = '22023';
    END IF;
    IF p_data IS NULL OR jsonb_typeof(p_data) <> 'object' THEN
        RAISE EXCEPTION 'O projeto não veio no formato esperado.' USING ERRCODE = '22023';
    END IF;
    IF octet_length(p_data::TEXT) > 3000000 THEN
        RAISE EXCEPTION 'O projeto passa de 3 MB, o limite das salas. Diminua as imagens dele: logotipos e protótipos de tela.' USING ERRCODE = '22023';
    END IF;

    IF p_revision IS NULL THEN
        DELETE FROM public.saas_iacase_projects WHERE updated_at < now() - INTERVAL '1 year';
    END IF;
    SELECT coalesce(sum(pg_catalog.pg_column_size(data)), 0) INTO v_size FROM public.saas_iacase_projects WHERE updated_at >= now() - INTERVAL '1 year';
    IF v_size > 120 * 1024 * 1024 THEN
        RAISE EXCEPTION 'O banco das salas está cheio, e o que você mudou não chegou ao grupo. Avise quem cuida do IACASE.' USING ERRCODE = '53400';
    END IF;
    -- Os projetos ficam na tabela auxiliar (TOAST), em pedaços de até 2 kB
    IF pg_catalog.pg_stat_get_dead_tuples((SELECT reltoastrelid FROM pg_catalog.pg_class WHERE oid = 'public.saas_iacase_projects'::pg_catalog.regclass)) * 2048 > 150 * 1024 * 1024 THEN
        RAISE EXCEPTION 'O banco das salas está se limpando. Tente de novo em um minuto.' USING ERRCODE = '53100';
    END IF;

    IF p_revision IS NOT NULL THEN
        UPDATE public.saas_iacase_projects
           SET name = v_name, data = p_data, revision = revision + 1, updated_at = now()
         WHERE id = v_code AND revision = p_revision
        RETURNING revision INTO v_revision;
        IF FOUND THEN
            RETURN jsonb_build_object('revision', v_revision);
        END IF;
        SELECT revision, data INTO v_revision, v_data FROM public.saas_iacase_projects WHERE id = v_code;
        IF FOUND THEN
            RETURN jsonb_build_object('revision', v_revision, 'project', v_data);
        END IF;
        RAISE EXCEPTION 'Esta sala não existe mais. O projeto continua no seu navegador.' USING ERRCODE = 'P0002';
    END IF;

    IF v_size > 60 * 1024 * 1024 THEN
        RAISE EXCEPTION 'O banco das salas está quase cheio e não aceita sala nova. Avise quem cuida do IACASE.' USING ERRCODE = '53400';
    END IF;
    IF (SELECT count(*) FROM public.saas_iacase_projects WHERE created_at > now() - INTERVAL '1 day') >= 200 THEN
        RAISE EXCEPTION 'Muitas salas novas hoje. Tente de novo amanhã.' USING ERRCODE = '53400';
    END IF;
    INSERT INTO public.saas_iacase_projects (id, name, data) VALUES (v_code, v_name, p_data)
    ON CONFLICT (id) DO NOTHING
    RETURNING revision INTO v_revision;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Já existe uma sala com esse código. Crie a sala de novo.' USING ERRCODE = '22023';
    END IF;
    RETURN jsonb_build_object('revision', v_revision);
END;
$$;

REVOKE ALL ON FUNCTION public.saas_iacase_open_project(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.saas_iacase_save_project(TEXT, TEXT, JSONB, BIGINT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.saas_iacase_open_project(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.saas_iacase_save_project(TEXT, TEXT, JSONB, BIGINT) TO anon, authenticated;

-- 5. A API passa a conhecer as funções agora, sem esperar.
NOTIFY pgrst, 'reload schema';

-- 6. Conferência: as tabelas do schema public e se cada uma tem a proteção por linha (RLS) ligada. A que aparecer com
--    'false' pode ser lida e mudada por quem tiver a chave pública do banco, de qualquer um dos SaaS.
SELECT c.relname AS tabela,
       c.relrowsecurity AS rls_ligada,
       (SELECT count(*) FROM pg_catalog.pg_policies p WHERE p.schemaname = 'public' AND p.tablename = c.relname) AS politicas
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
 WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
 ORDER BY c.relrowsecurity, c.relname;
