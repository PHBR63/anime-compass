-- Mantém as listas existentes fixas e adiciona revisões para edição concorrente.
ALTER TABLE public.custom_lists ADD COLUMN IF NOT EXISTS list_mode text NOT NULL DEFAULT 'fixed' CHECK (list_mode IN ('fixed','dynamic'));
ALTER TABLE public.custom_lists ADD COLUMN IF NOT EXISTS smart_revision bigint NOT NULL DEFAULT 0;
ALTER TABLE public.custom_lists ADD COLUMN IF NOT EXISTS operation_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS custom_lists_operation_idx ON public.custom_lists(user_id,operation_id) WHERE operation_id IS NOT NULL;
CREATE TABLE public.smart_list_configs (list_id uuid PRIMARY KEY REFERENCES public.custom_lists(id) ON DELETE CASCADE, user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, rules jsonb NOT NULL, exclusions uuid[] NOT NULL DEFAULT '{}', pinned uuid[] NOT NULL DEFAULT '{}');
GRANT SELECT,INSERT,UPDATE,DELETE ON public.smart_list_configs TO authenticated;
GRANT ALL ON public.smart_list_configs TO service_role;
ALTER TABLE public.smart_list_configs ENABLE ROW LEVEL SECURITY;
CREATE POLICY smart_configs_select ON public.smart_list_configs FOR SELECT TO authenticated USING (user_id=(select auth.uid()));
CREATE POLICY smart_configs_insert ON public.smart_list_configs FOR INSERT TO authenticated WITH CHECK (user_id=(select auth.uid()) AND EXISTS (SELECT 1 FROM public.custom_lists l WHERE l.id=list_id AND l.user_id=(select auth.uid())));
CREATE POLICY smart_configs_update ON public.smart_list_configs FOR UPDATE TO authenticated USING (user_id=(select auth.uid())) WITH CHECK (user_id=(select auth.uid()) AND EXISTS (SELECT 1 FROM public.custom_lists l WHERE l.id=list_id AND l.user_id=(select auth.uid())));
CREATE POLICY smart_configs_delete ON public.smart_list_configs FOR DELETE TO authenticated USING (user_id=(select auth.uid()));
CREATE INDEX smart_configs_owner_idx ON public.smart_list_configs(user_id);
CREATE TABLE public.anime_franchise_relations (mal_id integer NOT NULL, related_mal_id integer NOT NULL, relation text NOT NULL, source text NOT NULL DEFAULT 'tenrai', checked_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(mal_id,related_mal_id,relation), CHECK (mal_id>0 AND related_mal_id>0));
GRANT SELECT ON public.anime_franchise_relations TO authenticated;
GRANT ALL ON public.anime_franchise_relations TO service_role;
ALTER TABLE public.anime_franchise_relations ENABLE ROW LEVEL SECURITY;
CREATE POLICY franchise_relations_read ON public.anime_franchise_relations FOR SELECT TO authenticated USING (true);
CREATE INDEX franchise_relations_target_idx ON public.anime_franchise_relations(related_mal_id);
CREATE TABLE public.anime_relation_checks (mal_id integer PRIMARY KEY CHECK(mal_id>0), checked_at timestamptz NOT NULL DEFAULT now(), result text NOT NULL CHECK(result IN ('verified','unavailable','not_found')));
GRANT SELECT ON public.anime_relation_checks TO authenticated;
GRANT ALL ON public.anime_relation_checks TO service_role;
ALTER TABLE public.anime_relation_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY relation_checks_read ON public.anime_relation_checks FOR SELECT TO authenticated USING (true);
-- Valida regras no servidor antes de interpretar filtros.
CREATE FUNCTION public.validate_smart_rules(r jsonb) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
DECLARE k text; n numeric;
BEGIN
 IF r IS NULL OR jsonb_typeof(r)<>'object' OR r->>'version'<>'1' OR r->>'viewMode' NOT IN ('individual','franchise') OR r->>'classification' NOT IN ('all','rated','unrated') OR jsonb_typeof(r->'onlyFavorites')<>'boolean' OR length(COALESCE(r->>'search',''))>200 THEN RAISE EXCEPTION 'INVALID_RULES'; END IF;
 IF NOT (r ?& ARRAY['version','search','statuses','minRating','maxRating','classification','onlyFavorites','genres','years','formats','maxRemaining','viewMode','franchiseCriteria','franchiseSize','groupOverrides']) THEN RAISE EXCEPTION 'INVALID_RULES'; END IF;
 FOR k IN SELECT jsonb_object_keys(r) LOOP IF k NOT IN ('version','search','statuses','minRating','maxRating','classification','onlyFavorites','genres','years','formats','maxRemaining','viewMode','franchiseCriteria','franchiseSize','groupOverrides') THEN RAISE EXCEPTION 'INVALID_RULES'; END IF; END LOOP;
 FOR k IN SELECT unnest(ARRAY['statuses','genres','years','formats']) LOOP IF jsonb_typeof(r->k)<>'array' OR jsonb_array_length(r->k)>100 THEN RAISE EXCEPTION 'INVALID_RULES'; END IF; END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(r->'statuses') s WHERE s NOT IN ('watching','completed','paused','dropped','not_started')) THEN RAISE EXCEPTION 'INVALID_RULES'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(r->'formats') s WHERE s NOT IN ('TV','Movie','OVA','ONA','Special','TV Special')) THEN RAISE EXCEPTION 'INVALID_RULES'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(r->'years') s WHERE jsonb_typeof(s)<>'number' OR (s::text)::numeric NOT BETWEEN 1800 AND 2200 OR (s::text)::numeric<>trunc((s::text)::numeric)) THEN RAISE EXCEPTION 'INVALID_RULES'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(r->'genres') s WHERE jsonb_typeof(s)<>'string' OR length(s::text)>100) THEN RAISE EXCEPTION 'INVALID_RULES'; END IF;
 IF jsonb_typeof(r->'minRating')<>'number' OR jsonb_typeof(r->'maxRating')<>'number' OR (r->>'minRating')::numeric NOT BETWEEN 0 AND 5 OR (r->>'maxRating')::numeric NOT BETWEEN 0 AND 5 OR (r->>'minRating')::numeric>(r->>'maxRating')::numeric THEN RAISE EXCEPTION 'INVALID_RULES'; END IF;
 IF r->'maxRemaining'<>'null'::jsonb THEN n:=(r->>'maxRemaining')::numeric; IF jsonb_typeof(r->'maxRemaining')<>'number' OR n<1 OR n>10000 OR n<>trunc(n) THEN RAISE EXCEPTION 'INVALID_RULES'; END IF; END IF;
 IF r->'franchiseCriteria'<>'null'::jsonb AND r->>'franchiseCriteria' NOT IN ('completed','in_progress','multi_season','high_rated','nearly_complete','abandoned') THEN RAISE EXCEPTION 'INVALID_RULES'; END IF;
 IF r->'franchiseSize'<>'null'::jsonb AND r->>'franchiseSize' NOT IN ('small','medium','large') THEN RAISE EXCEPTION 'INVALID_RULES'; END IF;
 IF jsonb_typeof(r->'groupOverrides')<>'object' OR pg_column_size(r->'groupOverrides')>100000 THEN RAISE EXCEPTION 'INVALID_RULES'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_each(r->'groupOverrides') x WHERE x.key!~'^[0-9]+$' OR jsonb_typeof(x.value)<>'string' OR length(x.value::text)>120) THEN RAISE EXCEPTION 'INVALID_RULES'; END IF;
END $$;
-- Compara títulos Unicode sem descartar caracteres japoneses.
CREATE FUNCTION public.smart_normalize_title(t text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=public AS $$ SELECT lower(regexp_replace(translate(COALESCE(t,''),'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC'),'\s+',' ','g')) $$;
CREATE FUNCTION public.smart_base_title(t text) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE v text:=trim(t);
BEGIN
 v:=regexp_replace(v,'\s+(2nd|3rd|4th|5th|6th|7th|8th|9th|10th)\s+season|\s+season\s+[0-9]+|\s+part\s+[0-9]+|\s+cour\s+[0-9]+','','gi');
 v:=regexp_replace(v,'\s+(II|III|IV|V|VI|VII|VIII|IX|X)($|:)|\s+[0-9]+(期|ki)$','','g');
 v:=regexp_replace(v,'\s+(final\s+season|the\s+final|final\s+chapter|new\s+world|new\s+series|next\s+generations?|shippuden|shippuuden|brotherhood)|\s+(gt|z|kai|super|zero|re:?|2|3)$','','gi');
 v:=regexp_replace(v,'\s+(the\s+movie|movie\s*[0-9]*|film\s*[0-9]*|gekijou?ban|ova\s*[0-9]*|oad\s*[0-9]*|specials?\s*[0-9]*|recap|prologue|epilogue|episode\s+0)|\s+-hen$','','gi');
 IF v~'^.{4,}[:：]' THEN v:=split_part(translate(v,'：',':'),':',1); END IF;
 RETURN lower(trim(regexp_replace(regexp_replace(v,'[^[:alnum:][:space:]]','','g'),'\s+',' ','g')));
END $$;
CREATE FUNCTION public.smart_franchise_key(m integer,t text,r jsonb) RETURNS text LANGUAGE sql STABLE SET search_path=public AS $$
 WITH RECURSIVE connected(id) AS (SELECT m UNION SELECT CASE WHEN f.mal_id=c.id THEN f.related_mal_id ELSE f.mal_id END FROM connected c JOIN public.anime_franchise_relations f ON (f.mal_id=c.id OR f.related_mal_id=c.id) WHERE f.relation IN ('Sequel','Prequel','Side Story','Parent Story','Full Story','Alternative Version','Spin-off'))
 SELECT COALESCE(NULLIF(r->'groupOverrides'->>m::text,''),CASE WHEN (SELECT count(*) FROM connected)>1 THEN 'relation:'||(SELECT min(id) FROM connected)::text ELSE 'title:'||COALESCE(NULLIF(public.smart_base_title(t),''),m::text) END) $$;
CREATE FUNCTION public.smart_entry_matches(e public.anime_entries,c public.anime_catalog,r jsonb) RETURNS boolean LANGUAGE sql STABLE SET search_path=public AS $$
 SELECT NOT COALESCE(e.is_archived,false)
 AND (jsonb_array_length(r->'statuses')=0 OR r->'statuses' ? e.status::text)
 AND (NOT (r->>'onlyFavorites')::boolean OR COALESCE(e.is_favorite,false))
 AND (r->>'classification'='all' OR (r->>'classification'='rated' AND COALESCE(e.rating,0)>0) OR (r->>'classification'='unrated' AND COALESCE(e.rating,0)=0))
 AND ((r->>'minRating')::numeric=0 OR COALESCE(e.rating,0)>=(r->>'minRating')::numeric)
 AND (COALESCE(e.rating,0)<=(r->>'maxRating')::numeric)
 AND (jsonb_array_length(r->'formats')=0 OR r->'formats' ? COALESCE(c.type,CASE WHEN e.title~*'\s+(movie|film|the movie|gekijou?ban)' THEN 'Movie' WHEN e.title~*'\s+(ova|oad|special|recap|prologue|epilogue)' THEN 'Special' ELSE 'TV' END))
 AND (jsonb_array_length(r->'years')=0 OR r->'years' @> jsonb_build_array(c.year))
 AND (jsonb_array_length(r->'genres')=0 OR EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.genres)='array' THEN c.genres ELSE '[]' END) g WHERE r->'genres' ? (g->>'name')))
 AND (r->'maxRemaining'='null'::jsonb OR (e.total_episodes>0 AND greatest(0,e.total_episodes-COALESCE(e.episodes_watched,0)) BETWEEN 1 AND (r->>'maxRemaining')::integer))
 AND (trim(r->>'search')='' OR position(public.smart_normalize_title(trim(r->>'search')) in public.smart_normalize_title(e.title))>0 OR position(public.smart_normalize_title(trim(r->>'search')) in public.smart_normalize_title(c.title_english))>0 OR position(public.smart_normalize_title(trim(r->>'search')) in public.smart_normalize_title(c.title_japanese))>0) $$;
-- Uso interno: só os emissores protegidos abaixo podem solicitar dados de outra conta.
CREATE FUNCTION public.smart_compute_candidates(owner_id uuid,r jsonb) RETURNS SETOF public.anime_entries LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 WITH collection AS MATERIALIZED (SELECT e.*,public.smart_franchise_key(e.mal_id,e.title,r) AS group_key FROM public.anime_entries e WHERE e.user_id=owner_id AND NOT COALESCE(e.is_archived,false)),
 groups AS (SELECT group_key,count(*) n,count(*) FILTER(WHERE status='completed') completed,count(*) FILTER(WHERE status='watching') watching,count(*) FILTER(WHERE status IN ('paused','dropped')) abandoned,avg(rating) FILTER(WHERE rating>0) rating,sum(COALESCE(total_episodes,0)) total,sum(COALESCE(episodes_watched,0)) watched,count(*) FILTER(WHERE COALESCE(total_episodes,0)<=0) unknown FROM collection GROUP BY group_key)
 SELECT e FROM public.anime_entries e LEFT JOIN public.anime_catalog c ON c.mal_id=e.mal_id JOIN collection x ON x.id=e.id JOIN groups g ON g.group_key=x.group_key
 WHERE public.smart_entry_matches(e,c,r) AND (r->>'viewMode'<>'franchise' OR (
 (r->'franchiseCriteria'='null'::jsonb OR CASE r->>'franchiseCriteria' WHEN 'completed' THEN g.completed=g.n WHEN 'in_progress' THEN g.watching>0 WHEN 'multi_season' THEN g.n>1 WHEN 'high_rated' THEN g.rating>=4 WHEN 'nearly_complete' THEN g.n>1 AND g.unknown=0 AND g.total>0 AND round(100.0*g.watched/NULLIF(g.total,0)) BETWEEN 75 AND 99 WHEN 'abandoned' THEN g.abandoned>0 AND g.watching=0 ELSE false END)
 AND (r->'franchiseSize'='null'::jsonb OR (g.unknown=0 AND CASE r->>'franchiseSize' WHEN 'small' THEN g.total<25 WHEN 'medium' THEN g.total>=25 AND g.total<50 WHEN 'large' THEN g.total>=50 ELSE false END))))
 ORDER BY e.title,e.id $$;
REVOKE ALL ON FUNCTION public.smart_compute_candidates(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.smart_compute_candidates(uuid,jsonb) TO service_role;
CREATE FUNCTION public.smart_dynamic_items(p_list_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE l public.custom_lists; cfg public.smart_list_configs; result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RETURN '[]'::jsonb; END IF;
 SELECT * INTO l FROM public.custom_lists WHERE id=p_list_id;
 IF NOT FOUND OR (l.user_id<>auth.uid() AND NOT COALESCE(l.is_public,false)) THEN RAISE EXCEPTION 'LIST_NOT_FOUND'; END IF;
 SELECT * INTO cfg FROM public.smart_list_configs WHERE list_id=l.id;
 IF NOT FOUND OR l.list_mode<>'dynamic' THEN RETURN '[]'::jsonb; END IF;
 WITH members AS (SELECT * FROM public.smart_compute_candidates(l.user_id,cfg.rules) e WHERE NOT e.id=ANY(cfg.exclusions) UNION SELECT * FROM public.anime_entries e WHERE e.user_id=l.user_id AND e.id=ANY(cfg.pinned) AND NOT COALESCE(e.is_archived,false)), ordered AS (SELECT e.*,row_number() OVER(ORDER BY title,id) AS pos FROM members e)
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',e.id,'list_id',l.id,'anime_entry_id',e.id,'position',e.pos,'created_at',e.created_at,'anime_entry',CASE WHEN l.user_id=auth.uid() THEN to_jsonb(e)-'pos' ELSE to_jsonb(e)-ARRAY['pos','user_id','notes','notes_has_spoilers'] END) ORDER BY e.pos),'[]'::jsonb) INTO result FROM ordered e;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.smart_dynamic_items(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.smart_dynamic_items(uuid) TO authenticated,service_role;
CREATE FUNCTION public.resolve_list_items(p_list_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=public AS $$
DECLARE mode text; result jsonb;
BEGIN
 SELECT list_mode INTO mode FROM public.custom_lists WHERE id=p_list_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'LIST_NOT_FOUND'; END IF;
 IF mode='dynamic' THEN IF auth.uid() IS NULL THEN RETURN '[]'::jsonb; END IF; RETURN public.smart_dynamic_items(p_list_id); END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',li.id,'list_id',li.list_id,'anime_entry_id',li.anime_entry_id,'position',li.position,'created_at',li.created_at,'anime_entry',to_jsonb(e)) ORDER BY li.position,li.id),'[]'::jsonb) INTO result FROM public.list_items li LEFT JOIN public.anime_entries e ON e.id=li.anime_entry_id WHERE li.list_id=p_list_id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.resolve_list_items(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_list_items(uuid) TO anon,authenticated,service_role;
-- Prévia privada: retorna revisão, integrantes e configuração apenas ao proprietário.
CREATE FUNCTION public.preview_smart_list(p_list_id uuid,p_mode text,p_rules jsonb,p_exclusions uuid[] DEFAULT '{}',p_pinned uuid[] DEFAULT '{}') RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE l public.custom_lists; before_items jsonb; after_items jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
 IF p_mode NOT IN ('fixed','dynamic') THEN RAISE EXCEPTION 'INVALID_MODE'; END IF;
 PERFORM public.validate_smart_rules(p_rules);
 IF p_list_id IS NOT NULL THEN SELECT * INTO l FROM public.custom_lists WHERE id=p_list_id AND user_id=auth.uid(); IF NOT FOUND THEN RAISE EXCEPTION 'LIST_NOT_FOUND'; END IF; before_items:=public.resolve_list_items(l.id); ELSE before_items:='[]'; END IF;
 IF cardinality(p_exclusions)>5000 OR cardinality(p_pinned)>5000 THEN RAISE EXCEPTION 'TOO_MANY_ITEMS'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(p_exclusions||p_pinned) id WHERE NOT EXISTS(SELECT 1 FROM public.anime_entries e WHERE e.id=id AND e.user_id=auth.uid())) THEN RAISE EXCEPTION 'INVALID_ENTRY_OWNER'; END IF;
 IF p_mode='fixed' AND p_list_id IS NOT NULL THEN after_items:=before_items;
 ELSE WITH members AS (SELECT * FROM public.smart_compute_candidates(auth.uid(),p_rules) e WHERE NOT e.id=ANY(p_exclusions) UNION SELECT * FROM public.anime_entries e WHERE e.user_id=auth.uid() AND e.id=ANY(p_pinned) AND NOT COALESCE(e.is_archived,false)) SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY e.title,e.id),'[]') INTO after_items FROM members e; END IF;
 RETURN jsonb_build_object('revision',COALESCE(l.smart_revision,0),'before',before_items,'after',after_items);
END $$;
REVOKE ALL ON FUNCTION public.preview_smart_list(uuid,text,jsonb,uuid[],uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.preview_smart_list(uuid,text,jsonb,uuid[],uuid[]) TO authenticated;
CREATE FUNCTION public.save_smart_list(p_operation_id uuid,p_name text,p_public boolean,p_mode text,p_rules jsonb,p_entry_ids uuid[],p_exclusions uuid[] DEFAULT '{}',p_pinned uuid[] DEFAULT '{}',p_list_id uuid DEFAULT NULL,p_revision bigint DEFAULT NULL,p_confirm_empty boolean DEFAULT false) RETURNS public.custom_lists LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l public.custom_lists; ids uuid[]; existing uuid[]; preview jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
 IF p_operation_id IS NULL OR length(trim(p_name)) NOT BETWEEN 1 AND 50 OR p_mode NOT IN ('fixed','dynamic') OR p_public IS NULL THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
 PERFORM public.validate_smart_rules(p_rules);
 IF p_list_id IS NULL THEN
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||p_operation_id::text,0));
 SELECT * INTO l FROM public.custom_lists WHERE user_id=auth.uid() AND operation_id=p_operation_id;
 IF FOUND THEN RETURN l; END IF;
 ELSE
 SELECT * INTO l FROM public.custom_lists WHERE id=p_list_id AND user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LIST_NOT_FOUND'; END IF;
 IF p_revision IS NULL OR l.smart_revision<>p_revision THEN RAISE EXCEPTION 'STALE_REVISION'; END IF;
 END IF;
 IF p_entry_ids IS NULL OR p_exclusions IS NULL OR p_pinned IS NULL OR cardinality(p_entry_ids)>5000 OR cardinality(p_exclusions)>5000 OR cardinality(p_pinned)>5000 THEN RAISE EXCEPTION 'INVALID_ITEMS'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(p_entry_ids||p_exclusions||p_pinned) id WHERE NOT EXISTS(SELECT 1 FROM public.anime_entries e WHERE e.id=id AND e.user_id=auth.uid())) THEN RAISE EXCEPTION 'INVALID_ENTRY_OWNER'; END IF;
 IF cardinality(p_entry_ids)<>(SELECT count(DISTINCT id) FROM unnest(p_entry_ids) id) THEN RAISE EXCEPTION 'DUPLICATE_ITEMS'; END IF;
 IF p_mode='fixed' THEN
 ids:=p_entry_ids;
 IF l.id IS NOT NULL AND l.list_mode='dynamic' THEN SELECT COALESCE(array_agg((v->>'anime_entry_id')::uuid ORDER BY (v->>'position')::integer),'{}') INTO ids FROM jsonb_array_elements(public.smart_dynamic_items(l.id)) v;
 ELSIF l.id IS NOT NULL THEN SELECT COALESCE(array_agg(anime_entry_id ORDER BY position,id),'{}') INTO ids FROM public.list_items WHERE list_id=l.id; END IF;
 IF cardinality(ids)=0 AND l.id IS NULL THEN RAISE EXCEPTION 'EMPTY_SELECTION'; END IF;
 ELSE
 preview:=public.preview_smart_list(p_list_id,p_mode,p_rules,p_exclusions,p_pinned);
 IF jsonb_array_length(preview->'after')=0 AND p_list_id IS NULL AND NOT p_confirm_empty THEN RAISE EXCEPTION 'CONFIRM_EMPTY'; END IF;
 END IF;
 IF l.id IS NULL THEN INSERT INTO public.custom_lists(user_id,name,description,is_public,list_mode,operation_id) VALUES(auth.uid(),trim(p_name),'Lista inteligente',p_public,p_mode,p_operation_id) RETURNING * INTO l;
 ELSE UPDATE public.custom_lists SET name=trim(p_name),is_public=p_public,list_mode=p_mode,smart_revision=smart_revision+1,updated_at=now() WHERE id=l.id RETURNING * INTO l; END IF;
 IF p_mode='dynamic' THEN
 INSERT INTO public.smart_list_configs(list_id,user_id,rules,exclusions,pinned) VALUES(l.id,auth.uid(),p_rules,p_exclusions,p_pinned) ON CONFLICT(list_id) DO UPDATE SET rules=excluded.rules,exclusions=excluded.exclusions,pinned=excluded.pinned;
 DELETE FROM public.list_items WHERE list_id=l.id;
 ELSE
 DELETE FROM public.list_items WHERE list_id=l.id;
 INSERT INTO public.list_items(list_id,anime_entry_id,position) SELECT l.id,id,ord::integer FROM unnest(ids) WITH ORDINALITY AS x(id,ord);
 DELETE FROM public.smart_list_configs WHERE list_id=l.id;
 END IF;
 RETURN l;
END $$;
REVOKE ALL ON FUNCTION public.save_smart_list(uuid,text,boolean,text,jsonb,uuid[],uuid[],uuid[],uuid,bigint,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_smart_list(uuid,text,boolean,text,jsonb,uuid[],uuid[],uuid[],uuid,bigint,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.validate_smart_rules(jsonb),public.smart_normalize_title(text),public.smart_base_title(text),public.smart_franchise_key(integer,text,jsonb),public.smart_entry_matches(public.anime_entries,public.anime_catalog,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.validate_smart_rules(jsonb),public.smart_normalize_title(text),public.smart_base_title(text),public.smart_franchise_key(integer,text,jsonb),public.smart_entry_matches(public.anime_entries,public.anime_catalog,jsonb) TO authenticated,service_role;