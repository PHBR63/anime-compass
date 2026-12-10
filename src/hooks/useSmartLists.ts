import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import type { Json } from '@/integrations/supabase/types';
import type { CustomList } from './useCustomLists';
import type { AnimeEntry } from '@/lib/franchiseDetector';
import type { SmartRules, VerifiedRelation } from '@/lib/smartListLogic';

export interface ResolvedListItem { id: string; list_id: string; anime_entry_id: string; position: number; created_at: string; anime_entry: AnimeEntry | null }
export interface SmartPreview { revision: number; before: ResolvedListItem[]; after: AnimeEntry[] | ResolvedListItem[] }
/** Consulta a composição única do servidor respeitando as políticas da lista. */
export async function resolveListItems(listId: string): Promise<ResolvedListItem[]> {
  const { data, error } = await supabase.rpc('resolve_list_items', { p_list_id: listId });
  if (error) throw error;
  return (data ?? []) as unknown as ResolvedListItem[];
}
/** Regras e exceções são privadas, mesmo quando a lista é pública. */
export function useSmartListConfig(listId?: string) {
  const { user } = useAuth();
  return useQuery({ queryKey: ['smart-list-config', listId, user?.id], enabled: !!listId && !!user,
    queryFn: async () => { const { data, error } = await supabase.from('smart_list_configs').select('*').eq('list_id', listId ?? '').maybeSingle(); if (error) throw error; return data; },
  });
}
/** Revalida a composição após alterações da coleção; não requer navegador aberto para existir. */
export function useSmartListInvalidation() {
  const client = useQueryClient();
  const { user } = useAuth();
  useEffect(() => {
    if (!user) return;
    const channel = supabase.channel(`smart-lists:${user.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'anime_entries', filter: `user_id=eq.${user.id}` }, () => { client.invalidateQueries({ queryKey: ['list-items'] }); }).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [client, user]);
}
/** Converte mensagens de validação em orientações sem expor detalhes internos. */
export function smartListError(error: unknown): string {
  const msg = typeof error === 'object' && error !== null && 'message' in error ? String(error.message) : '';
  if (msg.includes('STALE_REVISION') || msg.includes('STALE_MEMBERSHIP')) return 'A lista mudou em outra janela. Feche e abra novamente para revisar.';
  if (msg.includes('INVALID_ENTRY_OWNER')) return 'Um anime não pertence mais à sua coleção. Atualize a seleção.';
  if (msg.includes('EMPTY_SELECTION')) return 'Selecione ao menos um anime.';
  if (msg.includes('CONFIRM_EMPTY')) return 'Confirme a criação da lista dinâmica sem resultados.';
  if (msg.includes('INVALID_RULES') || msg.includes('INVALID_INPUT')) return 'Confira os filtros, a faixa de nota e o nome da lista.';
  return 'Não foi possível salvar. Suas escolhas foram mantidas; tente novamente.';
}
export interface SaveSmartInput { operationId: string; name: string; isPublic: boolean; mode: 'fixed' | 'dynamic'; rules: SmartRules; entryIds: string[]; exclusions: string[]; pinned: string[]; listId?: string; revision?: number; confirmEmpty: boolean; expectedBefore: string[]; expectedAfter: string[] }
/** Salva lista e integrantes juntos; retentativas reutilizam a mesma operação. */
export function useSaveSmartList() {
  const client = useQueryClient();
  return useMutation({ mutationFn: async (v: SaveSmartInput) => {
    const { data, error } = await supabase.rpc('commit_smart_list', { p: {
      operationId: v.operationId, name: v.name.trim(), isPublic: v.isPublic, mode: v.mode,
      rules: v.rules, entryIds: v.entryIds, exclusions: v.exclusions, pinned: v.pinned,
      listId: v.listId ?? null, revision: v.revision ?? null, confirmEmpty: v.confirmEmpty,
      expectedBefore: v.expectedBefore, expectedAfter: v.expectedAfter,
    } as unknown as Json });
    if (error) throw error; return data as CustomList;
  }, onSuccess: () => { client.invalidateQueries({ queryKey: ['custom-lists'] }); client.invalidateQueries({ queryKey: ['list-items'] }); client.invalidateQueries({ queryKey: ['smart-list-config'] }); client.invalidateQueries({ queryKey: ['public-list'] }); toast.success('Lista salva com sucesso'); }, onError: e => toast.error(smartListError(e)) });
}
/** Solicita uma prévia privada antes de editar regras ou converter uma lista. */
export async function previewSmartList(listId: string | undefined, mode: 'fixed' | 'dynamic', rules: SmartRules, exclusions: string[], pinned: string[]): Promise<SmartPreview> {
  const { data, error } = await supabase.rpc('preview_smart_list', { p_list_id: listId ?? null, p_mode: mode, p_rules: rules as unknown as Json, p_exclusions: exclusions, p_pinned: pinned });
  if (error) throw error; return data as unknown as SmartPreview;
}
/** Carrega relações verificadas em páginas, sem limitar silenciosamente aos primeiros mil registros. */
export function useSmartRelations() {
  return useQuery({ queryKey: ['smart-relations'], staleTime: 300000, queryFn: async () => {
    const relations: VerifiedRelation[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from('anime_franchise_relations').select('mal_id,related_mal_id,relation').order('mal_id').order('related_mal_id').order('relation').range(offset, offset + 999);
      if (error) throw error; relations.push(...(data ?? [])); if ((data?.length ?? 0) < 1000) break;
    }
    return relations;
  } });
}
/** Verifica um lote limitado na fonte, preservando o cache em falhas temporárias. */
export function useVerifySmartRelations() {
  const client = useQueryClient();
  return useMutation({ mutationFn: async (malIds: number[]) => {
    const { data, error } = await supabase.functions.invoke('anime-relations', { body: { mal_ids: malIds } });
    if (error) throw new Error('Não foi possível verificar as relações agora.');
    if (!data?.success) throw new Error('A fonte está indisponível. Tente verificar novamente mais tarde.');
    return data as { success: boolean; checked: number; unavailable: number; not_found: number };
  }, onSuccess: data => { client.invalidateQueries({ queryKey: ['smart-relations'] }); client.invalidateQueries({ queryKey: ['smart-relation-checks'] }); toast.success(`${data.checked} títulos verificados${data.unavailable ? ` · ${data.unavailable} indisponíveis` : ''}`); }, onError: () => toast.error('Não foi possível verificar as relações agora. Suas escolhas foram mantidas.') });
}
