import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';

/**
 * Data do último avanço de episódio de cada entrada (histórico de progresso),
 * usada na ordenação "Último episódio", independente de outras edições.
 * Só consulta quando `ativo` é true (ordenação escolhida).
 */
export function useLastProgressMap(ativo: boolean) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ['last-progress-map', user?.id],
    enabled: !!user && ativo,
    staleTime: 1000 * 60 * 5,
    queryFn: async () => {
      const mapa = new Map<string, string>();
      const { data, error } = await supabase
        .from('episode_progress_history')
        .select('anime_entry_id, created_at')
        .eq('user_id', user!.id)
        .order('created_at', { ascending: false })
        .limit(10000);
      if (error) throw error;
      // Como vem do mais recente ao mais antigo, o primeiro de cada entrada é o último avanço
      (data ?? []).forEach((r) => { if (!mapa.has(r.anime_entry_id)) mapa.set(r.anime_entry_id, r.created_at); });
      return mapa;
    },
  });
  return { mapa: query.data ?? new Map<string, string>(), isLoading: query.isLoading && ativo };
}
