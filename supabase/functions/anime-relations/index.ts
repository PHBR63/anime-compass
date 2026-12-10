import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { parseAnimeRelations } from './relations.ts';
/** Responde sem incluir credenciais, URLs privadas ou conteúdo interno do banco. */
function respond(data: unknown, status = 200) { return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }); }
/** Consulta relações em lotes pequenos, separada de todos os importadores existentes. */
Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (request.method !== 'POST') return respond({ success: false, code: 'METHOD_NOT_ALLOWED' }, 405);
  const url = Deno.env.get('SUPABASE_URL'), anon = Deno.env.get('SUPABASE_ANON_KEY'), service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anon || !service) return respond({ success: false, code: 'UNAVAILABLE' }, 503);
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return respond({ success: false, code: 'UNAUTHORIZED' }, 401);
  const caller = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: auth, error: authError } = await caller.auth.getUser();
  if (authError || !auth.user) return respond({ success: false, code: 'UNAUTHORIZED' }, 401);
  let body: unknown; try { body = await request.json(); } catch { return respond({ success: false, code: 'INVALID_INPUT' }, 400); }
  if (!body || typeof body !== 'object' || !('mal_ids' in body) || !Array.isArray(body.mal_ids) || !body.mal_ids.length || body.mal_ids.length > 10 || body.mal_ids.some(id => !Number.isInteger(id) || id < 1 || id > 1000000)) return respond({ success: false, code: 'INVALID_INPUT' }, 400);
  const ids = [...new Set(body.mal_ids as number[])];
  const { data: owned, error: ownedError } = await caller.from('anime_entries').select('mal_id').eq('user_id', auth.user.id).in('mal_id', ids);
  if (ownedError || ids.some(id => !owned?.some(e => e.mal_id === id))) return respond({ success: false, code: 'FORBIDDEN' }, 403);
  const client = createClient(url, service, { auth: { persistSession: false } });
  const { data: cache, error: cacheError } = await client.from('anime_relation_checks').select('*').in('mal_id', ids);
  if (cacheError) return respond({ success: false, code: 'CACHE_UNAVAILABLE' }, 503);
  const now = Date.now();
  const pending = ids.filter(id => !cache?.some(c => c.mal_id === id && now - Date.parse(c.checked_at) < (c.result === 'unavailable' ? 60000 : 86400000)));
  let checked = ids.length - pending.length, unavailable = 0, notFound = 0;
  if (!pending.length) return respond({ success: true, checked, unavailable, not_found: notFound });
  const { data: claimed, error: claimError } = await client.rpc('claim_anime_relation_fetch');
  if (claimError || !claimed) return respond({ success: false, code: 'RETRY_LATER', retry_after: 65 }, 200);
  for (const id of pending) {
    const checkedAt = new Date().toISOString();
    try {
      const response = await fetch(`https://api.tenrai.org/v1/anime/${id}/relations`, { signal: AbortSignal.timeout(4500), headers: { Accept: 'application/json' } });
      if (response.status === 404) {
        const { error } = await client.from('anime_relation_checks').upsert({ mal_id: id, checked_at: checkedAt, result: 'not_found' });
        if (error) throw error; notFound++; continue;
      }
      if (!response.ok) throw new Error('SOURCE_UNAVAILABLE');
      const records = parseAnimeRelations(await response.json(), id, checkedAt);
      if (records.length) { const { error } = await client.from('anime_franchise_relations').upsert(records); if (error) throw error; }
      const { error } = await client.from('anime_relation_checks').upsert({ mal_id: id, checked_at: checkedAt, result: 'verified' });
      if (error) throw error; checked++;
    } catch {
      unavailable++;
      // Mantém relações anteriores e permite retentativa posterior sem fingir completude.
      await client.from('anime_relation_checks').upsert({ mal_id: id, checked_at: checkedAt, result: 'unavailable' });
    }
    await new Promise(resolve => setTimeout(resolve, 400));
  }
  return respond({ success: true, checked, unavailable, not_found: notFound });
});
