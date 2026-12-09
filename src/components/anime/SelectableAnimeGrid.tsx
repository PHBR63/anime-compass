import { useCallback } from 'react';
import { SelectableAnimeCard } from './SelectableAnimeCard';
import { useColunasGrade, useListaVirtual } from './useListaVirtual';
import { LISTA_VIRTUALIZADA } from '@/lib/myListConfig';
import type { TituloAlternativo } from '@/lib/listSearch';
import type { Database } from '@/integrations/supabase/types';

type AnimeEntry = Database['public']['Tables']['anime_entries']['Row'];

interface SelectableAnimeGridProps {
  entries: AnimeEntry[];
  isSelectionMode: boolean;
  selectedIds: Set<string>;
  // Alterna a seleção de um anime
  onToggle: (id: string) => void;
  // Abre a janela de detalhes compartilhada
  onOpen: (entry: AnimeEntry) => void;
  // Título alternativo (inglês/japonês) que fez cada anime entrar na busca
  alternativos?: Map<string, TituloAlternativo>;
}

const CLASSE_GRADE = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4';

/**
 * Grade de animes com seleção múltipla. Com LISTA_VIRTUALIZADA, só monta as
 * linhas visíveis; desligada, volta a renderizar tudo (rollback).
 */
export function SelectableAnimeGrid({ entries, isSelectionMode, selectedIds, onToggle, onOpen, alternativos }: SelectableAnimeGridProps) {
  const colunas = useColunasGrade(LISTA_VIRTUALIZADA);
  const totalLinhas = Math.ceil(entries.length / colunas);
  const { containerRef, virtualizer, margem } = useListaVirtual(LISTA_VIRTUALIZADA ? totalLinhas : 0, 380);

  // Renderiza um card mantendo as props estáveis para o memo funcionar
  const card = useCallback((entry: AnimeEntry) => (
    <SelectableAnimeCard
      key={entry.id}
      entry={entry}
      isSelectionMode={isSelectionMode}
      isSelected={selectedIds.has(entry.id)}
      onSelectToggle={onToggle}
      onOpen={onOpen}
      alternativo={alternativos?.get(entry.id)}
    />
  ), [isSelectionMode, selectedIds, onToggle, onOpen, alternativos]);

  if (!LISTA_VIRTUALIZADA) return <div className={CLASSE_GRADE}>{entries.map(card)}</div>;

  return (
    <div ref={containerRef} className="relative" style={{ height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((linha) => (
        <div
          key={linha.key}
          data-index={linha.index}
          ref={virtualizer.measureElement}
          className={`${CLASSE_GRADE} absolute left-0 right-0 pb-3 sm:pb-4`}
          style={{ transform: `translateY(${linha.start - margem}px)` }}
        >
          {entries.slice(linha.index * colunas, linha.index * colunas + colunas).map(card)}
        </div>
      ))}
    </div>
  );
}
