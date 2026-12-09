import { SelectableAnimeListItem } from './SelectableAnimeListItem';
import { useListaVirtual } from './useListaVirtual';
import { LISTA_VIRTUALIZADA } from '@/lib/myListConfig';
import type { TituloAlternativo } from '@/lib/listSearch';
import type { Database } from '@/integrations/supabase/types';

type AnimeEntry = Database['public']['Tables']['anime_entries']['Row'];

interface SelectableAnimeListProps {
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

/**
 * Lista de animes com seleção múltipla. Com LISTA_VIRTUALIZADA, só monta os
 * itens visíveis; desligada, volta a renderizar tudo (rollback).
 */
export function SelectableAnimeList({ entries, isSelectionMode, selectedIds, onToggle, onOpen, alternativos }: SelectableAnimeListProps) {
  const { containerRef, virtualizer, margem } = useListaVirtual(LISTA_VIRTUALIZADA ? entries.length : 0, 130);

  // Monta um item da lista
  const item = (entry: AnimeEntry) => (
    <SelectableAnimeListItem
      key={entry.id}
      entry={entry}
      isSelectionMode={isSelectionMode}
      isSelected={selectedIds.has(entry.id)}
      onSelectToggle={onToggle}
      onOpen={onOpen}
      alternativo={alternativos?.get(entry.id)}
    />
  );

  if (!LISTA_VIRTUALIZADA) return <div className="space-y-3">{entries.map(item)}</div>;

  return (
    <div ref={containerRef} className="relative" style={{ height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map((linha) => (
        <div
          key={linha.key}
          data-index={linha.index}
          ref={virtualizer.measureElement}
          className="absolute left-0 right-0 pb-3"
          style={{ transform: `translateY(${linha.start - margem}px)` }}
        >
          {item(entries[linha.index])}
        </div>
      ))}
    </div>
  );
}
