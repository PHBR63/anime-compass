import { useLayoutEffect, useRef, useState, useEffect } from 'react';
import { useWindowVirtualizer } from '@tanstack/react-virtual';

/** Colunas da grade conforme a largura da tela (mesmos pontos do Tailwind: sm/lg/xl). */
function colunasPorLargura(largura: number) {
  if (largura >= 1280) return 5;
  if (largura >= 1024) return 4;
  if (largura >= 640) return 3;
  return 2;
}

/** Acompanha o número de colunas ao redimensionar a janela. */
export function useColunasGrade(ativo: boolean) {
  const [colunas, setColunas] = useState(() => (typeof window === 'undefined' ? 2 : colunasPorLargura(window.innerWidth)));
  useEffect(() => {
    if (!ativo) return;
    const atualizar = () => setColunas(colunasPorLargura(window.innerWidth));
    window.addEventListener('resize', atualizar);
    return () => window.removeEventListener('resize', atualizar);
  }, [ativo]);
  return ativo ? colunas : 1;
}

/**
 * Virtualização pela rolagem da própria página: só as linhas próximas da tela
 * são montadas. `estimativa` é a altura aproximada de cada linha (com espaço).
 */
export function useListaVirtual(linhas: number, estimativa: number) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [margem, setMargem] = useState(0);

  // Distância do topo da página até o início da lista (muda com filtros/cabeçalho)
  useLayoutEffect(() => {
    const medir = () => {
      const el = containerRef.current;
      if (el) setMargem(el.getBoundingClientRect().top + window.scrollY);
    };
    medir();
    const obs = new ResizeObserver(medir);
    if (containerRef.current?.parentElement) obs.observe(containerRef.current.parentElement);
    return () => obs.disconnect();
  }, []);

  const virtualizer = useWindowVirtualizer({
    count: linhas,
    estimateSize: () => estimativa,
    overscan: 4,
    scrollMargin: margem,
  });

  return { containerRef, virtualizer, margem };
}
