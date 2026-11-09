import type { PendingOperation } from './offlineQueue';

type ReplayHandlers = {
  send: (operation: PendingOperation) => PromiseLike<{ error: unknown }>;
  acknowledge: (id: string) => Promise<void>;
  markFailure: (id: string) => Promise<void>;
};

const runningAccounts = new Set<string>();

function getRecordKey(operation: PendingOperation) {
  const id = operation.data.id;
  return typeof id === 'string' && id ? `${operation.type.includes('review') ? 'review' : 'anime'}:${id}` : null;
}

/** Serializa o replay por conta dentro da aba, inclusive entre duas instâncias do hook. */
export async function withOfflineSyncLock(userId: string, sync: () => Promise<void>) {
  if (runningAccounts.has(userId)) return;
  runningAccounts.add(userId);
  try {
    await sync();
  } finally {
    runningAccounts.delete(userId);
  }
}

/** Remove da fila apenas operações confirmadas; falhas continuam disponíveis para nova tentativa. */
export async function replayOfflineQueue(operations: PendingOperation[], handlers: ReplayHandlers) {
  let sent = 0;
  let failed = 0;
  const blockedRecords = new Set<string>();
  for (const operation of [...operations].sort((a, b) => a.timestamp - b.timestamp)) {
    const key = getRecordKey(operation);
    // Uma alteração antiga rejeitada não pode sobrescrever outra mais nova no próximo replay.
    if (key && blockedRecords.has(key)) {
      failed++;
      continue;
    }
    let confirmed = false;
    try {
      // PostgREST normalmente resolve a promessa mesmo quando responde com um erro.
      confirmed = !(await handlers.send(operation)).error;
    } catch {
      confirmed = false;
    }
    if (confirmed) {
      await handlers.acknowledge(operation.id);
      sent++;
    } else {
      if (key) blockedRecords.add(key);
      await handlers.markFailure(operation.id);
      failed++;
    }
  }
  return { sent, failed };
}
