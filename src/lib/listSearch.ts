/**
 * Busca da Minha Lista — casa o termo digitado com os três títulos conhecidos
 * de um anime: o título da própria entrada, o título oficial em inglês e o
 * título original em japonês. Também devolve qual deles motivou o match, para
 * que a interface possa explicar ao usuário por que aquele anime apareceu.
 */

/** Rótulos possíveis do título alternativo usado no match. */
export type RotuloTitulo = 'Inglês' | 'Japonês';

/** Título alternativo que fez o anime entrar no resultado da busca. */
export interface TituloAlternativo {
  rotulo: RotuloTitulo;
  valor: string;
}

/** Resultado da comparação entre o termo digitado e os títulos de um anime. */
export interface ResultadoBusca {
  corresponde: boolean;
  tituloAlternativo: TituloAlternativo | null;
}

/** Entrada da lista no que importa para a busca. */
export interface EntradaBuscavel {
  title: string;
}

/** Metadados de catálogo no que importa para a busca. */
export interface MetaBuscavel {
  titleEnglish?: string | null;
  titleJapanese?: string | null;
}

/**
 * Normaliza um título para comparação: remove acentos do alfabeto latino,
 * junta espaços sobrando e coloca em minúsculas. Kanji, hiragana e katakana
 * não têm marcas combinadas, então continuam comparáveis como estão.
 */
export function normalizarTitulo(texto: string | null | undefined): string {
  if (!texto) return '';
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Verifica se o termo digitado aparece em algum dos três títulos.
 * Ordem de prioridade: título principal (sem dica), depois inglês, depois
 * japonês — o primeiro que casa define a dica exibida na interface.
 */
export function corresponderTitulo(
  entrada: EntradaBuscavel,
  meta: MetaBuscavel | null | undefined,
  termo: string
): ResultadoBusca {
  const consulta = normalizarTitulo(termo);
  if (!consulta) return { corresponde: true, tituloAlternativo: null };

  // 1. Título principal da entrada: é o que já está aparecendo na tela.
  if (normalizarTitulo(entrada.title).includes(consulta)) {
    return { corresponde: true, tituloAlternativo: null };
  }

  // 2. Título oficial em inglês.
  const ingles = normalizarTitulo(meta?.titleEnglish);
  if (ingles && ingles.includes(consulta)) {
    return {
      corresponde: true,
      tituloAlternativo: { rotulo: 'Inglês', valor: (meta?.titleEnglish ?? '').trim() },
    };
  }

  // 3. Título original em japonês.
  const japones = normalizarTitulo(meta?.titleJapanese);
  if (japones && japones.includes(consulta)) {
    return {
      corresponde: true,
      tituloAlternativo: { rotulo: 'Japonês', valor: (meta?.titleJapanese ?? '').trim() },
    };
  }

  return { corresponde: false, tituloAlternativo: null };
}
