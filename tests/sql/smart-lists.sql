\set ON_ERROR_STOP on
-- Executar apenas em PostgreSQL local descartável, nunca no banco do aplicativo.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;
CREATE TYPE public.anime_status AS ENUM ('watching','completed','paused','dropped','not_started');
CREATE TABLE public.profiles(id uuid PRIMARY KEY);
CREATE TABLE public.custom_lists(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid REFERENCES public.profiles(id),name text,description text,cover_url text,is_public boolean DEFAULT false,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
CREATE TABLE public.anime_entries(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid REFERENCES public.profiles(id),mal_id integer,title text,status public.anime_status,rating numeric,image_url text,episodes_watched integer,total_episodes integer,is_favorite boolean DEFAULT false,is_archived boolean DEFAULT false,notes text,notes_has_spoilers boolean DEFAULT false,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now());
CREATE TABLE public.anime_catalog(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),mal_id integer UNIQUE,title text,title_english text,title_japanese text,type text,year integer,genres jsonb);
CREATE TABLE public.list_items(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),list_id uuid REFERENCES public.custom_lists(id) ON DELETE CASCADE,anime_entry_id uuid REFERENCES public.anime_entries(id) ON DELETE CASCADE,position integer,created_at timestamptz DEFAULT now());
GRANT ALL ON public.custom_lists,public.anime_entries,public.list_items TO authenticated,service_role;
GRANT SELECT ON public.custom_lists,public.list_items TO anon;
GRANT SELECT ON public.anime_catalog TO authenticated;
ALTER TABLE public.custom_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.anime_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.list_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY lists_read ON public.custom_lists FOR SELECT USING(user_id=auth.uid() OR is_public);
CREATE POLICY lists_write ON public.custom_lists FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
CREATE POLICY entries_read ON public.anime_entries FOR SELECT TO authenticated USING(user_id=auth.uid() OR EXISTS(SELECT 1 FROM public.list_items li JOIN public.custom_lists l ON l.id=li.list_id WHERE li.anime_entry_id=anime_entries.id AND l.is_public));
CREATE POLICY entries_write ON public.anime_entries FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
CREATE POLICY items_read ON public.list_items FOR SELECT USING(EXISTS(SELECT 1 FROM public.custom_lists l WHERE l.id=list_id AND (l.user_id=auth.uid() OR l.is_public)));
CREATE POLICY items_write ON public.list_items FOR ALL TO authenticated USING(EXISTS(SELECT 1 FROM public.custom_lists l WHERE l.id=list_id AND l.user_id=auth.uid())) WITH CHECK(EXISTS(SELECT 1 FROM public.custom_lists l WHERE l.id=list_id AND l.user_id=auth.uid()));
\ir ../../drizzle/migrations/0019_smart_lists_atomic_dynamic_and_relations.sql
\ir ../../drizzle/migrations/0020_smart_lists_validation_concurrency_and_rate_guard.sql
\ir ../../drizzle/migrations/0021_smart_lists_confirm_membership_and_private_checks.sql
INSERT INTO public.profiles VALUES('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
INSERT INTO public.anime_entries(id,user_id,mal_id,title,status,rating,episodes_watched,total_episodes,is_favorite,notes) VALUES
('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',1,'Naruto','completed',5,12,12,true,'nota privada'),
('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001',2,'Naruto Shippuden','watching',NULL,9,12,false,NULL),
('10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001',3,'Desconhecido','paused',NULL,0,NULL,false,NULL),
('10000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000002',4,'Anime de outra pessoa','watching',4,0,12,true,NULL);
INSERT INTO public.anime_catalog(mal_id,title,title_english,title_japanese,type,year,genres) VALUES(1,'Naruto','English Naruto','ナルト','TV',2002,'[{"name":"Action"}]'),(2,'Naruto Shippuden','English Sequel','ナルト続編','TV',2007,'[{"name":"Action"}]');
-- As constantes abaixo são as regras padrão concretas do aplicativo.
CREATE TABLE public.test_rules(r jsonb);
INSERT INTO public.test_rules VALUES('{"version":1,"search":"","statuses":[],"minRating":0,"maxRating":5,"classification":"all","onlyFavorites":false,"genres":[],"years":[],"formats":[],"maxRemaining":null,"viewMode":"individual","franchiseCriteria":null,"franchiseSize":null,"groupOverrides":{}}');
GRANT SELECT ON public.test_rules TO authenticated;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
DO $$ DECLARE r jsonb:=(SELECT test_rules.r FROM public.test_rules); l public.custom_lists; l2 public.custom_lists; failed boolean; before_count integer; items jsonb; prev jsonb;
BEGIN
 -- Seleção vazia, IDs alheios e duplicados rejeitados sem deixar listas parciais.
 SELECT count(*) INTO before_count FROM public.custom_lists;
 failed:=false; BEGIN PERFORM public.save_smart_list(gen_random_uuid(),'Vazia',false,'fixed',r,'{}'); EXCEPTION WHEN OTHERS THEN IF SQLERRM='EMPTY_SELECTION' THEN failed:=true; ELSE RAISE; END IF; END; IF NOT failed THEN RAISE EXCEPTION 'FAIL seleção vazia'; END IF;
 failed:=false; BEGIN PERFORM public.save_smart_list(gen_random_uuid(),'Alheia',false,'fixed',r,ARRAY['10000000-0000-0000-0000-000000000004']::uuid[]); EXCEPTION WHEN OTHERS THEN IF SQLERRM='INVALID_ENTRY_OWNER' THEN failed:=true; ELSE RAISE; END IF; END; IF NOT failed THEN RAISE EXCEPTION 'FAIL ID de terceiro'; END IF;
 failed:=false; BEGIN PERFORM public.save_smart_list(gen_random_uuid(),'Duplicada',false,'fixed',r,ARRAY['10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001']::uuid[]); EXCEPTION WHEN OTHERS THEN IF SQLERRM='DUPLICATE_ITEMS' THEN failed:=true; ELSE RAISE; END IF; END; IF NOT failed OR (SELECT count(*) FROM public.custom_lists)<>before_count THEN RAISE EXCEPTION 'FAIL rollback'; END IF;
 l:=public.save_smart_list('20000000-0000-0000-0000-000000000001','Fixa',false,'fixed',r,ARRAY['10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002']::uuid[]);
 l2:=public.save_smart_list('20000000-0000-0000-0000-000000000001','Fixa',false,'fixed',r,ARRAY['10000000-0000-0000-0000-000000000001']::uuid[]);
 IF l.id<>l2.id OR jsonb_array_length(public.resolve_list_items(l.id))<>2 THEN RAISE EXCEPTION 'FAIL retentativa idempotente'; END IF;
 items:=public.resolve_list_items(l.id);
 l2:=public.save_smart_list(gen_random_uuid(),'Fixa editada',false,'fixed',r,'{}','{}','{}',l.id,l.smart_revision);
 IF public.resolve_list_items(l.id)<>items THEN RAISE EXCEPTION 'FAIL identidade/ordem fixa'; END IF;
 failed:=false; BEGIN PERFORM public.save_smart_list(gen_random_uuid(),'Conflito',false,'fixed',r,'{}','{}','{}',l.id,l.smart_revision); EXCEPTION WHEN OTHERS THEN IF SQLERRM='STALE_REVISION' THEN failed:=true; ELSE RAISE; END IF; END; IF NOT failed THEN RAISE EXCEPTION 'FAIL revisão'; END IF;
 -- Critério de coleção concluída avalia também a sequência em andamento.
 prev:=public.preview_smart_list(NULL,'dynamic',r||'{"statuses":["completed"],"viewMode":"franchise","franchiseCriteria":"completed"}','{}','{}');
 IF jsonb_array_length(prev->'after')<>0 THEN RAISE EXCEPTION 'FAIL agrupamento antes dos filtros'; END IF;
 prev:=public.preview_smart_list(NULL,'dynamic',r||'{"statuses":["watching","paused"],"maxRemaining":3}','{}','{}');
 IF jsonb_array_length(prev->'after')<>1 OR prev->'after'->0->>'mal_id'<>'2' THEN RAISE EXCEPTION 'FAIL 3 episódios/desconhecido'; END IF;
 -- Pesquisa multilíngue e filtros do servidor mantêm os valores concretos da prévia.
 prev:=public.preview_smart_list(NULL,'dynamic',r||'{"search":"English Sequel"}','{}','{}'); IF jsonb_array_length(prev->'after')<>1 THEN RAISE EXCEPTION 'FAIL busca inglês'; END IF;
 prev:=public.preview_smart_list(NULL,'dynamic',r||'{"search":"ナルト"}','{}','{}'); IF jsonb_array_length(prev->'after')<>2 THEN RAISE EXCEPTION 'FAIL busca japonês'; END IF;
 prev:=public.preview_smart_list(NULL,'dynamic',r||'{"classification":"unrated"}','{}','{}'); IF jsonb_array_length(prev->'after')<>2 THEN RAISE EXCEPTION 'FAIL sem classificação'; END IF;
 prev:=public.preview_smart_list(NULL,'dynamic',r||'{"genres":["Action"],"years":[2007]}','{}','{}'); IF jsonb_array_length(prev->'after')<>1 THEN RAISE EXCEPTION 'FAIL gênero/ano'; END IF;
 prev:=public.preview_smart_list(NULL,'dynamic',r||'{"minRating":5}','{}','{}'); IF jsonb_array_length(prev->'after')<>1 THEN RAISE EXCEPTION 'FAIL nota pessoal'; END IF;
 -- Dinâmica responde à mudança de favorito, com exceções e fixação explícitas.
 l:=public.save_smart_list('20000000-0000-0000-0000-000000000002','Favoritos dinâmica',true,'dynamic',r||'{"onlyFavorites":true}','{}');
 IF jsonb_array_length(public.resolve_list_items(l.id))<>1 THEN RAISE EXCEPTION 'FAIL dinâmica inicial'; END IF;
 UPDATE public.anime_entries SET is_favorite=true WHERE mal_id=2 AND user_id=auth.uid();
 IF jsonb_array_length(public.resolve_list_items(l.id))<>2 THEN RAISE EXCEPTION 'FAIL novo favorito'; END IF;
 prev:=public.preview_smart_list(l.id,'dynamic',r||'{"onlyFavorites":true}',ARRAY['10000000-0000-0000-0000-000000000001']::uuid[],ARRAY['10000000-0000-0000-0000-000000000003']::uuid[]);
 IF jsonb_array_length(prev->'after')<>2 THEN RAISE EXCEPTION 'FAIL exclusão/fixação'; END IF;
 l2:=public.save_smart_list(gen_random_uuid(),l.name,true,'dynamic',r||'{"onlyFavorites":true}','{}',ARRAY['10000000-0000-0000-0000-000000000001']::uuid[],ARRAY['10000000-0000-0000-0000-000000000003']::uuid[],l.id,l.smart_revision);
 IF jsonb_array_length(public.resolve_list_items(l.id))<>2 THEN RAISE EXCEPTION 'FAIL aplicar exceções'; END IF;
 UPDATE public.anime_entries SET is_archived=true WHERE mal_id=3 AND user_id=auth.uid();
 IF jsonb_array_length(public.resolve_list_items(l.id))<>1 THEN RAISE EXCEPTION 'FAIL fixado arquivado'; END IF;
 l2:=public.save_smart_list(gen_random_uuid(),l.name,true,'fixed',r,'{}','{}','{}',l.id,l2.smart_revision);
 IF l2.list_mode<>'fixed' OR jsonb_array_length(public.resolve_list_items(l.id))<>1 THEN RAISE EXCEPTION 'FAIL conversão fixa'; END IF;
 -- A confirmação recusa prévia desatualizada após mudança de integrantes.
 prev:=public.preview_smart_list(NULL,'dynamic',r||'{"onlyFavorites":true}','{}','{}');
 failed:=false;
 BEGIN PERFORM public.commit_smart_list(jsonb_build_object('operationId',gen_random_uuid(),'name','Prévia inválida','isPublic',false,'mode','dynamic','rules',r||'{"onlyFavorites":true}','entryIds','[]'::jsonb,'exclusions','[]'::jsonb,'pinned','[]'::jsonb,'expectedBefore','[]'::jsonb,'expectedAfter','[]'::jsonb,'confirmEmpty',false)); EXCEPTION WHEN OTHERS THEN IF SQLERRM='STALE_MEMBERSHIP' THEN failed:=true; ELSE RAISE; END IF; END;
 IF NOT failed THEN RAISE EXCEPTION 'FAIL integrantes desatualizados'; END IF;
 l:=public.commit_smart_list(jsonb_build_object('operationId','20000000-0000-0000-0000-000000000004','name','Confirmada','isPublic',false,'mode','dynamic','rules',r||'{"onlyFavorites":true}','entryIds','[]'::jsonb,'exclusions','[]'::jsonb,'pinned','[]'::jsonb,'expectedBefore','[]'::jsonb,'expectedAfter',jsonb_build_array('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002'),'confirmEmpty',false));
 IF jsonb_array_length(public.resolve_list_items(l.id))<>2 THEN RAISE EXCEPTION 'FAIL confirmação válida'; END IF;
 -- Mantém uma dinâmica pública para testes de isolamento por outra conta.
 PERFORM public.save_smart_list('20000000-0000-0000-0000-000000000003','Pública dinâmica',true,'dynamic',r||'{"onlyFavorites":true}','{}');
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
DO $$ DECLARE id uuid; data jsonb; failed boolean:=false;
BEGIN
 SELECT l.id INTO id FROM public.custom_lists l WHERE operation_id='20000000-0000-0000-0000-000000000003';
 data:=public.resolve_list_items(id);
 IF jsonb_array_length(data)<>2 OR data->0->'anime_entry' ? 'notes' OR data->0->'anime_entry' ? 'user_id' THEN RAISE EXCEPTION 'FAIL pública mínima'; END IF;
 IF EXISTS(SELECT 1 FROM public.smart_list_configs WHERE list_id=id) THEN RAISE EXCEPTION 'FAIL regras privadas'; END IF;
 BEGIN PERFORM public.preview_smart_list(id,'dynamic',(SELECT r FROM public.test_rules),'{}','{}'); EXCEPTION WHEN OTHERS THEN IF SQLERRM='LIST_NOT_FOUND' THEN failed:=true; ELSE RAISE; END IF; END;
 IF NOT failed THEN RAISE EXCEPTION 'FAIL prévia de terceiro'; END IF;
 BEGIN PERFORM public.smart_compute_candidates('00000000-0000-0000-0000-000000000001',(SELECT r FROM public.test_rules)); RAISE EXCEPTION 'FAIL emissor interno exposto'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.anime_franchise_relations VALUES(10,11,'Sequel','falsa',now()); RAISE EXCEPTION 'FAIL vínculo forjado'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE anon;
SELECT set_config('request.jwt.claim.sub','',false);
DO $$ BEGIN BEGIN PERFORM public.save_smart_list(gen_random_uuid(),'Visitante',true,'fixed','{}','{}'); RAISE EXCEPTION 'FAIL anônimo grava'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; IF EXISTS(SELECT 1 FROM public.custom_lists WHERE NOT is_public) THEN RAISE EXCEPTION 'FAIL lista privada anônima'; END IF; END $$;
RESET ROLE;
SET ROLE service_role;
DO $$ BEGIN IF NOT public.claim_anime_relation_fetch() THEN RAISE EXCEPTION 'FAIL concessão inicial'; END IF; IF public.claim_anime_relation_fetch() THEN RAISE EXCEPTION 'FAIL concessão concorrente'; END IF; END $$;
RESET ROLE;
SELECT 'PASS: transação, retentativa, seleção, filtros, dinâmica, exceções, conversão e isolamento' AS resultado;
