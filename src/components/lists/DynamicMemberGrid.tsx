import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { LazyImage } from '@/components/ui/lazy-image';
import { AnimeDetailModal } from '@/components/anime/AnimeDetailModal';
import { Badge } from '@/components/ui/badge';
import { SMART_STATUS_LABELS } from './SmartRulesForm';
import type { AnimeEntry } from '@/lib/franchiseDetector';
interface Props { entries: AnimeEntry[] }
/** Mostra integrantes dinâmicos sem ações que confundam remover da lista com apagar da coleção. */
export function DynamicMemberGrid({ entries }: Props) {
  const [malId, setMalId] = useState<number | null>(null);
  return <><div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">{entries.map(e => <div key={e.id} className="border bg-card rounded-md overflow-hidden min-w-0"><Button variant="ghost" className="h-auto p-0 w-full block" aria-label={`Detalhes de ${e.title}`} onClick={() => setMalId(e.mal_id)}><LazyImage src={e.image_url ?? '/placeholder.svg'} alt={e.title} containerClassName="w-full aspect-[3/4]" className="w-full h-full object-cover" /></Button><div className="p-2 space-y-1"><h3 className="text-sm font-medium line-clamp-2 break-words">{e.title}</h3><Badge variant="outline" className="text-[10px]">{SMART_STATUS_LABELS[e.status] ?? e.status}</Badge><p className="text-xs text-muted-foreground">{e.episodes_watched ?? 0}/{e.total_episodes || '?'} episódios</p></div></div>)}</div>{malId !== null && <AnimeDetailModal open malId={malId} onOpenChange={v => { if (!v) setMalId(null); }} />}</>;
}
