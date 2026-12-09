// Testes da busca multilíngue da Minha Lista: título principal, inglês e japonês.
import { describe, expect, test } from 'bun:test';
import { corresponderTitulo, normalizarTitulo } from '../src/lib/listSearch';

const entrada = (title: string) => ({ title });
const meta = (titleEnglish: string | null, titleJapanese: string | null) => ({
  titleEnglish,
  titleJapanese,
});

describe('busca multilíngue da Minha Lista', () => {
  test('encontra pelo título em inglês e devolve a dica correspondente', () => {
    const r = corresponderTitulo(
      entrada('Shingeki no Kyojin'),
      meta('Attack on Titan', '進撃の巨人'),
      'attack on'
    );
    expect(r.corresponde).toBe(true);
    expect(r.tituloAlternativo).toEqual({ rotulo: 'Inglês', valor: 'Attack on Titan' });
  });

  test('encontra pelo título em japonês e devolve a dica correspondente', () => {
    const r = corresponderTitulo(
      entrada('Shingeki no Kyojin'),
      meta('Attack on Titan', '進撃の巨人'),
      '進撃'
    );
    expect(r.corresponde).toBe(true);
    expect(r.tituloAlternativo).toEqual({ rotulo: 'Japonês', valor: '進撃の巨人' });
  });

  test('match pelo título principal não exibe dica', () => {
    const r = corresponderTitulo(
      entrada('Shingeki no Kyojin'),
      meta('Attack on Titan', '進撃の巨人'),
      'shingeki'
    );
    expect(r.corresponde).toBe(true);
    expect(r.tituloAlternativo).toBeNull();
  });

  test('termo sem relação com nenhum título fica fora do resultado', () => {
    const r = corresponderTitulo(
      entrada('Shingeki no Kyojin'),
      meta('Attack on Titan', '進撃の巨人'),
      'one piece'
    );
    expect(r.corresponde).toBe(false);
    expect(r.tituloAlternativo).toBeNull();
  });

  test('ignora maiúsculas, acentos e espaços sobrando', () => {
    expect(normalizarTitulo('  ATTACK  ON  TITAN ')).toBe('attack on titan');
    const r = corresponderTitulo(entrada('Café com Leite'), meta(null, null), 'cafe com');
    expect(r.corresponde).toBe(true);
    expect(r.tituloAlternativo).toBeNull();
  });

  test('sem metadados do catálogo a busca segue pelo título principal', () => {
    const r = corresponderTitulo(entrada('Naruto'), null, 'naru');
    expect(r.corresponde).toBe(true);
    expect(r.tituloAlternativo).toBeNull();
  });

  test('inglês e japonês casando ao mesmo tempo mostra a dica em inglês', () => {
    const r = corresponderTitulo(
      entrada('Shingeki no Kyojin'),
      meta('Attack on Titan', 'Attack on Titan'),
      'titan'
    );
    expect(r.corresponde).toBe(true);
    expect(r.tituloAlternativo?.rotulo).toBe('Inglês');
  });
});
