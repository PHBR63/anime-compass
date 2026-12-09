import { useState, useMemo, useEffect } from 'react';
import { Search, Grid, List as ListIcon, Plus, Edit, X, ListChecks } from 'lucide-react';
import { SelectableAnimeGrid } from '@/components/anime/SelectableAnimeGrid';
import { SelectableAnimeList } from '@/components/anime/SelectableAnimeList';
import { AnimeListItem } from '@/components/anime/AnimeListItem';
import { BulkActionsBar } from '@/components/anime/BulkActionsBar';
import { BulkEditBanner } from '@/components/anime/BulkEditBanner';
import { StatusFilter } from '@/components/anime/StatusFilter';
import { AdvancedFilters, FilterOptions, SortOptions, SortOption } from '@/components/anime/AdvancedFilters';
import { ListsSection } from '@/components/lists/ListsSection';
import { SessionExpiredCard, isSessionExpiredError } from '@/components/ui/SessionExpiredCard';
import { useAnimeEntries } from '@/hooks/useAnimeEntries';
import { useEntriesCatalogMeta } from '@/hooks/useEntriesCatalogMeta';
import { corresponderTitulo, type TituloAlternativo } from '@/lib/listSearch';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { Link } from 'react-router-dom';
import { SakuraPetals, WavePattern } from '@/components/backgrounds';
import { AnimatedContent, NeonText } from '@/components/animations';
import { ToriiDivider } from '@/components/decorative';
import type { Database } from '@/integrations/supabase/types';

type AnimeStatus = Database['public']['Enums']['anime_status'];
type AnimeEntry = Database['public']['Tables']['anime_entries']['Row'];
type ViewMode = 'grid' | 'list';

// Valores padrão para filtros e ordenação
const defaultFilters: FilterOptions = {
  onlyFavorites: false,
  minRating: 0,
  hasNotes: false,
  selectedGenres: [],
  selectedStudios: [],
  selectedTypes: [],
  yearFrom: null,
  yearTo: null,
};

const defaultSort: SortOptions = {
  sortBy: 'updated',
  direction: 'desc',
};

/**
 * Página Minha Lista - Gerenciamento de animes do usuário
 * Com estética oriental (SakuraPetals, WavePattern, NeonText)
 */
export default function MyList() {
  const [activeStatus, setActiveStatus] = useState<AnimeStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [filters, setFilters] = useState<FilterOptions>(defaultFilters);
  const [sort, setSort] = useState<SortOptions>(defaultSort);
  
  const { data: entries, isLoading, error } = useAnimeEntries();

  // Metadados do catálogo (gêneros, estúdios, tipo, ano) para os animes da lista
  const malIds = useMemo(
    () => (entries ?? []).map((e) => e.mal_id).filter((id): id is number => typeof id === 'number'),
    [entries]
  );
  const { metaMap, options } = useEntriesCatalogMeta(malIds);

  // Filtrar e ordenar entradas; guarda também o título alternativo que motivou o match
  const busca = useMemo((): { entries: AnimeEntry[]; alternativos: Map<string, TituloAlternativo> } => {
    const alternativos = new Map<string, TituloAlternativo>();
    if (!entries) return { entries: [], alternativos };
    
    let result = entries.filter(e => !e.is_archived);
    
    // Filtro por status
    if (activeStatus !== 'all') {
      result = result.filter(e => e.status === activeStatus);
    }
    
    // Filtro por busca: título principal, título em inglês ou título em japonês
    if (searchQuery) {
      result = result.filter(e => {
        const resultado = corresponderTitulo(e, metaMap.get(e.mal_id) ?? null, searchQuery);
        if (!resultado.corresponde) return false;
        if (resultado.tituloAlternativo) alternativos.set(e.id, resultado.tituloAlternativo);
        return true;
      });
    }

    // Filtros avançados
    if (filters.onlyFavorites) {
      result = result.filter(e => e.is_favorite);
    }
    if (filters.minRating > 0) {
      result = result.filter(e => e.rating && e.rating >= filters.minRating);
    }
    if (filters.hasNotes) {
      result = result.filter(e => e.notes && e.notes.trim().length > 0);
    }

    // Filtros baseados em metadados do catálogo (gêneros, estúdios, tipo, ano)
    const needsMeta =
      filters.selectedGenres.length > 0 ||
      filters.selectedStudios.length > 0 ||
      filters.selectedTypes.length > 0 ||
      filters.yearFrom !== null ||
      filters.yearTo !== null;

    if (needsMeta) {
      result = result.filter((e) => {
        const meta = metaMap.get(e.mal_id);
        if (!meta) return false;

        if (filters.selectedGenres.length > 0) {
          const hasAny = filters.selectedGenres.some((g) => meta.genres.includes(g));
          if (!hasAny) return false;
        }
        if (filters.selectedStudios.length > 0) {
          const hasAny = filters.selectedStudios.some((s) => meta.studios.includes(s));
          if (!hasAny) return false;
        }
        if (filters.selectedTypes.length > 0) {
          if (!meta.type || !filters.selectedTypes.includes(meta.type)) return false;
        }
        if (filters.yearFrom !== null && (meta.year === null || meta.year < filters.yearFrom)) {
          return false;
        }
        if (filters.yearTo !== null && (meta.year === null || meta.year > filters.yearTo)) {
          return false;
        }
        return true;
      });
    }

    // Ordenação
    result.sort((a, b) => {
      let comparison = 0;
      
      switch (sort.sortBy) {
        case 'title':
          comparison = a.title.localeCompare(b.title);
          break;
        case 'rating':
          comparison = (a.rating || 0) - (b.rating || 0);
          break;
        case 'progress':
          const progressA = a.total_episodes ? (a.episodes_watched || 0) / a.total_episodes : 0;
          const progressB = b.total_episodes ? (b.episodes_watched || 0) / b.total_episodes : 0;
          comparison = progressA - progressB;
          break;
        case 'updated':
          comparison = new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime();
          break;
        case 'added':
          comparison = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
          break;
      }
      
      return sort.direction === 'asc' ? comparison : -comparison;
    });
    
    return { entries: result, alternativos };
  }, [entries, activeStatus, searchQuery, filters, sort, metaMap]);

  const filteredEntries = busca.entries;

  // Contadores por status
  const statusCounts = useMemo(() => {
    if (!entries) return {
      all: 0,
      watching: 0,
      completed: 0,
      paused: 0,
      dropped: 0,
      not_started: 0,
    };

    const nonArchived = entries.filter(e => !e.is_archived);
    
    return {
      all: nonArchived.length,
      watching: nonArchived.filter(e => e.status === 'watching').length,
      completed: nonArchived.filter(e => e.status === 'completed').length,
      paused: nonArchived.filter(e => e.status === 'paused').length,
      dropped: nonArchived.filter(e => e.status === 'dropped').length,
      not_started: nonArchived.filter(e => e.status === 'not_started').length,
    };
  }, [entries]);

  // Atalhos de teclado
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+A para selecionar todos
      if (e.ctrlKey && e.key === 'a' && isSelectionMode) {
        e.preventDefault();
        setSelectedIds(filteredEntries.map(entry => entry.id));
      }
      // Escape para cancelar seleção
      if (e.key === 'Escape' && isSelectionMode) {
        setIsSelectionMode(false);
        setSelectedIds([]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSelectionMode, filteredEntries]);

  // Handler para limpar seleção
  const handleClearSelection = () => {
    setIsSelectionMode(false);
    setSelectedIds([]);
  };

  // Handler para selecionar todos
  const handleSelectAll = () => {
    setSelectedIds(filteredEntries.map(entry => entry.id));
  };

  // Handler para toggle do modo de seleção
  const handleToggleSelectionMode = () => {
    if (isSelectionMode) {
      handleClearSelection();
    } else {
      setIsSelectionMode(true);
    }
  };

  // Verifica se há erro de sessão expirada
  if (isSessionExpiredError(error)) {
    return (
      <div className="space-y-6 pt-12 md:pt-0 pb-24">
        <SessionExpiredCard 
          title="Minha Lista"
          icon={<ListChecks className="h-5 w-5 text-primary" />}
          message="Sua sessão expirou. Faça login novamente para acessar sua lista de animes."
        />
      </div>
    );
  }

  return (
    <div className="relative space-y-6 pt-12 md:pt-0 pb-24 min-h-screen">
      {/* Backgrounds orientais */}
      <div className="fixed inset-0 -z-10 pointer-events-none opacity-40">
        <SakuraPetals petalCount={20} opacity={0.5} />
      </div>
      <div className="fixed inset-0 -z-10 pointer-events-none">
        <WavePattern opacity={0.08} />
      </div>

      {/* Header */}
      <AnimatedContent direction="down" duration={0.5}>
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="font-zen text-3xl md:text-4xl font-bold">
              <NeonText color="sakura" intensity="low">Minha Lista</NeonText>
            </h1>
            <p className="text-muted-foreground mt-1">
              Gerencie seus animes e acompanhe seu progresso
            </p>
          </div>
          
          <div className="flex flex-wrap gap-2">
            <Button 
              variant={isSelectionMode ? "default" : "outline"}
              onClick={handleToggleSelectionMode}
            >
              {isSelectionMode ? (
                <>
                  <X className="h-4 w-4 mr-2" />
                  Cancelar
                </>
              ) : (
                <>
                  <Edit className="h-4 w-4 mr-2" />
                  Editar em Massa
                </>
              )}
            </Button>
            <Link to="/discover">
              <Button variant="sakura">
                <Plus className="h-4 w-4 mr-2" />
                Adicionar Anime
              </Button>
            </Link>
          </div>
        </div>
      </AnimatedContent>

      {/* Banner explicativo do modo de seleção */}
      {isSelectionMode && (
        <BulkEditBanner
          selectedCount={selectedIds.length}
          totalCount={filteredEntries.length}
          onSelectAll={handleSelectAll}
          onClearSelection={handleClearSelection}
        />
      )}

      {/* Seção de Listas Personalizadas - oculta no modo de seleção */}
      {!isSelectionMode && (
        <AnimatedContent direction="up" delay={0.1}>
          <ListsSection />
        </AnimatedContent>
      )}

      {/* Separador decorativo Torii - oculto no modo de seleção */}
      {!isSelectionMode && <ToriiDivider variant="sakura" />}

      {/* Filters bar */}
      <AnimatedContent direction="up" delay={0.2}>
        <div className="glass-card p-4 space-y-4">
          <div className="flex flex-col sm:flex-row gap-4">
            {/* Search */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar por título em português, inglês ou japonês"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 pr-10 bg-secondary/50 border-border/50"
              />
              {searchQuery && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Limpar busca"
                  title="Limpar busca"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
            
            {/* View mode toggle e filtros avançados */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-secondary/50">
                <Button
                  variant={viewMode === 'grid' ? 'default' : 'ghost'}
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setViewMode('grid')}
                  title="Visualização em grade"
                >
                  <Grid className="h-4 w-4" />
                </Button>
                <Button
                  variant={viewMode === 'list' ? 'default' : 'ghost'}
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setViewMode('list')}
                  title="Visualização em lista"
                >
                  <ListIcon className="h-4 w-4" />
                </Button>
              </div>
              
              <AdvancedFilters
                filters={filters}
                sort={sort}
                onFiltersChange={setFilters}
                onSortChange={setSort}
                availableGenres={options.genres}
                availableStudios={options.studios}
                availableTypes={options.types}
                availableYears={options.years}
              />
            </div>
          </div>

          {/* Status filter */}
          <StatusFilter
            activeStatus={activeStatus}
            onChange={setActiveStatus}
            counts={statusCounts}
          />
        </div>
      </AnimatedContent>

      {/* Results count */}
      <p className="text-sm text-muted-foreground">
        Mostrando {filteredEntries.length} anime{filteredEntries.length !== 1 ? 's' : ''}
        {isSelectionMode && selectedIds.length > 0 && (
          <span className="text-primary ml-2">
            ({selectedIds.length} selecionado{selectedIds.length !== 1 ? 's' : ''})
          </span>
        )}
      </p>

      {/* Anime grid/list */}
      {isLoading ? (
        viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
            {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
              <Skeleton key={i} className="aspect-[3/4] rounded-xl" />
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map(i => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
        )
      ) : filteredEntries.length > 0 ? (
        viewMode === 'grid' ? (
          <SelectableAnimeGrid 
            entries={filteredEntries}
            isSelectionMode={isSelectionMode}
            selectedIds={selectedIds}
            onSelectionChange={setSelectedIds}
            alternativos={busca.alternativos}
          />
        ) : (
          isSelectionMode ? (
            <SelectableAnimeList
              entries={filteredEntries}
              isSelectionMode={isSelectionMode}
              selectedIds={selectedIds}
              onSelectionChange={setSelectedIds}
              alternativos={busca.alternativos}
            />
          ) : (
            <div className="space-y-3">
              {filteredEntries.map(entry => (
                <AnimeListItem key={entry.id} entry={entry} alternativo={busca.alternativos.get(entry.id)} />
              ))}
            </div>
          )
        )
      ) : (
        <div className="glass-card p-8 text-center">
          <p className="text-muted-foreground mb-4">
            {searchQuery || activeStatus !== 'all' || filters.onlyFavorites || filters.minRating > 0 || filters.hasNotes || filters.selectedGenres.length > 0 || filters.selectedStudios.length > 0 || filters.selectedTypes.length > 0 || filters.yearFrom !== null || filters.yearTo !== null
              ? 'Nenhum anime encontrado com esses filtros'
              : 'Sua lista está vazia. Que tal adicionar alguns animes?'
            }
          </p>
          {!searchQuery && activeStatus === 'all' && !filters.onlyFavorites && filters.minRating === 0 && !filters.hasNotes && filters.selectedGenres.length === 0 && filters.selectedStudios.length === 0 && filters.selectedTypes.length === 0 && filters.yearFrom === null && filters.yearTo === null && (
            <Link to="/discover">
              <Button variant="torii">
                <Plus className="h-4 w-4 mr-2" />
                Descobrir Animes
              </Button>
            </Link>
          )}
        </div>
      )}

      {/* Barra de ações em massa */}
      <BulkActionsBar
        selectedIds={selectedIds}
        totalItems={filteredEntries.length}
        onClearSelection={handleClearSelection}
        onSelectAll={handleSelectAll}
      />
    </div>
  );
}
