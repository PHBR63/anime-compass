import { corresponderTitulo } from './listSearch';
import { extractBaseFranchise, detectAnimeType, type AnimeEntry } from './franchiseDetector';

/** Regras versionadas compartilhadas pela prévia e pela gravação de listas. */
export interface SmartRules {
  version: 1;
  search: string;
  statuses: string[];
  minRating: number;
  maxRating: number;
  classification: 'all' | 'rated' | 'unrated';
  onlyFavorites: boolean;
  genres: string[];
  years: number[];
  formats: string[];
  maxRemaining: number | null;
  viewMode: 'individual' | 'franchise';
  franchiseCriteria: string | null;
  franchiseSize: 'small' | 'medium' | 'large' | null;
  groupOverrides: Record<string, string>;
}
export interface SmartMeta {
  titleEnglish?: string | null;
  titleJapanese?: string | null;
  type?: string | null;
  year?: number | null;
  genres?: string[];
}
export interface VerifiedRelation { mal_id: number; related_mal_id: number; relation: string }
export interface SmartGroup {
  key: string; name: string; entries: AnimeEntry[]; completed: number;
  averageRating: number | null; totalEpisodes: number; watchedEpisodes: number;
  progress: number | null; unknownTotals: number; verified: boolean;
}
export const DEFAULT_SMART_RULES: SmartRules = {
  version: 1, search: '', statuses: [], minRating: 0, maxRating: 5, classification: 'all',
  onlyFavorites: false, genres: [], years: [], formats: [], maxRemaining: null,
  viewMode: 'individual', franchiseCriteria: null, franchiseSize: null, groupOverrides: {},
};
/** Usa apenas totais conhecidos e positivos para calcular episódios restantes. */
export function remainingEpisodes(entry: AnimeEntry): number | null {
  return entry.total_episodes && entry.total_episodes > 0
    ? Math.max(0, entry.total_episodes - (entry.episodes_watched ?? 0)) : null;
}
/** Mantém kanji/kana na chave de agrupamento, sem unir títulos japoneses diferentes. */
export function franchiseNameKey(title: string): string {
  return extractBaseFranchise(title).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
}
/** Prefere o formato verificado e só usa o nome quando o catálogo não o informa. */
export function animeFormat(entry: AnimeEntry, meta?: SmartMeta): string {
  if (meta?.type) return meta.type;
  const inferred = detectAnimeType(entry.title);
  return inferred === 'movie' ? 'Movie' : inferred === 'special' ? 'Special' : 'TV';
}
/** Aplica OU dentro de categorias e E entre categorias, sem usar nota pública. */
export function matchesSmartRules(entry: AnimeEntry, meta: SmartMeta | undefined, rules: SmartRules): boolean {
  if (entry.is_archived) return false;
  if (rules.statuses.length && !rules.statuses.includes(entry.status)) return false;
  if (rules.onlyFavorites && !entry.is_favorite) return false;
  const rated = entry.rating !== null && entry.rating !== undefined && entry.rating > 0;
  if (rules.classification === 'rated' && !rated) return false;
  if (rules.classification === 'unrated' && rated) return false;
  if (rules.minRating > 0 && (!rated || Number(entry.rating) < rules.minRating)) return false;
  if (rated && Number(entry.rating) > rules.maxRating) return false;
  if (rules.genres.length && !rules.genres.some(g => meta?.genres?.includes(g))) return false;
  if (rules.years.length && (!meta?.year || !rules.years.includes(meta.year))) return false;
  if (rules.formats.length && !rules.formats.includes(animeFormat(entry, meta))) return false;
  if (rules.maxRemaining !== null) {
    const remaining = remainingEpisodes(entry);
    if (remaining === null || remaining < 1 || remaining > rules.maxRemaining) return false;
  }
  return corresponderTitulo(entry, meta, rules.search).corresponde;
}
/** Agrupa toda a coleção antes dos filtros, com relações verificadas e ajustes privados. */
export function buildSmartGroups(entries: AnimeEntry[], relations: VerifiedRelation[], overrides: Record<string, string>): SmartGroup[] {
  const parents = new Map<number, number>();
  const root = (id: number): number => { let current = id; const seen = new Set<number>(); while (parents.has(current) && !seen.has(current)) { seen.add(current); current = parents.get(current) ?? current; } return current; };
  for (const r of relations) { const a = root(r.mal_id), b = root(r.related_mal_id); if (a !== b) parents.set(Math.max(a, b), Math.min(a, b)); }
  const verified = new Set(relations.flatMap(r => [r.mal_id, r.related_mal_id]));
  const grouped = new Map<string, AnimeEntry[]>();
  for (const e of entries.filter(e => !e.is_archived)) {
    const key = overrides[String(e.mal_id)] || (verified.has(e.mal_id) ? `relation:${root(e.mal_id)}` : `title:${franchiseNameKey(e.title) || e.mal_id}`);
    grouped.set(key, [...(grouped.get(key) ?? []), e]);
  }
  return [...grouped].map(([key, members]) => {
    const rated = members.filter(e => e.rating !== null && Number(e.rating) > 0);
    const total = members.reduce((n, e) => n + Math.max(0, e.total_episodes ?? 0), 0);
    const unknown = members.filter(e => !e.total_episodes || e.total_episodes <= 0).length;
    const watched = members.reduce((n, e) => n + Math.max(0, e.episodes_watched ?? 0), 0);
    return { key, name: extractBaseFranchise(members[0]?.title ?? ''), entries: members,
      completed: members.filter(e => e.status === 'completed').length,
      averageRating: rated.length ? rated.reduce((n, e) => n + Number(e.rating), 0) / rated.length : null,
      totalEpisodes: total, watchedEpisodes: watched, unknownTotals: unknown,
      progress: unknown || !total ? null : Math.min(100, Math.max(0, Math.round(watched / total * 100))),
      verified: members.every(e => verified.has(e.mal_id)) && !key.startsWith('title:'),
    };
  }).sort((a, b) => b.entries.length - a.entries.length || a.name.localeCompare(b.name));
}
/** Avalia critérios sobre o grupo integral, nunca só sobre títulos filtrados. */
export function matchesSmartGroup(group: SmartGroup, rules: SmartRules): boolean {
  const c = rules.franchiseCriteria;
  if (c === 'completed' && group.completed !== group.entries.length) return false;
  if (c === 'in_progress' && !group.entries.some(e => e.status === 'watching')) return false;
  if (c === 'multi_season' && group.entries.length < 2) return false;
  if (c === 'high_rated' && (group.averageRating === null || group.averageRating < 4)) return false;
  if (c === 'nearly_complete' && (group.entries.length < 2 || group.progress === null || group.progress < 75 || group.progress >= 100)) return false;
  if (c === 'abandoned' && (!group.entries.some(e => ['paused', 'dropped'].includes(e.status)) || group.entries.some(e => e.status === 'watching'))) return false;
  if (rules.franchiseSize) {
    if (group.unknownTotals) return false;
    if (rules.franchiseSize === 'small' && group.totalEpisodes >= 25) return false;
    if (rules.franchiseSize === 'medium' && (group.totalEpisodes < 25 || group.totalEpisodes >= 50)) return false;
    if (rules.franchiseSize === 'large' && group.totalEpisodes < 50) return false;
  }
  return true;
}
/** Produz os candidatos com a mesma ordem determinística usada na leitura dinâmica. */
export function smartCandidates(entries: AnimeEntry[], meta: Map<number, SmartMeta>, rules: SmartRules, relations: VerifiedRelation[] = []): AnimeEntry[] {
  const allowed = new Set(buildSmartGroups(entries, relations, rules.groupOverrides).filter(g => matchesSmartGroup(g, rules)).flatMap(g => g.entries.map(e => e.id)));
  return entries.filter(e => matchesSmartRules(e, meta.get(e.mal_id), rules) && (rules.viewMode !== 'franchise' || allowed.has(e.id)))
    .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}
/** Desmarca somente IDs que deixaram de ser elegíveis, mantendo seleção vazia explícita. */
export function reconcileSmartSelection(selected: Set<string>, eligible: AnimeEntry[]): { kept: Set<string>; removed: string[] } {
  const visible = new Set(eligible.map(e => e.id));
  return { kept: new Set([...selected].filter(id => visible.has(id))), removed: [...selected].filter(id => !visible.has(id)) };
}
/** Calcula diferença de integrantes para confirmação de edição ou conversão. */
export function membershipDiff(before: string[], after: string[]) {
  const old = new Set(before), next = new Set(after);
  return { added: after.filter(id => !old.has(id)), removed: before.filter(id => !next.has(id)), kept: after.filter(id => old.has(id)) };
}
export interface SmartTemplate { id: string; name: string; description: string; rules: Partial<SmartRules> }
export const SMART_TEMPLATES: SmartTemplate[] = [
  { id: 'completed', name: 'Coleção concluída', description: 'Franquias da sua coleção com todos os itens concluídos', rules: { viewMode: 'franchise', franchiseCriteria: 'completed' } },
  { id: 'continue', name: 'Continuar assistindo', description: 'Franquias com ao menos um anime em andamento', rules: { viewMode: 'franchise', franchiseCriteria: 'in_progress' } },
  { id: 'nearly', name: 'Quase completas', description: 'Franquias com 75% a 99% de progresso conhecido', rules: { viewMode: 'franchise', franchiseCriteria: 'nearly_complete' } },
  { id: 'multi', name: 'Maratonar', description: 'Franquias com mais de um título na coleção', rules: { viewMode: 'franchise', franchiseCriteria: 'multi_season' } },
  { id: 'unrated', name: 'Sem classificação', description: 'Animes que ainda não receberam sua nota', rules: { classification: 'unrated' } },
  { id: 'finish', name: 'Faltam até 3 episódios', description: 'Assistindo ou pausado, com 1 a 3 episódios restantes', rules: { statuses: ['watching', 'paused'], maxRemaining: 3 } },
  { id: 'movies', name: 'Filmes para assistir', description: 'Filmes planejados, assistindo ou pausados', rules: { formats: ['Movie'], statuses: ['not_started', 'watching', 'paused'] } },
  { id: 'paused', name: 'Pausados para retomar', description: 'Animes com status pausado', rules: { statuses: ['paused'] } },
  { id: 'abandoned', name: 'Abandonados', description: 'Animes pausados ou abandonados', rules: { statuses: ['paused', 'dropped'] } },
  { id: 'best', name: 'Melhores notas', description: 'Franquias com média pessoal de pelo menos 4 estrelas', rules: { viewMode: 'franchise', franchiseCriteria: 'high_rated' } },
  { id: 'favorites', name: 'Favoritos 5 estrelas', description: 'Favoritos com sua nota máxima', rules: { onlyFavorites: true, minRating: 5 } },
  { id: 'collection-movies', name: 'Coleção de filmes', description: 'Filmes que você já concluiu', rules: { formats: ['Movie'], statuses: ['completed'] } },
  { id: 'long', name: 'Séries longas', description: 'Franquias com 50 ou mais episódios conhecidos', rules: { viewMode: 'franchise', franchiseSize: 'large' } },
];
/** Resume critérios ativos sem expor detalhes privados aos visitantes. */
export function describeSmartRules(r: SmartRules): string[] {
  return [r.search ? `Nome: ${r.search}` : '', r.statuses.length ? `Status: ${r.statuses.map(s => ({ watching: 'Assistindo', completed: 'Completo', paused: 'Pausado', dropped: 'Abandonado', not_started: 'Planejado' })[s] ?? s).join(', ')}` : '',
    r.classification === 'rated' ? 'Com classificação' : r.classification === 'unrated' ? 'Sem classificação' : '',
    r.minRating || r.maxRating < 5 ? `Nota pessoal: ${r.minRating}–${r.maxRating}` : '', r.onlyFavorites ? 'Favoritos' : '',
    r.genres.length ? `Gêneros: ${r.genres.join(', ')}` : '', r.years.length ? `Anos: ${r.years.join(', ')}` : '', r.formats.length ? `Formatos: ${r.formats.join(', ')}` : '',
    r.maxRemaining !== null ? `Faltam 1–${r.maxRemaining} episódios` : '', r.viewMode === 'franchise' ? 'Por franquia' : '',
    r.franchiseCriteria ? `Franquia: ${({ completed: 'coleção concluída', in_progress: 'em andamento', multi_season: 'vários títulos', nearly_complete: 'quase completa', high_rated: 'média 4+', abandoned: 'pausada ou abandonada' })[r.franchiseCriteria] ?? r.franchiseCriteria}` : '',
    r.franchiseSize ? `Tamanho: ${({ small: 'menos de 25', medium: '25 a 49', large: '50+' })[r.franchiseSize]} episódios` : '',
  ].filter(Boolean);
}
