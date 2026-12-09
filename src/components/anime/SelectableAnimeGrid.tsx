import { SelectableAnimeCard } from './SelectableAnimeCard';
import type { TituloAlternativo } from '@/lib/listSearch';
import type { Database } from '@/integrations/supabase/types';

type AnimeEntry = Database['public']['Tables']['anime_entries']['Row'];

interface SelectableAnimeGridProps {
  entries: AnimeEntry[];
  isSelectionMode: boolean;
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  // Título alternativo (inglês/japonês) que fez cada anime entrar na busca
  alternativos?: Map<string, TituloAlternativo>;
}

/**
 * Grid de animes com suporte a seleção múltipla para edição em massa
 */
export function SelectableAnimeGrid({
  entries,
  isSelectionMode,
  selectedIds,
  onSelectionChange,
  alternativos,
}: SelectableAnimeGridProps) {
  // Handler para alternar seleção de um item
  const handleToggleSelect = (id: string) => {
    if (selectedIds.includes(id)) {
      onSelectionChange(selectedIds.filter((selectedId) => selectedId !== id));
    } else {
      onSelectionChange([...selectedIds, id]);
    }
  };

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
      {entries.map((entry) => (
        <SelectableAnimeCard
          key={entry.id}
          entry={entry}
          isSelectionMode={isSelectionMode}
          isSelected={selectedIds.includes(entry.id)}
          onSelectToggle={handleToggleSelect}
          alternativo={alternativos?.get(entry.id)}
        />
      ))}
    </div>
  );
}
