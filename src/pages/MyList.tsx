import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { Search, Grid, List as ListIcon, Plus, Edit, X, ListChecks } from 'lucide-react';
import { SelectableAnimeGrid } from '@/components/anime/SelectableAnimeGrid';
import { SelectableAnimeList } from '@/components/anime/SelectableAnimeList';
import { AnimeDetailModal } from '@/components/anime/AnimeDetailModal';
import { BulkActionsBar } from '@/components/anime/BulkActionsBar';
import { BulkEditBanner } from '@/components/anime/BulkEditBanner';
import { StatusFilter } from '@/components/anime/StatusFilter';
import { ClassificacaoFilter } from '@/components/anime/ClassificacaoFilter';
import { AdvancedFilters, FilterOptions, SortOptions, SortOption } from '@/components/anime/AdvancedFilters';
import { ListsSection } from '@/components/lists/ListsSection';
import { SessionExpiredCard, isSessionExpiredError } from '@/components/ui/SessionExpiredCard';
import { useAnimeEntries } from '@/hooks/useAnimeEntries';
import { useEntriesCatalogMeta } from '@/hooks/useEntriesCatalogMeta';
import { useLastProgressMap } from '@/hooks/useLastProgressMap';
import { useAuth } from '@/hooks/useAuth';
import { compararEntradas, contarPorStatus, contarPorClassificacao, corresponderClassificacao, resumirLista, separarSelecao, lerPreferencias } from '@/lib/myListLogic';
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
  classificacao: 'todas',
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

// Situações do catálogo consideradas "em exibição"
const STATUS_EM_EXIBICAO = new Set(['Airing', 'Currently Airing']);

/** Indica se algum filtro (busca, status ou avançado) está ativo. */
function temFiltroAtivo(busca: string, status: string, f: FilterOptions) {
  return !!busca || status !== 'all' || f.onlyFavorites || f.minRating > 0 || f.hasNotes ||
    f.classificacao !== 'todas' ||
    f.selectedGenres.length > 0 || f.selectedStudios.length > 0 || f.selectedTypes.length > 0 ||
    f.yearFrom !== null || f.yearTo !== null;
}

/**
 * Página Minha Lista - Gerenciamento de animes do usuário
 * Com estética oriental (SakuraPetals, WavePattern, NeonText)
 */
export default function MyList() {
  const [activeStatus, setActiveStatus] = useState<AnimeStatus | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  // Seleção guardada em Set: verificar se um card está selecionado custa O(1)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [filters, setFilters] = useState<FilterOptions>(defaultFilters);
  const [sort, setSort] = useState<SortOptions>(defaultSort);
  // Anime aberto na janela de detalhes única da página
  const [animeAberto, setAnimeAberto] = useState<AnimeEntry | null>(null);

  const { user } = useAuth();
  const { data: entries, isLoading, error } = useAnimeEntries();

  // Preferências da tela (grade/lista, status, ordenação e filtros) por conta; a busca não é salva
  const chavePrefs = user ? `minha-lista-prefs:${user.id}` : null;
  const prefsCarregadas = useRef(false);
  useEffect(() => {
    if (!chavePrefs || prefsCarregadas.current) return;
    prefsCarregadas.current = true;
    const p = lerPreferencias(localStorage.getItem(chavePrefs), {
      viewMode: 'grid', status: 'all', sortBy: defaultSort.sortBy, direction: defaultSort.direction, filters: defaultFilters,
    });
    setViewMode(p.viewMode);
    setActiveStatus(p.status as AnimeStatus | 'all');
    setSort({ sortBy: p.sortBy, direction: p.direction });
    setFilters(p.filters);
  }, [chavePrefs]);
  useEffect(() => {
    if (!chavePrefs || !prefsCarregadas.current) return;
    localStorage.setItem(chavePrefs, JSON.stringify({
      viewMode, status: activeStatus, sortBy: sort.sortBy, direction: sort.direction, filters,
    }));
  }, [chavePrefs, viewMode, activeStatus, sort, filters]);

  // Histórico de episódios: só é buscado quando a ordenação "Último episódio" está ativa
  const { mapa: ultimoProgresso } = useLastProgressMap(sort.sortBy === 'last_progress');

  // Metadados do catálogo (gêneros, estúdios, tipo, ano) para os animes da lista
  const malIds = useMemo(
    () => (entries ?? []).map((e) => e.mal_id).filter((id): id is number => typeof id === 'number'),
    [entries]
  );
  const { metaMap, options, isLoading: metaCarregando, isError: metaFalhou } = useEntriesCatalogMeta(malIds);

  // Filtrar e ordenar entradas; guarda também o título alternativo que motivou o match
  const busca = useMemo((): { entries: AnimeEntry[]; alternativos: Map<string, TituloAlternativo> } => {
    const alternativos = new Map<string, TituloAlternativo>();
    if (!entries) return { entries: [], alternativos };
    
    let result = entries.filter(e => !e.is_archived);
    
    // Filtro por status
    if (activeStatus !== 'all') {
      result = result.filter(e => e.status === activeStatus);
    }

    // Filtro rápido de classificação: só com estrelas ou só sem estrelas
    if (filters.classificacao !== 'todas') {
      result = result.filter(e => corresponderClassificacao(e, filters.classificacao));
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

    // Enquanto os metadados carregam, não filtra por eles (evita esvaziar a tela por engano)
    if (needsMeta && !metaCarregando) {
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

    // Ordenação (regras em myListLogic)
    const ctx = {
      emExibicao: (e: { id: string }) => {
        const entrada = e as AnimeEntry;
        return STATUS_EM_EXIBICAO.has(metaMap.get(entrada.mal_id)?.status ?? '');
      },
      ultimoProgresso,
    };
    result.sort((a, b) => compararEntradas(a, b, sort.sortBy, sort.direction, ctx));

    return { entries: result, alternativos };
  }, [entries, activeStatus, searchQuery, filters, sort, metaMap, metaCarregando, ultimoProgresso]);

  const filteredEntries = busca.entries;

  // Contadores por status (uma única passagem)
  const statusCounts = useMemo(() => contarPorStatus(entries ?? []), [entries]);

  // Contadores do filtro rápido de classificação (com e sem estrelas)
  const contagemClassificacao = useMemo(() => contarPorClassificacao(entries ?? []), [entries]);

  // Resumo do resultado filtrado: quantidade, episódios assistidos e média
  const resumo = useMemo(() => resumirLista(filteredEntries), [filteredEntries]);

  const filtrosAtivos = temFiltroAtivo(searchQuery, activeStatus, filters);
  const aguardandoMeta = metaCarregando && (
    filters.selectedGenres.length > 0 || filters.selectedStudios.length > 0 ||
    filters.selectedTypes.length > 0 || filters.yearFrom !== null || filters.yearTo !== null
  );

  // Ao mudar filtros na edição em massa, desmarca quem saiu da tela e avisa quais foram
  useEffect(() => {
    if (!isSelectionMode || selectedIds.size === 0 || aguardandoMeta) return;
    const visiveis = new Set(filteredEntries.map((e) => e.id));
    const { mantidos, ocultos } = separarSelecao(selectedIds, visiveis);
    if (ocultos.length === 0) return;
    setSelectedIds(mantidos);
    const titulos = ocultos.map((id) => entries?.find((e) => e.id === id)?.title).filter(Boolean) as string[];
    const lista = titulos.slice(0, 3).join(', ') + (titulos.length > 3 ? ` e mais ${titulos.length - 3}` : '');
    toast.info(`${ocultos.length} anime${ocultos.length > 1 ? 's saíram' : ' saiu'} do filtro e ${ocultos.length > 1 ? 'foram desmarcados' : 'foi desmarcado'}`, {
      description: lista,
    });
  }, [filteredEntries, isSelectionMode, selectedIds, aguardandoMeta, entries]);

  // Alterna a seleção de um anime (estável para não re-renderizar todos os cards)
  const handleToggle = useCallback((id: string) => {
    setSelectedIds((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id); else novo.add(id);
      return novo;
    });
  }, []);

  // Abre a janela de detalhes única
  const handleOpen = useCallback((entry: AnimeEntry) => setAnimeAberto(entry), []);

  // Mantém a janela aberta sincronizada com as mudanças do anime (ex.: +1 episódio)
  const animeAbertoAtual = animeAberto ? entries?.find((e) => e.id === animeAberto.id) ?? animeAberto : null;

  // Restaura busca, status e filtros avançados de uma vez
  const limparTudo = () => {
    setSearchQuery('');
    setActiveStatus('all');
    setFilters(defaultFilters);
  };

  // Lista em array para a barra de ações em massa
  const selecionadosArray = useMemo(() => Array.from(selectedIds), [selectedIds]);

  // Atalhos de teclado
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+A para selecionar todos
      if (e.ctrlKey && e.key === 'a' && isSelectionMode) {
        e.preventDefault();
        setSelectedIds(new Set(filteredEntries.map(entry => entry.id)));
      }
      // Escape para cancelar seleção
      if (e.key === 'Escape' && isSelectionMode) {
        setIsSelectionMode(false);
        setSelectedIds(new Set());
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSelectionMode, filteredEntries]);

  // Handler para limpar seleção
  const handleClearSelection = () => {
    setIsSelectionMode(false);
    setSelectedIds(new Set());
  };

  // Handler para selecionar todos
  const handleSelectAll = () => {
    setSelectedIds(new Set(filteredEntries.map(entry => entry.id)));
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
          selectedCount={selectedIds.size}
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
                aria-label="Buscar na minha lista"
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
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-secondary/50">
                <Button
                  variant={viewMode === 'grid' ? 'default' : 'ghost'}
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setViewMode('grid')}
                  aria-label="Visualização em grade"
                  aria-pressed={viewMode === 'grid'}
                  title="Visualização em grade"
                >
                  <Grid className="h-4 w-4" />
                </Button>
                <Button
                  variant={viewMode === 'list' ? 'default' : 'ghost'}
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => setViewMode('list')}
                  aria-label="Visualização em lista"
                  aria-pressed={viewMode === 'list'}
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

          {/* Filtro rápido: animes com classificação ou sem classificação */}
          <ClassificacaoFilter
            value={filters.classificacao}
            onChange={(classificacao) => setFilters({ ...filters, classificacao })}
            counts={contagemClassificacao}
          />
        </div>
      </AnimatedContent>

      {/* Resumo dos resultados */}
      <p className="text-sm text-muted-foreground" aria-live="polite">
        {resumo.quantidade} anime{resumo.quantidade !== 1 ? 's' : ''}
        {' · '}{resumo.episodios.toLocaleString('pt-BR')} episódio{resumo.episodios !== 1 ? 's' : ''} assistido{resumo.episodios !== 1 ? 's' : ''}
        {resumo.media !== null && <>{' · '}média {resumo.media.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</>}
        {isSelectionMode && selectedIds.size > 0 && (
          <span className="text-primary ml-2">
            ({selectedIds.size} selecionado{selectedIds.size !== 1 ? 's' : ''})
          </span>
        )}
      </p>

      {/* Aviso de metadados do catálogo (gêneros, estúdios, ano) */}
      {aguardandoMeta && (
        <p className="text-sm text-muted-foreground" role="status">Carregando gêneros, estúdios e anos para aplicar os filtros…</p>
      )}
      {metaFalhou && (
        <p className="text-sm text-destructive" role="alert">
          Não foi possível carregar gêneros, estúdios e anos. Os filtros por esses campos podem não funcionar agora.
        </p>
      )}

      {/* Grade ou lista de animes */}
      {isLoading || aguardandoMeta ? (
        viewMode === 'grid' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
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
            onToggle={handleToggle}
            onOpen={handleOpen}
            alternativos={busca.alternativos}
          />
        ) : (
          <SelectableAnimeList
            entries={filteredEntries}
            isSelectionMode={isSelectionMode}
            selectedIds={selectedIds}
            onToggle={handleToggle}
            onOpen={handleOpen}
            alternativos={busca.alternativos}
          />
        )
      ) : (
        <div className="glass-card p-8 text-center">
          <p className="text-muted-foreground mb-4">
            {filtrosAtivos
              ? 'Nenhum anime encontrado com esses filtros'
              : 'Sua lista está vazia. Que tal adicionar alguns animes?'
            }
          </p>
          {filtrosAtivos ? (
            <Button variant="outline" onClick={limparTudo}>
              <X className="h-4 w-4 mr-2" />
              Limpar busca e filtros
            </Button>
          ) : (
            <Link to="/discover">
              <Button variant="torii">
                <Plus className="h-4 w-4 mr-2" />
                Descobrir Animes
              </Button>
            </Link>
          )}
        </div>
      )}

      {/* Janela de detalhes única, compartilhada por todos os cards */}
      {animeAbertoAtual && !isSelectionMode && (
        <AnimeDetailModal
          userEntry={animeAbertoAtual}
          malId={animeAbertoAtual.mal_id}
          open={!!animeAbertoAtual}
          onOpenChange={(aberto) => { if (!aberto) setAnimeAberto(null); }}
        />
      )}

      {/* Barra de ações em massa */}
      <BulkActionsBar
        selectedIds={selecionadosArray}
        totalItems={filteredEntries.length}
        onClearSelection={handleClearSelection}
        onSelectAll={handleSelectAll}
      />
    </div>
  );
}
