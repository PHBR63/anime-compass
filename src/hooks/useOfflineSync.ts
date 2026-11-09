import { useState, useEffect, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';
import { useOnlineStatus } from './useOnlineStatus';
import { toast } from 'sonner';
import {
  getPendingOperations,
  getPendingCount,
  removeFromQueue,
  incrementRetryCount,
  type PendingOperation,
  type OperationType,
} from '@/lib/offlineQueue';
import { replayOfflineQueue, withOfflineSyncLock } from '@/lib/offlineReplay';
import { incrementalSync, hasServerUpdates } from '@/lib/incrementalSync';

/** Envia a operação da fila com os mesmos limites da conta que a criou. */
async function sendPendingOperation(operation: PendingOperation) {
  const { id, user_id: _owner, ...fields } = operation.data;
  const owner = operation.userId;
  switch (operation.type) {
    case 'add-anime':
      return supabase.from('anime_entries').insert({ ...operation.data, user_id: owner } as never);
    case 'add-review':
      return supabase.from('reviews').insert({ ...operation.data, user_id: owner } as never);
    case 'update-anime':
    case 'update-progress':
    case 'toggle-favorite': {
      if (typeof id !== 'string' || !id) throw new Error('Registro da lista inválido.');
      const result = await supabase.from('anime_entries').update(fields as never)
        .eq('id', id).eq('user_id', owner).select('id').maybeSingle();
      return { error: result.error ?? (result.data ? null : new Error('Registro da lista não encontrado.')) };
    }
    case 'delete-anime':
      if (typeof id !== 'string' || !id) throw new Error('Registro da lista inválido.');
      return supabase.from('anime_entries').delete().eq('id', id).eq('user_id', owner);
    case 'update-review': {
      if (typeof id !== 'string' || !id) throw new Error('Avaliação inválida.');
      // mal_id identifica a consulta da tela; não é um campo editável da avaliação.
      const { mal_id: _anime, ...updates } = fields;
      const result = await supabase.from('reviews').update(updates as never)
        .eq('id', id).eq('user_id', owner).select('id').maybeSingle();
      return { error: result.error ?? (result.data ? null : new Error('Avaliação não encontrada.')) };
    }
    default:
      throw new Error('Tipo de operação offline não reconhecido.');
  }
}

/** Sincroniza a fila na reconexão ou sob demanda, sem descartar alterações rejeitadas. */
export function useOfflineSync() {
  const userId = useAuth().user?.id;
  const { isOnline, justCameOnline } = useOnlineStatus();
  const queryClient = useQueryClient();
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<Date | null>(null);

  useEffect(() => {
    let active = true;
    const refreshCount = async () => {
      try {
        const count = userId ? await getPendingCount(userId) : 0;
        if (active) setPendingCount(count);
      } catch {
        // A indisponibilidade do armazenamento não confirma que a fila está vazia.
      }
    };
    setPendingCount(0);
    void refreshCount();
    window.addEventListener('offline-queue-updated', refreshCount);
    return () => {
      active = false;
      window.removeEventListener('offline-queue-updated', refreshCount);
    };
  }, [userId]);

  const syncAll = useCallback(async () => {
    if (!userId || !isOnline) return;
    await withOfflineSyncLock(userId, async () => {
      setIsSyncing(true);
      try {
        const operations = await getPendingOperations(userId);
        if (!operations.length && !await hasServerUpdates(userId)) return;
        const { sent, failed } = await replayOfflineQueue(operations, {
          send: sendPendingOperation,
          acknowledge: removeFromQueue,
          markFailure: incrementRetryCount,
        });
        const incremental = await incrementalSync(userId);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['anime-entries'] }),
          queryClient.invalidateQueries({ queryKey: ['user-stats'] }),
          queryClient.invalidateQueries({ queryKey: ['reviews'] }),
          queryClient.invalidateQueries({ queryKey: ['userReview'] }),
        ]);
        if (!failed && !incremental.errors) setLastSyncTime(new Date());
        const received = incremental.added + incremental.updated;
        const messages = [
          sent > 0 ? `${sent} operação(ões) enviada(s)` : '',
          received > 0 ? `${received} atualização(ões) recebida(s)` : '',
        ].filter(Boolean);
        if (messages.length) toast.success(messages.join(', '));
        if (failed > 0) toast.warning(`${failed} alteração(ões) permanecem na fila. Você pode tentar sincronizar novamente.`);
        if (incremental.errors > 0) toast.warning('Não foi possível receber todas as atualizações.');
      } catch {
        toast.error('Não foi possível concluir a sincronização. Tente novamente.');
      } finally {
        setIsSyncing(false);
      }
    });
  }, [userId, isOnline, queryClient]);

  useEffect(() => {
    if (!justCameOnline || !userId) return;
    const timer = setTimeout(() => void syncAll(), 2000);
    return () => clearTimeout(timer);
  }, [justCameOnline, syncAll, userId]);

  return { pendingCount, isSyncing, lastSyncTime, syncAll, isOnline };
}

/**
 * Hook auxiliar para criar operações offline-first
 * Tenta online primeiro, se falhar adiciona à fila
 */
export function useOfflineOperation() {
  const { user } = useAuth();
  const { isOnline } = useOnlineStatus();

  const executeWithOfflineFallback = useCallback(async (
    type: OperationType,
    onlineOperation: () => Promise<unknown>,
    offlineData: Record<string, unknown>
  ): Promise<{ success: boolean; offline: boolean }> => {
    if (!user) {
      return { success: false, offline: false };
    }

    // Se está online, tenta executar diretamente
    if (isOnline) {
      try {
        await onlineOperation();
        return { success: true, offline: false };
      } catch (error) {
        console.error('Operação online falhou, salvando offline:', error);
        // Se falhar, adiciona à fila offline
        const { addToQueue } = await import('@/lib/offlineQueue');
        await addToQueue(type, offlineData, user.id);
        toast.info('Operação salva para sincronização posterior');
        return { success: true, offline: true };
      }
    }

    // Se está offline, adiciona à fila
    const { addToQueue } = await import('@/lib/offlineQueue');
    await addToQueue(type, offlineData, user.id);
    toast.info('Você está offline. A operação será sincronizada quando voltar online.');
    return { success: true, offline: true };
  }, [user, isOnline]);

  return { executeWithOfflineFallback };
}
