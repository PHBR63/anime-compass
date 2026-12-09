import { memo } from 'react';
import { Check, PlayCircle, CheckCircle, PauseCircle, Clock, XCircle } from 'lucide-react';
import { AnimeCardImage } from '@/components/ui/lazy-image';
import { Progress } from '@/components/ui/progress';
import { EntryQuickActions } from './EntryQuickActions';
import type { TituloAlternativo } from '@/lib/listSearch';
import type { Database } from '@/integrations/supabase/types';
import { cn } from '@/lib/utils';

type AnimeEntry = Database['public']['Tables']['anime_entries']['Row'];
type AnimeStatus = Database['public']['Enums']['anime_status'];

// Mapeamento de labels para os status
const statusLabels: Record<AnimeStatus, string> = {
  watching: 'Assistindo',
  completed: 'Completo',
  paused: 'Pausado',
  dropped: 'Abandonado',
  not_started: 'Planejado',
};

// Ícones para cada status
const statusIcons: Record<AnimeStatus, typeof PlayCircle> = {
  watching: PlayCircle,
  completed: CheckCircle,
  paused: PauseCircle,
  dropped: XCircle,
  not_started: Clock,
};

// Cores sólidas para melhor destaque
const statusColors: Record<AnimeStatus, { bg: string; text: string; border: string }> = {
  watching: { bg: 'bg-blue-600', text: 'text-white', border: 'border-blue-400' },
  completed: { bg: 'bg-green-600', text: 'text-white', border: 'border-green-400' },
  paused: { bg: 'bg-yellow-500', text: 'text-yellow-950', border: 'border-yellow-400' },
  dropped: { bg: 'bg-red-600', text: 'text-white', border: 'border-red-400' },
  not_started: { bg: 'bg-purple-600', text: 'text-white', border: 'border-purple-400' },
};

interface SelectableAnimeCardProps {
  entry: AnimeEntry;
  isSelectionMode: boolean;
  isSelected: boolean;
  onSelectToggle: (id: string) => void;
  // Abre a janela de detalhes compartilhada da página
  onOpen?: (entry: AnimeEntry) => void;
  // Título alternativo (inglês/japonês) que fez o anime entrar na busca
  alternativo?: TituloAlternativo | null;
}

/**
 * Card de anime com suporte a seleção para edição em massa.
 * Operável por teclado (Enter/Espaço) e sem janela de detalhes própria.
 */
export const SelectableAnimeCard = memo(function SelectableAnimeCard({
  entry,
  isSelectionMode,
  isSelected,
  onSelectToggle,
  onOpen,
  alternativo,
}: SelectableAnimeCardProps) {
  const progress = entry.total_episodes
    ? (entry.episodes_watched || 0) / entry.total_episodes * 100
    : 0;

  // Ativa o card: seleciona no modo de edição, senão abre os detalhes
  const ativar = () => (isSelectionMode ? onSelectToggle(entry.id) : onOpen?.(entry));

  // Teclado: Enter ou Espaço equivalem ao clique
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      ativar();
    }
  };

  const StatusIcon = statusIcons[entry.status];
  const colors = statusColors[entry.status];

  return (
    <div
      role={isSelectionMode ? 'checkbox' : 'button'}
      tabIndex={0}
      aria-checked={isSelectionMode ? isSelected : undefined}
      aria-label={isSelectionMode ? `Selecionar ${entry.title}` : `Abrir detalhes de ${entry.title}`}
      className={cn(
        "group relative rounded-xl overflow-hidden bg-card border transition-all duration-300 cursor-pointer",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        isSelected
          ? "border-primary ring-2 ring-primary/50 scale-[0.98]"
          : "border-border/50 hover:border-border hover:shadow-lg hover:shadow-primary/5"
      )}
      onClick={ativar}
      onKeyDown={handleKeyDown}
    >
      {/* Caixa de seleção visual (o card inteiro é o controle) */}
      {isSelectionMode && (
        <div className="absolute top-2 left-2 z-20" aria-hidden="true">
          <div className={cn(
            "w-7 h-7 sm:w-6 sm:h-6 rounded-md border-2 flex items-center justify-center transition-all",
            isSelected
              ? "bg-primary border-primary"
              : "bg-background/80 backdrop-blur-sm border-border group-hover:border-primary"
          )}>
            {isSelected && <Check className="h-4 w-4 text-primary-foreground" />}
          </div>
        </div>
      )}

      {/* Overlay de seleção */}
      {isSelected && (
        <div className="absolute inset-0 bg-primary/10 z-10 pointer-events-none" />
      )}

      <div className="aspect-[3/4] relative overflow-hidden">
        <AnimeCardImage
          src={entry.image_url || '/placeholder.svg'}
          alt=""
          showHoverEffect={!isSelectionMode}
          enableCache={true}
        />

        <div className="absolute inset-0 bg-gradient-to-t from-background via-background/20 to-transparent" />

        {/* Badge de status com ícone */}
        <span className={cn(
          "absolute top-2 right-2 inline-flex items-center gap-1 p-1.5 sm:px-2.5 sm:py-1 text-[10px] sm:text-xs font-bold rounded-full border shadow-md max-w-[60%] truncate",
          colors.bg, colors.text, colors.border
        )}>
          <StatusIcon className={cn("h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0", entry.status === 'watching' && "animate-pulse")} />
          {/* No celular só o ícone, para não disputar espaço com as ações */}
          <span className="hidden sm:inline truncate">{statusLabels[entry.status]}</span>
          <span className="sr-only sm:hidden">{statusLabels[entry.status]}</span>
        </span>

        {/* Ações rápidas (apenas fora do modo de seleção) */}
        {!isSelectionMode && (
          <EntryQuickActions entry={entry} variante="capa" className="absolute top-2 left-2 z-20" />
        )}

        {/* Info sobreposta */}
        <div className="absolute bottom-0 left-0 right-0 p-2.5 sm:p-3 space-y-1.5 sm:space-y-2">
          <h3 className="font-semibold text-sm line-clamp-2 text-foreground drop-shadow-lg">
            {entry.title}
          </h3>

          {/* Título alternativo que motivou o resultado da busca */}
          {alternativo && (
            <p className="text-[11px] leading-tight text-muted-foreground line-clamp-1">
              {alternativo.rotulo}: {alternativo.valor}
            </p>
          )}

          <div className="space-y-1">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{entry.episodes_watched || 0} / {entry.total_episodes || '?'}</span>
              {entry.rating && <span aria-label={`Nota ${entry.rating}`}>★ {entry.rating}</span>}
            </div>
            <Progress value={progress} className="h-1" aria-label="Progresso de episódios" />
          </div>
        </div>
      </div>
    </div>
  );
});
