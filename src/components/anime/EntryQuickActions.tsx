import { useState } from 'react';
import { Heart, MoreVertical, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useUpdateAnimeEntry, useDeleteAnimeEntry, useAddAnimeEntry } from '@/hooks/useAnimeEntries';
import { proximoEpisodio } from '@/lib/myListLogic';
import type { Database } from '@/integrations/supabase/types';
import { cn } from '@/lib/utils';

type AnimeEntry = Database['public']['Tables']['anime_entries']['Row'];
type AnimeStatus = Database['public']['Enums']['anime_status'];

const rotulosStatus: Record<AnimeStatus, string> = {
  watching: 'Assistindo', completed: 'Completo', paused: 'Pausado', dropped: 'Abandonado', not_started: 'Planejado',
};

/** Data de hoje no formato do banco (AAAA-MM-DD). */
const hoje = () => new Date().toISOString().split('T')[0];

interface EntryQuickActionsProps {
  entry: AnimeEntry;
  /** Estilo dos botões: sobre a capa (card) ou em linha (lista) */
  variante?: 'capa' | 'linha';
  className?: string;
}

/**
 * Ações rápidas de uma entrada: favoritar, +1 episódio, mudar status e remover
 * (com confirmação e opção de desfazer). Sempre visíveis no toque; no mouse,
 * aparecem ao passar por cima ou ao focar pelo teclado.
 */
export function EntryQuickActions({ entry, variante = 'capa', className }: EntryQuickActionsProps) {
  const updateEntry = useUpdateAnimeEntry();
  const deleteEntry = useDeleteAnimeEntry();
  const addEntry = useAddAnimeEntry();
  const [confirmarRemocao, setConfirmarRemocao] = useState(false);

  // Impede que o clique na ação abra os detalhes do card
  const parar = (e: React.SyntheticEvent) => e.stopPropagation();

  // Marca como completo, ajustando episódios ao total
  const marcarCompleto = () =>
    updateEntry.mutate({
      id: entry.id, status: 'completed',
      episodes_watched: entry.total_episodes || entry.episodes_watched || 0,
      completed_at: hoje(),
    });

  // Soma um episódio; ao chegar no total oferece concluir
  const maisUm = (e: React.MouseEvent) => {
    e.stopPropagation();
    const r = proximoEpisodio(entry);
    if (r.mudou) {
      updateEntry.mutate({
        id: entry.id, episodes_watched: r.episodios,
        ...(entry.status === 'not_started' ? { status: 'watching' as AnimeStatus, started_at: entry.started_at ?? hoje() } : {}),
      });
    }
    if (r.chegouAoFim && entry.status !== 'completed') {
      toast(`Você chegou ao último episódio de ${entry.title}`, {
        action: { label: 'Marcar como completo', onClick: marcarCompleto },
      });
    }
  };

  // Remove após confirmação e oferece desfazer restaurando a mesma entrada
  const remover = () => {
    const copia = { ...entry };
    deleteEntry.mutate(entry.id, {
      onSuccess: () => {
        toast(`${copia.title} foi removido`, {
          action: {
            label: 'Desfazer',
            onClick: () => {
              const { user_id: _u, ...resto } = copia;
              addEntry.mutate(resto);
            },
          },
        });
      },
    });
  };

  const fimAlcancado = !!entry.total_episodes && (entry.episodes_watched || 0) >= entry.total_episodes;
  const estiloBotao = variante === 'capa'
    ? 'h-8 w-8 bg-background/85 backdrop-blur-sm hover:bg-background'
    : 'h-9 w-9 sm:h-8 sm:w-8';

  return (
    <div
      className={cn(
        variante === 'capa' ? 'flex gap-1 transition-opacity' : 'flex gap-1 transition-opacity',
        // Em telas com mouse some até passar por cima/focar; no toque fica sempre visível
        '[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-within:opacity-100 [@media(hover:hover)]:focus-within:opacity-100',
        className
      )}
      onClick={parar}
      onKeyDown={parar}
    >
      {/* No card do celular o favorito fica no menu, para caber ao lado do status */}
      <Button
        variant="ghost" size="icon" className={cn(estiloBotao, variante === 'capa' && 'hidden sm:inline-flex')}
        aria-label={entry.is_favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
        aria-pressed={!!entry.is_favorite}
        onClick={(e) => { e.stopPropagation(); updateEntry.mutate({ id: entry.id, is_favorite: !entry.is_favorite }); }}
      >
        <Heart className={cn('h-4 w-4', entry.is_favorite ? 'fill-red-500 text-red-500' : 'text-muted-foreground')} />
      </Button>

      {!fimAlcancado && entry.status !== 'completed' && (
        <Button
          variant="ghost" size="icon" className={estiloBotao}
          aria-label={`Mais um episódio assistido (${(entry.episodes_watched || 0) + 1})`}
          title="+1 episódio"
          onClick={maisUm}
        >
          <Plus className="h-4 w-4" />
        </Button>
      )}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className={estiloBotao} aria-label="Mais ações">
            <MoreVertical className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align={variante === 'capa' ? 'start' : 'end'} className="bg-popover" onClick={parar}>
          {(Object.keys(rotulosStatus) as AnimeStatus[]).map((status) => (
            <DropdownMenuItem
              key={status}
              disabled={status === entry.status}
              onClick={() => (status === 'completed' ? marcarCompleto() : updateEntry.mutate({ id: entry.id, status }))}
            >
              {rotulosStatus[status]}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => updateEntry.mutate({ id: entry.id, is_favorite: !entry.is_favorite })}>
            {entry.is_favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
          </DropdownMenuItem>
          <DropdownMenuItem className="text-destructive" onClick={() => setConfirmarRemocao(true)}>
            Remover
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Confirmação antes de remover um único anime */}
      <AlertDialog open={confirmarRemocao} onOpenChange={setConfirmarRemocao}>
        <AlertDialogContent onClick={parar}>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover {entry.title}?</AlertDialogTitle>
            <AlertDialogDescription>
              O progresso, a nota e as anotações deste anime saem da sua lista. Você poderá desfazer logo em seguida.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={remover}>
              Remover
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
