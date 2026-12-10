import { expect, test } from 'bun:test';
import { parseAnimeRelations } from '../supabase/functions/anime-relations/relations';
test('relações verificadas aceitam só anime e tipos de franquia', () => {
  expect(parseAnimeRelations({ data: [{ relation: 'Sequel', entry: [{ mal_id: 2, type: 'anime' }, { mal_id: 3, type: 'manga' }] }, { relation: 'Adaptation', entry: [{ mal_id: 4, type: 'anime' }] }] }, 1, '2026-12-10')).toEqual([{ mal_id: 1, related_mal_id: 2, relation: 'Sequel', source: 'tenrai', checked_at: '2026-12-10' }]);
});
test('fonte indisponível não é interpretada como nenhuma relação', () => { expect(() => parseAnimeRelations({ error: 'timeout' }, 1, '')).toThrow('INVALID_SOURCE_RESPONSE'); expect(parseAnimeRelations({ data: [] }, 1, '')).toEqual([]); });
test('relações duplicadas e autorrelações são excluídas', () => { expect(parseAnimeRelations({ data: [{ relation: 'Prequel', entry: [{ mal_id: 1, type: 'anime' }, { mal_id: 2, type: 'anime' }, { mal_id: 2, type: 'anime' }] }] }, 1, '')).toHaveLength(1); });
