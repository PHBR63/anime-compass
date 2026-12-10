/** Relações que permitem agrupar uma franquia sem misturar adaptações em outras mídias. */
export const FRANCHISE_RELATIONS = new Set(['Sequel', 'Prequel', 'Side Story', 'Parent Story', 'Full Story', 'Alternative Version', 'Spin-off']);
export interface RelationRecord { mal_id: number; related_mal_id: number; relation: string; source: string; checked_at: string }
/** Valida a resposta da fonte; formato inválido nunca é tratado como ausência de títulos. */
export function parseAnimeRelations(input: unknown, malId: number, checkedAt: string): RelationRecord[] {
  if (!input || typeof input !== 'object' || !('data' in input) || !Array.isArray(input.data)) throw new Error('INVALID_SOURCE_RESPONSE');
  const records = new Map<string, RelationRecord>();
  for (const group of input.data) {
    if (!group || typeof group !== 'object' || typeof group.relation !== 'string' || !Array.isArray(group.entry)) throw new Error('INVALID_SOURCE_RESPONSE');
    if (!FRANCHISE_RELATIONS.has(group.relation)) continue;
    for (const e of group.entry) {
      if (e?.type !== 'anime') continue;
      if (!Number.isInteger(e.mal_id) || e.mal_id <= 0 || e.mal_id === malId) continue;
      const record = { mal_id: malId, related_mal_id: e.mal_id, relation: group.relation, source: 'tenrai', checked_at: checkedAt };
      records.set(`${e.mal_id}:${group.relation}`, record);
    }
  }
  return [...records.values()];
}
