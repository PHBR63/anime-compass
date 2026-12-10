-- Impede configuração inválida mesmo por escrita direta do proprietário.
CREATE FUNCTION public.guard_smart_config() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN PERFORM public.validate_smart_rules(NEW.rules); IF cardinality(NEW.exclusions)>5000 OR cardinality(NEW.pinned)>5000 OR EXISTS(SELECT 1 FROM unnest(NEW.exclusions||NEW.pinned) x WHERE NOT EXISTS(SELECT 1 FROM public.anime_entries e WHERE e.id=x AND e.user_id=NEW.user_id)) THEN RAISE EXCEPTION 'INVALID_ENTRY_OWNER'; END IF; RETURN NEW; END $$;
CREATE TRIGGER validate_smart_config BEFORE INSERT OR UPDATE ON public.smart_list_configs FOR EACH ROW EXECUTE FUNCTION public.guard_smart_config();
-- Toda edição altera a revisão, incluindo alterações feitas pela interface antiga.
CREATE FUNCTION public.bump_smart_revision() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN NEW.smart_revision:=OLD.smart_revision+1; RETURN NEW; END $$;
CREATE TRIGGER bump_smart_revision BEFORE UPDATE ON public.custom_lists FOR EACH ROW EXECUTE FUNCTION public.bump_smart_revision();
-- Retentativas e edições fixas preservam os registros existentes.
CREATE OR REPLACE FUNCTION public.save_smart_list(p_operation_id uuid,p_name text,p_public boolean,p_mode text,p_rules jsonb,p_entry_ids uuid[],p_exclusions uuid[] DEFAULT '{}',p_pinned uuid[] DEFAULT '{}',p_list_id uuid DEFAULT NULL,p_revision bigint DEFAULT NULL,p_confirm_empty boolean DEFAULT false) RETURNS public.custom_lists LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l public.custom_lists; ids uuid[]; preview jsonb; old_mode text; new_list boolean:=false;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
 IF p_operation_id IS NULL OR p_name IS NULL OR length(trim(p_name)) NOT BETWEEN 1 AND 50 OR p_mode IS NULL OR p_mode NOT IN ('fixed','dynamic') OR p_public IS NULL THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
 PERFORM public.validate_smart_rules(p_rules);
 IF p_list_id IS NULL THEN
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||p_operation_id::text,0));
 SELECT * INTO l FROM public.custom_lists WHERE user_id=auth.uid() AND operation_id=p_operation_id;
 IF FOUND THEN RETURN l; END IF;
 ELSE
 SELECT * INTO l FROM public.custom_lists WHERE id=p_list_id AND user_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'LIST_NOT_FOUND'; END IF;
 IF l.operation_id=p_operation_id THEN RETURN l; END IF;
 IF p_revision IS NULL OR l.smart_revision<>p_revision THEN RAISE EXCEPTION 'STALE_REVISION'; END IF;
 END IF;
 old_mode:=l.list_mode;
 IF p_entry_ids IS NULL OR p_exclusions IS NULL OR p_pinned IS NULL OR cardinality(p_entry_ids)>5000 OR cardinality(p_exclusions)>5000 OR cardinality(p_pinned)>5000 THEN RAISE EXCEPTION 'INVALID_ITEMS'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(p_entry_ids||p_exclusions||p_pinned) x WHERE NOT EXISTS(SELECT 1 FROM public.anime_entries e WHERE e.id=x AND e.user_id=auth.uid())) THEN RAISE EXCEPTION 'INVALID_ENTRY_OWNER'; END IF;
 IF cardinality(p_entry_ids)<>(SELECT count(DISTINCT x) FROM unnest(p_entry_ids) x) THEN RAISE EXCEPTION 'DUPLICATE_ITEMS'; END IF;
 IF p_mode='fixed' THEN
 ids:=p_entry_ids;
 IF l.id IS NOT NULL AND old_mode='dynamic' THEN SELECT COALESCE(array_agg((v->>'anime_entry_id')::uuid ORDER BY (v->>'position')::integer),'{}') INTO ids FROM jsonb_array_elements(public.smart_dynamic_items(l.id)) v; END IF;
 IF cardinality(ids)=0 AND l.id IS NULL THEN RAISE EXCEPTION 'EMPTY_SELECTION'; END IF;
 ELSE
 preview:=public.preview_smart_list(p_list_id,p_mode,p_rules,p_exclusions,p_pinned);
 IF jsonb_array_length(preview->'after')=0 AND p_list_id IS NULL AND NOT COALESCE(p_confirm_empty,false) THEN RAISE EXCEPTION 'CONFIRM_EMPTY'; END IF;
 END IF;
 IF l.id IS NULL THEN new_list:=true; INSERT INTO public.custom_lists(user_id,name,description,is_public,list_mode,operation_id) VALUES(auth.uid(),trim(p_name),'Lista inteligente',p_public,p_mode,p_operation_id) RETURNING * INTO l;
 ELSE UPDATE public.custom_lists SET name=trim(p_name),is_public=p_public,list_mode=p_mode,operation_id=p_operation_id,updated_at=now() WHERE id=l.id RETURNING * INTO l; END IF;
 IF p_mode='dynamic' THEN
 INSERT INTO public.smart_list_configs(list_id,user_id,rules,exclusions,pinned) VALUES(l.id,auth.uid(),p_rules,p_exclusions,p_pinned) ON CONFLICT(list_id) DO UPDATE SET rules=excluded.rules,exclusions=excluded.exclusions,pinned=excluded.pinned;
 DELETE FROM public.list_items WHERE list_id=l.id;
 ELSIF new_list OR old_mode='dynamic' THEN
 INSERT INTO public.list_items(list_id,anime_entry_id,position) SELECT l.id,id,ord::integer FROM unnest(ids) WITH ORDINALITY AS x(id,ord);
 DELETE FROM public.smart_list_configs WHERE list_id=l.id;
 END IF;
 RETURN l;
END $$;
-- Uma concessão global recuperável evita exceder limites da fonte entre usuários/janelas.
CREATE TABLE public.anime_relation_fetch_guard(id boolean PRIMARY KEY DEFAULT true CHECK(id),lease_until timestamptz NOT NULL DEFAULT '-infinity');
GRANT ALL ON public.anime_relation_fetch_guard TO service_role;
ALTER TABLE public.anime_relation_fetch_guard ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.claim_anime_relation_fetch() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ DECLARE claimed boolean:=false; BEGIN INSERT INTO public.anime_relation_fetch_guard(id,lease_until) VALUES(true,now()+interval '65 seconds') ON CONFLICT(id) DO UPDATE SET lease_until=excluded.lease_until WHERE anime_relation_fetch_guard.lease_until<now() RETURNING true INTO claimed; RETURN COALESCE(claimed,false); END $$;
REVOKE ALL ON FUNCTION public.claim_anime_relation_fetch() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_anime_relation_fetch() TO service_role;
REVOKE ALL ON FUNCTION public.guard_smart_config(),public.bump_smart_revision() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.guard_smart_config(),public.bump_smart_revision() TO service_role;