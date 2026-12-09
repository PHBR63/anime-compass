// Testes das regras da Minha Lista (ordenações, contagens, seleção, +1 e preferências).
import { describe, expect, test } from 'bun:test';
import {
  compararEntradas, contarPorStatus, contarPorClassificacao, corresponderClassificacao, resumirLista, separarSelecao, proximoEpisodio, lerPreferencias,
  type EntradaLista,
} from '../src/lib/myListLogic';

const e = (id: string, extra: Partial<EntradaLista> = {}): EntradaLista => ({
  id, title: id, status: 'watching', rating: null, episodes_watched: 0, total_episodes: 12,
  updated_at: '2026-01-01', created_at: '2026-01-01', completed_at: null, ...extra,
});

describe('Minha Lista', () => {
  test('episódios restantes: menos primeiro e total desconhecido no fim', () => {
    const lista = [e('a', { episodes_watched: 2 }), e('b', { total_episodes: null }), e('c', { episodes_watched: 11 })];
    lista.sort((x, y) => compararEntradas(x, y, 'remaining', 'asc'));
    expect(lista.map((x) => x.id)).toEqual(['c', 'a', 'b']);
  });
  test('data de conclusão: mais recente primeiro, sem data no fim', () => {
    const lista = [e('a', { completed_at: '2025-01-01' }), e('b'), e('c', { completed_at: '2026-05-01' })];
    lista.sort((x, y) => compararEntradas(x, y, 'completed', 'desc'));
    expect(lista.map((x) => x.id)).toEqual(['c', 'a', 'b']);
  });
  test('em exibição primeiro', () => {
    const lista = [e('a'), e('b')];
    lista.sort((x, y) => compararEntradas(x, y, 'airing', 'desc', { emExibicao: (z) => z.id === 'b' }));
    expect(lista[0].id).toBe('b');
  });
  test('último progresso usa o histórico, não a edição', () => {
    const hist = new Map([['a', '2026-03-01'], ['b', '2026-06-01']]);
    const lista = [e('a', { updated_at: '2026-12-01' }), e('b')];
    lista.sort((x, y) => compararEntradas(x, y, 'last_progress', 'desc', { ultimoProgresso: hist }));
    expect(lista[0].id).toBe('b');
  });
  test('contagem por status ignora arquivados', () => {
    const c = contarPorStatus([e('a'), e('b', { status: 'completed' }), e('c', { is_archived: true })]);
    expect(c).toMatchObject({ all: 2, watching: 1, completed: 1 });
  });
  test('resumo soma episódios e faz média só das notas dadas', () => {
    const r = resumirLista([e('a', { episodes_watched: 10, rating: 8 }), e('b', { episodes_watched: 5 }), e('c', { rating: 9 })]);
    expect(r).toEqual({ quantidade: 3, episodios: 15, media: 8.5 });
  });
  test('selecionados que saíram do filtro são separados', () => {
    const { mantidos, ocultos } = separarSelecao(new Set(['a', 'b']), new Set(['a']));
    expect([...mantidos]).toEqual(['a']);
    expect(ocultos).toEqual(['b']);
  });
  test('+1 episódio avisa ao chegar no total e não passa dele', () => {
    expect(proximoEpisodio({ episodes_watched: 11, total_episodes: 12 })).toEqual({ episodios: 12, chegouAoFim: true, mudou: true });
    expect(proximoEpisodio({ episodes_watched: 12, total_episodes: 12 }).mudou).toBe(false);
    expect(proximoEpisodio({ episodes_watched: 3, total_episodes: null })).toEqual({ episodios: 4, chegouAoFim: false, mudou: true });
  });
  test('filtro rápido de classificação separa com e sem estrelas', () => {
    const com = e('a', { rating: 8 });
    const semNula = e('b', { rating: null });
    const semZero = e('c', { rating: 0 });
    expect(corresponderClassificacao(com, 'com')).toBe(true);
    expect(corresponderClassificacao(com, 'sem')).toBe(false);
    expect(corresponderClassificacao(semNula, 'sem')).toBe(true);
    expect(corresponderClassificacao(semZero, 'sem')).toBe(true);
    expect(corresponderClassificacao(semNula, 'todas')).toBe(true);
  });
  test('contagem de classificação ignora arquivados', () => {
    const c = contarPorClassificacao([
      e('a', { rating: 9 }), e('b'), e('c', { rating: 0 }), e('d', { is_archived: true, rating: 5 }),
    ]);
    expect(c).toEqual({ todas: 3, com: 1, sem: 2 });
  });
  test('preferências inválidas voltam ao padrão', () => {
    const padrao = { viewMode: 'grid' as const, status: 'all', sortBy: 'updated' as const, direction: 'desc' as const, filters: { x: 1 } };
    expect(lerPreferencias('{lixo', padrao)).toEqual(padrao);
    expect(lerPreferencias('{"viewMode":"list","sortBy":"nada"}', padrao)).toMatchObject({ viewMode: 'list', sortBy: 'updated' });
  });
});
