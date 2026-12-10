import { useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { LazyImage } from '@/components/ui/lazy-image';
import { Badge } from '@/components/ui/badge';
import { Eye, Pin } from 'lucide-react';
import { SMART_STATUS_LABELS } from './SmartRulesForm';
import type { AnimeEntry } from '@/lib/franchiseDetector';
interface Props { entries: AnimeEntry[]; selected: Set<string>; pinned: Set<string>; dynamic: boolean; onToggle: (id: string) => void; onPin: (id: string) => void; onOpen: (id: number) => void }
/** Mantém seleção em IDs fora da renderização virtual e oferece ações visíveis no toque. */
export function SmartEntrySelection({ entries, selected, pinned, dynamic, onToggle, onPin, onOpen }: Props) {
  const scroll = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({ count: entries.length, getScrollElement: () => scroll.current, estimateSize: () => 88, overscan: 5 });
  if (!entries.length) return <p className="py-8 text-center text-muted-foreground">Nenhum anime corresponde aos filtros.</p>;
  return <div ref={scroll} className="h-[280px] sm:h-[340px] overflow-y-auto border rounded-md" aria-label="Animes disponíveis">
    <div className="relative w-full" style={{ height: virtual.getTotalSize() }}>
      {virtual.getVirtualItems().map(row => { const e = entries[row.index]; if (!e) return null; return <div key={e.id} data-index={row.index} ref={virtual.measureElement} className="absolute top-0 left-0 w-full p-2" style={{ transform: `translateY(${row.start}px)` }}>
        <div className="flex items-center gap-2 min-w-0 border-b pb-2">
          <Checkbox checked={selected.has(e.id)} onCheckedChange={() => onToggle(e.id)} aria-label={`Incluir ${e.title}`} />
          <LazyImage src={e.image_url ?? '/placeholder.svg'} alt="" containerClassName="w-9 h-14 rounded shrink-0" className="w-full h-full object-cover" />
          <div className="flex-1 min-w-0"><p className="text-sm font-medium line-clamp-2 break-words">{e.title}</p><Badge variant="outline" className="text-[10px]">{SMART_STATUS_LABELS[e.status] ?? e.status}</Badge></div>
          {dynamic && <Button variant={pinned.has(e.id) ? 'secondary' : 'ghost'} size="icon" className="shrink-0 h-9 w-9" aria-label={`${pinned.has(e.id) ? 'Desafixar' : 'Fixar'} ${e.title}`} title="Fixar na lista" aria-pressed={pinned.has(e.id)} onClick={() => onPin(e.id)}><Pin className="h-4 w-4" /></Button>}
          <Button variant="ghost" size="icon" className="shrink-0 h-9 w-9" aria-label={`Detalhes de ${e.title}`} title="Abrir detalhes" onClick={() => onOpen(e.mal_id)}><Eye className="h-4 w-4" /></Button>
        </div>
      </div>; })}
    </div>
  </div>;
}
