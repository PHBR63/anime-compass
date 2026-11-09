import test from 'node:test';
import assert from 'node:assert/strict';
import type { PendingOperation } from '../src/lib/offlineQueue.ts';
import { replayOfflineQueue, withOfflineSyncLock } from '../src/lib/offlineReplay.ts';

const operation = (id: string, record: string, timestamp: number): PendingOperation => ({
  id, type: 'update-anime', data: { id: record }, timestamp, retryCount: 0, userId: 'account',
});

test('mantém operações rejeitadas e não reordena alterações do mesmo registro', async () => {
  const sent: string[] = [];
  const removed: string[] = [];
  const failed: string[] = [];
  const result = await replayOfflineQueue(
    [operation('new', 'entry-1', 2), operation('other', 'entry-2', 3), operation('old', 'entry-1', 1)],
    {
      send: async ({ id }) => {
        sent.push(id);
        return { error: id === 'old' ? { code: '42501' } : null };
      },
      acknowledge: async (id) => { removed.push(id); },
      markFailure: async (id) => { failed.push(id); },
    },
  );
  assert.deepEqual(sent, ['old', 'other']);
  assert.deepEqual(removed, ['other']);
  assert.deepEqual(failed, ['old']);
  assert.deepEqual(result, { sent: 1, failed: 2 });
});

test('rejeição de transporte permanece na fila e pode ser reenviada', async () => {
  const queued = [operation('a', 'entry', 1)];
  let marked = 0;
  const acknowledge = async () => { queued.pop(); };
  const markFailure = async () => { marked++; };
  await replayOfflineQueue(queued, { send: async () => { throw new TypeError('offline'); }, acknowledge, markFailure });
  assert.equal(queued.length, 1);
  assert.equal(marked, 1);
  await replayOfflineQueue(queued, { send: async () => ({ error: null }), acknowledge, markFailure });
  assert.equal(queued.length, 0);
});

test('evita replay duplicado na aba e libera a trava mesmo após erro', async () => {
  let duplicate = false;
  await assert.rejects(withOfflineSyncLock('account', async () => {
    await withOfflineSyncLock('account', async () => { duplicate = true; });
    throw new Error('storage unavailable');
  }), /storage unavailable/);
  assert.equal(duplicate, false);
  await withOfflineSyncLock('account', async () => { duplicate = true; });
  assert.equal(duplicate, true);
});
