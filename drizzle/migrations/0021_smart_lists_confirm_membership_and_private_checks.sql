-- Diagnósticos da fonte são visíveis somente para títulos da própria coleção.
DROP POLICY relation_checks_read ON public.anime_relation_checks;
CREATE POLICY relation_checks_read ON public.anime_relation_checks FOR SELECT TO authenticated USING (mal_id IN (SELECT e.mal_id FROM public.anime_entries e WHERE e.user_id=(select auth.uid())));
CREATE INDEX IF NOT EXISTS anime_entries_owner_mal_idx ON public.anime_entries(user_id,mal_id);
-- A confirmação verifica integrantes anteriores e novos antes de delegar a transação.
CREATE FUNCTION public.commit_smart_list(p jsonb) RETURNS public.custom_lists LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE l public.custom_lists; list_id uuid; operation uuid; preview jsonb; expected_before uuid[]; expected_after uuid[]; actual_before uuid[]; actual_after uuid[]; ids uuid[]; exclusions uuid[]; pinned uuid[]; mode text;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'UNAUTHORIZED'; END IF;
 IF jsonb_typeof(p)<>'object' OR NOT (p ?& ARRAY['operationId','name','isPublic','mode','rules','entryIds','exclusions','pinned','expectedBefore','expectedAfter','confirmEmpty']) THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
 operation:=(p->>'operationId')::uuid; list_id:=NULLIF(p->>'listId','')::uuid; mode:=p->>'mode';
 IF operation IS NULL THEN RAISE EXCEPTION 'INVALID_INPUT'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||operation::text,0));
 IF list_id IS NOT NULL THEN SELECT * INTO l FROM public.custom_lists WHERE id=list_id AND user_id=auth.uid() FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'LIST_NOT_FOUND'; END IF; IF l.operation_id=operation THEN RETURN l; END IF;
 ELSE SELECT * INTO l FROM public.custom_lists WHERE user_id=auth.uid() AND operation_id=operation; IF FOUND THEN RETURN l; END IF; END IF;
 PERFORM public.validate_smart_rules(p->'rules');
 SELECT COALESCE(array_agg(v::uuid),'{}') INTO ids FROM jsonb_array_elements_text(p->'entryIds') v;
 SELECT COALESCE(array_agg(v::uuid),'{}') INTO exclusions FROM jsonb_array_elements_text(p->'exclusions') v;
 SELECT COALESCE(array_agg(v::uuid),'{}') INTO pinned FROM jsonb_array_elements_text(p->'pinned') v;
 SELECT COALESCE(array_agg(v::uuid ORDER BY v),'{}') INTO expected_before FROM jsonb_array_elements_text(p->'expectedBefore') v;
 SELECT COALESCE(array_agg(v::uuid ORDER BY v),'{}') INTO expected_after FROM jsonb_array_elements_text(p->'expectedAfter') v;
 IF cardinality(ids)>5000 OR cardinality(expected_before)>5000 OR cardinality(expected_after)>5000 THEN RAISE EXCEPTION 'INVALID_ITEMS'; END IF;
 preview:=public.preview_smart_list(list_id,mode,p->'rules',exclusions,pinned);
 SELECT COALESCE(array_agg((v->>'anime_entry_id')::uuid ORDER BY v->>'anime_entry_id'),'{}') INTO actual_before FROM jsonb_array_elements(preview->'before') v;
 IF mode='fixed' AND list_id IS NULL THEN SELECT COALESCE(array_agg(id ORDER BY id),'{}') INTO actual_after FROM unnest(ids) id;
 ELSE SELECT COALESCE(array_agg(COALESCE(v->>'anime_entry_id',v->>'id')::uuid ORDER BY COALESCE(v->>'anime_entry_id',v->>'id')),'{}') INTO actual_after FROM jsonb_array_elements(preview->'after') v; END IF;
 IF actual_before<>expected_before OR actual_after<>expected_after THEN RAISE EXCEPTION 'STALE_MEMBERSHIP'; END IF;
 RETURN public.save_smart_list(operation,p->>'name',(p->>'isPublic')::boolean,mode,p->'rules',ids,exclusions,pinned,list_id,NULLIF(p->>'revision','')::bigint,(p->>'confirmEmpty')::boolean);
END $$;
REVOKE ALL ON FUNCTION public.commit_smart_list(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.commit_smart_list(jsonb) TO authenticated;