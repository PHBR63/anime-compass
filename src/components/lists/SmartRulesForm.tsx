import { RotateCcw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DEFAULT_SMART_RULES, describeSmartRules, type SmartRules } from '@/lib/smartListLogic';
import { Badge } from '@/components/ui/badge';

export const SMART_STATUS_LABELS: Record<string, string> = { watching: 'Assistindo', completed: 'Completo', paused: 'Pausado', dropped: 'Abandonado', not_started: 'Planejado' };
const FORMATS: Record<string, string> = { TV: 'Série', Movie: 'Filme', OVA: 'OVA', ONA: 'ONA', Special: 'Especial', 'TV Special': 'Especial de TV' };
interface Props { rules: SmartRules; onChange: (r: SmartRules) => void; options: { genres: string[]; years: number[] }; total?: number }
/** Edita critérios com controles de toque/teclado, sem interferir no nome ou na privacidade. */
export function SmartRulesForm({ rules, onChange, options, total }: Props) {
  const change = (patch: Partial<SmartRules>) => onChange({ ...rules, ...patch });
  const toggle = (values: string[], value: string) => values.includes(value) ? values.filter(v => v !== value) : [...values, value];
  return <div className="space-y-5 min-w-0">
    <div className="flex items-center justify-between gap-2"><Badge variant="secondary">{total ?? '…'} resultados</Badge><Button size="sm" variant="ghost" onClick={() => onChange({ ...DEFAULT_SMART_RULES, groupOverrides: rules.groupOverrides })}><RotateCcw className="h-4 w-4 mr-2" />Limpar filtros</Button></div>
    <div className="space-y-2"><Label htmlFor="smart-search">Pesquisar nome</Label><div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input id="smart-search" className="pl-9" value={rules.search} maxLength={200} placeholder="Nome, inglês ou japonês" onChange={e => change({ search: e.target.value })} /></div></div>
    <fieldset className="space-y-2"><legend className="text-sm font-medium">Status</legend><div className="flex flex-wrap gap-2">{Object.entries(SMART_STATUS_LABELS).map(([value, label]) => <Button key={value} size="sm" variant={rules.statuses.includes(value) ? 'default' : 'outline'} aria-pressed={rules.statuses.includes(value)} onClick={() => change({ statuses: toggle(rules.statuses, value) })}>{label}</Button>)}</div></fieldset>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="space-y-2"><Label htmlFor="smart-classification">Classificação</Label><Select value={rules.classification} onValueChange={v => change({ classification: v as SmartRules['classification'] })}><SelectTrigger id="smart-classification"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todas</SelectItem><SelectItem value="rated">Com classificação</SelectItem><SelectItem value="unrated">Sem classificação</SelectItem></SelectContent></Select></div>
      <div className="flex items-center gap-2 self-end min-h-10"><Checkbox id="smart-favorite" checked={rules.onlyFavorites} onCheckedChange={v => change({ onlyFavorites: v === true })} /><Label htmlFor="smart-favorite">Apenas favoritos</Label></div>
      <div className="space-y-2"><Label htmlFor="smart-min-rating">Sua nota mínima</Label><Input id="smart-min-rating" type="number" min={0} max={5} step={0.5} value={rules.minRating} onChange={e => change({ minRating: Number(e.target.value) })} /></div>
      <div className="space-y-2"><Label htmlFor="smart-max-rating">Sua nota máxima</Label><Input id="smart-max-rating" type="number" min={0} max={5} step={0.5} value={rules.maxRating} onChange={e => change({ maxRating: Number(e.target.value) })} /></div>
      <div className="space-y-2"><Label htmlFor="smart-remaining">Máximo de episódios restantes</Label><Input id="smart-remaining" type="number" min={1} max={10000} placeholder="Qualquer quantidade" value={rules.maxRemaining ?? ''} onChange={e => change({ maxRemaining: e.target.value === '' ? null : Number(e.target.value) })} /></div>
      <div className="space-y-2"><Label htmlFor="smart-view-mode">Agrupamento</Label><Select value={rules.viewMode} onValueChange={v => change({ viewMode: v as SmartRules['viewMode'] })}><SelectTrigger id="smart-view-mode"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="individual">Individual</SelectItem><SelectItem value="franchise">Por franquia</SelectItem></SelectContent></Select></div>
    </div>
    {rules.minRating > rules.maxRating && <p role="alert" className="text-sm text-destructive">A nota mínima não pode superar a máxima.</p>}
    <fieldset className="space-y-2"><legend className="text-sm font-medium">Formato</legend><div className="flex flex-wrap gap-2">{Object.entries(FORMATS).map(([value, label]) => <Button key={value} variant={rules.formats.includes(value) ? 'default' : 'outline'} size="sm" aria-pressed={rules.formats.includes(value)} onClick={() => change({ formats: toggle(rules.formats, value) })}>{label}</Button>)}</div></fieldset>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="space-y-2"><Label htmlFor="smart-genre">Adicionar gênero</Label><Select value="" onValueChange={g => change({ genres: toggle(rules.genres, g) })}><SelectTrigger id="smart-genre"><SelectValue placeholder="Escolher gênero" /></SelectTrigger><SelectContent>{options.genres.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent></Select><div className="flex flex-wrap gap-1">{rules.genres.map(g => <Button key={g} size="sm" variant="secondary" aria-label={`Remover gênero ${g}`} onClick={() => change({ genres: toggle(rules.genres, g) })}>{g} ×</Button>)}</div></div>
      <div className="space-y-2"><Label htmlFor="smart-year">Adicionar ano</Label><Select value="" onValueChange={v => { const y = Number(v); change({ years: rules.years.includes(y) ? rules.years.filter(n => n !== y) : [...rules.years, y] }); }}><SelectTrigger id="smart-year"><SelectValue placeholder="Escolher ano" /></SelectTrigger><SelectContent>{options.years.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent></Select><div className="flex flex-wrap gap-1">{rules.years.map(y => <Button key={y} size="sm" variant="secondary" aria-label={`Remover ano ${y}`} onClick={() => change({ years: rules.years.filter(n => n !== y) })}>{y} ×</Button>)}</div></div>
    </div>
    {rules.viewMode === 'franchise' && <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="space-y-2"><Label htmlFor="smart-franchise-criteria">Critério da franquia</Label><Select value={rules.franchiseCriteria ?? 'all'} onValueChange={v => change({ franchiseCriteria: v === 'all' ? null : v })}><SelectTrigger id="smart-franchise-criteria"><SelectValue /></SelectTrigger><SelectContent>{Object.entries({ all: 'Todas', completed: 'Coleção concluída', in_progress: 'Em andamento', multi_season: 'Mais de um título', nearly_complete: '75% a 99% de progresso', high_rated: 'Média pessoal 4+', abandoned: 'Pausada ou abandonada' }).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-2"><Label htmlFor="smart-franchise-size">Tamanho conhecido</Label><Select value={rules.franchiseSize ?? 'all'} onValueChange={v => change({ franchiseSize: v === 'all' ? null : v as SmartRules['franchiseSize'] })}><SelectTrigger id="smart-franchise-size"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Qualquer</SelectItem><SelectItem value="small">Menos de 25 episódios</SelectItem><SelectItem value="medium">25 a 49 episódios</SelectItem><SelectItem value="large">50+ episódios</SelectItem></SelectContent></Select></div>
    </div>}
    <div className="flex flex-wrap gap-1" aria-live="polite">{describeSmartRules(rules).map(s => <Badge key={s} variant="outline" className="whitespace-normal break-words">{s}</Badge>)}</div>
  </div>;
}
