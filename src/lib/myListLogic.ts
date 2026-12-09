// Regras puras da Minha Lista: ordenação, contagens, resumo, seleção e preferências.
// Sem imports de React/Supabase para poder ser testado isoladamente.

export type OpcaoOrdenacao =
  | 'title' | 'rating' | 'progress' | 'updated' | 'added'
  | 'remaining' | 'completed' | 'airing' | 'last_progress';
export type DirecaoOrdenacao = 'asc' | 'desc';

export interface EntradaLista {
  id: string;
  title: string;
  status: string;
  rating: number | null;
  episodes_watched: number | null;
  total_episodes: number | null;
  updated_at: string;
  created_at: string;
  completed_at: string | null;
  is_archived?: boolean | null;
}

/** Dados extras usados por algumas ordenações (catálogo e histórico de progresso). */
export interface ContextoOrdenacao {
  emExibicao?: (e: EntradaLista) => boolean;
  ultimoProgresso?: Map<string, string>;
}

/** Rótulos legíveis de cada ordenação, por direção (substitui o antigo "A-Z/Z-A"). */
export const ROTULOS_ORDENACAO: Record<OpcaoOrdenacao, Record<DirecaoOrdenacao, string>> = {
  title: { asc: 'Título (A–Z)', desc: 'Título (Z–A)' },
  rating: { desc: 'Maior nota', asc: 'Menor nota' },
  progress: { desc: 'Maior progresso', asc: 'Menor progresso' },
  updated: { desc: 'Editado recentemente', asc: 'Editado há mais tempo' },
  added: { desc: 'Adicionado recentemente', asc: 'Adicionado há mais tempo' },
  remaining: { asc: 'Faltam menos episódios', desc: 'Faltam mais episódios' },
  completed: { desc: 'Concluído recentemente', asc: 'Concluído há mais tempo' },
  airing: { desc: 'Em exibição primeiro', asc: 'Em exibição por último' },
  last_progress: { desc: 'Último episódio recente', asc: 'Último episódio antigo' },
};

export const ORDEM_OPCOES: OpcaoOrdenacao[] = [
  'updated', 'last_progress', 'added', 'title', 'rating', 'progress', 'remaining', 'completed', 'airing',
];

/** Converte data em número; ausente vira null para ir sempre ao fim. */
const tempo = (v: string | null | undefined) => (v ? new Date(v).getTime() : null);

/** Episódios restantes; null quando o total é desconhecido. */
export function episodiosRestantes(e: EntradaLista): number | null {
  if (!e.total_episodes) return null;
  return Math.max(0, e.total_episodes - (e.episodes_watched || 0));
}

/**
 * Compara duas entradas segundo a ordenação escolhida.
 * Valores ausentes (sem data/total) ficam sempre no final, em qualquer direção.
 */
export function compararEntradas(
  a: EntradaLista, b: EntradaLista, sortBy: OpcaoOrdenacao, direcao: DirecaoOrdenacao, ctx: ContextoOrdenacao = {}
): number {
  const sinal = direcao === 'asc' ? 1 : -1;
  const comNulos = (x: number | null, y: number | null) => {
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return (x - y) * sinal;
  };
  switch (sortBy) {
    case 'title': return a.title.localeCompare(b.title) * sinal;
    case 'rating': return ((a.rating || 0) - (b.rating || 0)) * sinal;
    case 'progress': {
      const pa = a.total_episodes ? (a.episodes_watched || 0) / a.total_episodes : 0;
      const pb = b.total_episodes ? (b.episodes_watched || 0) / b.total_episodes : 0;
      return (pa - pb) * sinal;
    }
    case 'updated': return comNulos(tempo(a.updated_at), tempo(b.updated_at));
    case 'added': return comNulos(tempo(a.created_at), tempo(b.created_at));
    case 'remaining': return comNulos(episodiosRestantes(a), episodiosRestantes(b));
    case 'completed': return comNulos(tempo(a.completed_at), tempo(b.completed_at));
    case 'last_progress':
      return comNulos(tempo(ctx.ultimoProgresso?.get(a.id)), tempo(ctx.ultimoProgresso?.get(b.id)));
    case 'airing': {
      const xa = ctx.emExibicao?.(a) ? 1 : 0;
      const xb = ctx.emExibicao?.(b) ? 1 : 0;
      return (xa - xb) * sinal || a.title.localeCompare(b.title);
    }
  }
}

export interface ContagemStatus {
  all: number; watching: number; completed: number; paused: number; dropped: number; not_started: number;
}

/** Conta entradas não arquivadas por status em uma única passagem. */
export function contarPorStatus(entradas: EntradaLista[]): ContagemStatus {
  const c: ContagemStatus = { all: 0, watching: 0, completed: 0, paused: 0, dropped: 0, not_started: 0 };
  for (const e of entradas) {
    if (e.is_archived) continue;
    c.all++;
    if (e.status in c) c[e.status as keyof ContagemStatus]++;
  }
  return c;
}

/** Opções do filtro rápido de classificação: todas, com estrelas ou sem estrelas. */
export type OpcaoClassificacao = 'todas' | 'com' | 'sem';

/** Diz se a entrada passa no filtro rápido (sem estrelas = sem classificação). */
export function corresponderClassificacao(
  e: Pick<EntradaLista, 'rating'>, opcao: OpcaoClassificacao
): boolean {
  if (opcao === 'todas') return true;
  const temEstrelas = !!e.rating && e.rating > 0;
  return opcao === 'com' ? temEstrelas : !temEstrelas;
}

export interface ContagemClassificacao { todas: number; com: number; sem: number }

/** Conta entradas não arquivadas com e sem classificação em uma única passagem. */
export function contarPorClassificacao(entradas: EntradaLista[]): ContagemClassificacao {
  const c: ContagemClassificacao = { todas: 0, com: 0, sem: 0 };
  for (const e of entradas) {
    if (e.is_archived) continue;
    c.todas++;
    if (corresponderClassificacao(e, 'com')) c.com++; else c.sem++;
  }
  return c;
}

export interface ResumoLista { quantidade: number; episodios: number; media: number | null }

/** Resumo do resultado filtrado: quantidade, episódios assistidos e média das notas dadas. */
export function resumirLista(entradas: EntradaLista[]): ResumoLista {
  let episodios = 0, soma = 0, notas = 0;
  for (const e of entradas) {
    episodios += e.episodes_watched || 0;
    if (e.rating) { soma += e.rating; notas++; }
  }
  return { quantidade: entradas.length, episodios, media: notas ? soma / notas : null };
}

/** Separa os selecionados que continuam visíveis dos que saíram do filtro. */
export function separarSelecao(selecionados: Set<string>, visiveis: Set<string>) {
  const mantidos = new Set<string>();
  const ocultos: string[] = [];
  selecionados.forEach((id) => (visiveis.has(id) ? mantidos.add(id) : ocultos.push(id)));
  return { mantidos, ocultos };
}

/** Próximo progresso ao tocar em "+1"; indica se chegou ao total. */
export function proximoEpisodio(e: Pick<EntradaLista, 'episodes_watched' | 'total_episodes'>) {
  const atual = e.episodes_watched || 0;
  if (e.total_episodes && atual >= e.total_episodes) return { episodios: atual, chegouAoFim: true, mudou: false };
  const episodios = atual + 1;
  return { episodios, chegouAoFim: !!e.total_episodes && episodios >= e.total_episodes, mudou: true };
}

export interface PreferenciasLista<F> {
  viewMode: 'grid' | 'list';
  status: string;
  sortBy: OpcaoOrdenacao;
  direction: DirecaoOrdenacao;
  filters: F;
}

/** Lê preferências salvas, ignorando valores inválidos (a busca nunca é salva). */
export function lerPreferencias<F>(bruto: string | null, padrao: PreferenciasLista<F>): PreferenciasLista<F> {
  if (!bruto) return padrao;
  try {
    const p = JSON.parse(bruto) as Partial<PreferenciasLista<F>>;
    return {
      viewMode: p.viewMode === 'list' || p.viewMode === 'grid' ? p.viewMode : padrao.viewMode,
      status: typeof p.status === 'string' ? p.status : padrao.status,
      sortBy: p.sortBy && p.sortBy in ROTULOS_ORDENACAO ? p.sortBy : padrao.sortBy,
      direction: p.direction === 'asc' || p.direction === 'desc' ? p.direction : padrao.direction,
      filters: p.filters && typeof p.filters === 'object' ? { ...padrao.filters, ...p.filters } : padrao.filters,
    };
  } catch {
    return padrao;
  }
}
