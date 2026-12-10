import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Check, RefreshCw, Layers, Plus, Split, Pin, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AnimeDetailModal } from '@/components/anime/AnimeDetailModal';
import { LazyImage } from '@/components/ui/lazy-image';
import { useAnimeEntries } from '@/hooks/useAnimeEntries';
import { useEntriesCatalogMeta } from '@/hooks/useEntriesCatalogMeta';
import { previewSmartList, smartListError, useSaveSmartList, useSmartListConfig, useSmartRelations, useVerifySmartRelations, type SmartPreview } from '@/hooks/useSmartLists';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { CustomList } from '@/hooks/useCustomLists';
import type { AnimeEntry } from '@/lib/franchiseDetector';
import { DEFAULT_SMART_RULES, SMART_TEMPLATES, buildSmartGroups, describeSmartRules, membershipDiff, reconcileSmartSelection, remainingEpisodes, smartCandidates, type SmartRules } from '@/lib/smartListLogic';
import { SMART_LIST_DYNAMIC_CREATION } from '@/lib/smartListConfig';
import { SmartRulesForm } from './SmartRulesForm';
import { SmartEntrySelection } from './SmartEntrySelection';
import { toast } from 'sonner';

interface Props { onSuccess: () => void; onCancel: () => void; list?: CustomList; onBusyChange?: (busy: boolean) => void }
const STEPS = ['Modelo', 'Filtros', 'Seleção', 'Finalizar'];
/** Converte a prévia de criação/edição no mesmo conjunto de entradas usado pela seleção. */
function previewEntries(preview: SmartPreview): AnimeEntry[] {
  return preview.after.flatMap(e => 'anime_entry' in e ? e.anime_entry ? [e.anime_entry] : [] : [e]);
}
/** Cria ou edita listas em quatro etapas com seleção explícita e prévia autoritativa. */
export function SmartListBuilder({ onSuccess, onCancel, list, onBusyChange }: Props) {
  const [step, setStep] = useState(list ? 1 : 0);
  const [name, setName] = useState(list?.name ?? '');
  const [isPublic, setPublic] = useState(list?.is_public ?? false);
  const [mode, setMode] = useState<'fixed' | 'dynamic'>(list?.list_mode ?? 'fixed');
  const [rules, setRules] = useState<SmartRules>({ ...DEFAULT_SMART_RULES });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [pinned, setPinned] = useState<Set<string>>(new Set());
  const [preview, setPreview] = useState<SmartPreview | null>(null);
  const [reviewEntries, setReviewEntries] = useState<AnimeEntry[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [openedAnime, setOpenedAnime] = useState<number | null>(null);
  const [mergeTarget, setMergeTarget] = useState('');
  const operation = useRef(crypto.randomUUID());
  const selectionStarted = useRef(false);
  const configLoaded = useRef(false);
  const { data: rawEntries = [], isLoading, isError } = useAnimeEntries();
  const entries = rawEntries as AnimeEntry[];
  const ids = useMemo(() => entries.map(e => e.mal_id), [rawEntries]);
  const metadata = useEntriesCatalogMeta(ids);
  const relations = useSmartRelations();
  const verify = useVerifySmartRelations();
  const config = useSmartListConfig(list?.id);
  const save = useSaveSmartList();
  const busy = save.isPending || reviewing;
  const checks = useQuery({ queryKey: ['smart-relation-checks', ids], enabled: ids.length > 0, queryFn: async () => {
    const result: { mal_id: number; result: string; checked_at: string }[] = [];
    for (let i = 0; i < ids.length; i += 500) { const { data, error } = await supabase.from('anime_relation_checks').select('mal_id,result,checked_at').in('mal_id', ids.slice(i, i + 500)); if (error) throw error; result.push(...(data ?? [])); }
    return result;
  } });
  useEffect(() => { onBusyChange?.(busy); return () => onBusyChange?.(false); }, [busy, onBusyChange]);
  useEffect(() => {
    if (!list || config.isLoading || configLoaded.current) return;
    configLoaded.current = true;
    if (config.data) { setRules(config.data.rules as unknown as SmartRules); setExcluded(new Set(config.data.exclusions)); setPinned(new Set(config.data.pinned)); }
  }, [list, config.isLoading, config.data]);
  const groups = useMemo(() => buildSmartGroups(entries, relations.data ?? [], rules.groupOverrides), [rawEntries, relations.data, rules.groupOverrides]);
  const candidates = useMemo(() => smartCandidates(entries, metadata.metaMap, rules, relations.data ?? []), [rawEntries, metadata.metaMap, rules, relations.data]);
  const effective = useMemo(() => mode === 'dynamic' ? new Set([...candidates.filter(e => !excluded.has(e.id)).map(e => e.id), ...entries.filter(e => pinned.has(e.id) && !e.is_archived).map(e => e.id)]) : selected, [mode, candidates, excluded, pinned, rawEntries, selected]);
  const dataReady = !isLoading && !metadata.isLoading && !relations.isLoading && !isError && !metadata.isError && !relations.isError && (!list || !config.isLoading && !config.isError);
  // Inicialização explícita ocorre uma vez; filtros seguintes não selecionam resultados novos.
  useEffect(() => { if (step === 2 && dataReady && !selectionStarted.current) { selectionStarted.current = true; setSelected(new Set(candidates.map(e => e.id))); } }, [step, dataReady, candidates]);
  useEffect(() => {
    if (!selectionStarted.current || !dataReady || mode !== 'fixed') return;
    const next = reconcileSmartSelection(selected, candidates);
    if (!next.removed.length) return;
    setSelected(next.kept);
    const names = entries.filter(e => next.removed.includes(e.id)).map(e => e.title);
    toast.info(`${next.removed.length} anime(s) saíram do filtro e foram desmarcados`, { description: names.slice(0, 3).join(', ') + (names.length > 3 ? ` e mais ${names.length - 3}` : '') });
  }, [candidates, dataReady, mode, selected, rawEntries]);
  const changeRules = useCallback((r: SmartRules) => { setRules(r); setPreview(null); setConfirmEmpty(false); }, []);
  const toggle = (id: string) => {
    if (mode === 'dynamic') { setExcluded(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; }); if (pinned.has(id)) setPinned(prev => { const next = new Set(prev); next.delete(id); return next; }); }
    else setSelected(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; });
  };
  const pin = (id: string) => { setPinned(prev => { const next = new Set(prev); next.has(id) ? next.delete(id) : next.add(id); return next; }); setExcluded(prev => { const next = new Set(prev); next.delete(id); return next; }); };
  const setAll = (all: boolean) => { if (mode === 'dynamic') { setExcluded(all ? new Set() : new Set(candidates.map(e => e.id))); if (!all) setPinned(new Set()); } else setSelected(all ? new Set(candidates.map(e => e.id)) : new Set()); };
  const verifyIds = entries.filter(e => !e.is_archived && !checks.data?.some(c => c.mal_id === e.mal_id && c.result !== 'unavailable' && Date.now() - Date.parse(c.checked_at) < 86400000)).map(e => e.mal_id);
  const localMissing = groups.filter(g => g.entries.some(e => effective.has(e.id))).flatMap(g => g.entries.filter(e => !effective.has(e.id)));
  const relatedIds = new Set((relations.data ?? []).filter(r => entries.some(e => e.mal_id === r.mal_id && effective.has(e.id)) || entries.some(e => e.mal_id === r.related_mal_id && effective.has(e.id))).flatMap(r => [r.mal_id, r.related_mal_id]).filter(id => !ids.includes(id)));
  const suggested = useQuery({ queryKey: ['smart-list-suggestions', [...relatedIds].sort()], enabled: step === 2 && relatedIds.size > 0, queryFn: async () => {
    const { data, error } = await supabase.from('anime_catalog').select('mal_id,title,image_url,local_image_url').in('mal_id', [...relatedIds].slice(0, 100)); if (error) throw error; return data ?? [];
  } });
  /** Obtém a prévia do servidor antes da confirmação; nenhuma edição ocorre nesta etapa. */
  const review = async () => {
    if (busy || !name.trim() || !dataReady || rules.minRating > rules.maxRating) return;
    if (mode === 'fixed' && !list && !selected.size) return;
    setReviewing(true);
    try {
      const result = await previewSmartList(list?.id, mode, rules, [...excluded], [...pinned]);
      setPreview(result);
      setReviewEntries(mode === 'fixed' && !list ? candidates.filter(e => selected.has(e.id)) : previewEntries(result));
      setStep(3);
    } catch (error) { toast.error(smartListError(error)); } finally { setReviewing(false); }
  };
  /** Envia a mesma operação em retentativas e só fecha a janela depois da gravação integral. */
  const submit = async () => {
    if (busy || !preview || !name.trim() || !reviewEntries.length && !(mode === 'dynamic' && confirmEmpty) && !list) return;
    try { await save.mutateAsync({ operationId: operation.current, name, isPublic, mode, rules, entryIds: reviewEntries.map(e => e.id), exclusions: [...excluded], pinned: [...pinned], listId: list?.id, revision: preview.revision, confirmEmpty, expectedBefore: preview.before.map(e => e.anime_entry_id), expectedAfter: reviewEntries.map(e => e.id) }); onSuccess(); } catch { /* O erro preserva a seleção e já é comunicado pelo hook. */ }
  };
  const selectedGroupKeys = groups.filter(g => g.entries.some(e => effective.has(e.id))).map(g => g.key);
  const totals = { watched: reviewEntries.reduce((n, e) => n + (e.episodes_watched ?? 0), 0), remaining: reviewEntries.reduce((n, e) => n + (remainingEpisodes(e) ?? 0), 0), unknown: reviewEntries.filter(e => remainingEpisodes(e) === null).length };
  const rated = reviewEntries.filter(e => Number(e.rating) > 0);
  const diff = preview ? membershipDiff(preview.before.map(e => e.anime_entry_id), reviewEntries.map(e => e.id)) : null;
  const allSelected = candidates.length > 0 && candidates.every(e => effective.has(e.id));
  const noneSelected = !candidates.some(e => effective.has(e.id));
  return <div className="flex flex-col h-full min-h-0 min-w-0">
    <nav aria-label="Etapas da lista" className="grid grid-cols-4 gap-1 pb-3 shrink-0">{STEPS.map((label, i) => <Button key={label} size="sm" variant={step === i ? 'default' : 'ghost'} aria-current={step === i ? 'step' : undefined} aria-label={`${i + 1}. ${label}`} disabled={busy || i > step || !!list && i === 0} onClick={() => setStep(i)} className="px-1 gap-1 min-w-0"><span>{i < step ? <Check className="h-4 w-4" /> : i + 1}</span><span className="hidden sm:inline">{label}</span></Button>)}</nav>
    <div className="flex-1 min-h-0 overflow-y-auto pr-1 pb-4 space-y-4">
      {step === 0 && <><Button variant="outline" className="w-full" onClick={() => setStep(1)}><Plus className="h-4 w-4 mr-2" />Criar do zero</Button><div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{SMART_TEMPLATES.map(t => <Button key={t.id} variant="outline" className="h-auto min-h-20 whitespace-normal text-left justify-start p-3" onClick={() => { setName(t.name); changeRules({ ...DEFAULT_SMART_RULES, ...t.rules }); setStep(1); }}><span className="min-w-0"><span className="font-medium block">{t.name}</span><span className="block text-xs text-muted-foreground font-normal mt-1">{t.description}</span></span></Button>)}</div></>}
      {step === 1 && <>
        <div className="space-y-2"><Label htmlFor="smart-name">Nome da lista</Label><Input id="smart-name" maxLength={50} value={name} onChange={e => setName(e.target.value)} placeholder="Nome da lista" /></div>
        <div className="space-y-2"><Label htmlFor="smart-list-mode">Tipo de lista</Label><Select value={mode} onValueChange={v => { setMode(v as 'fixed' | 'dynamic'); setPreview(null); }}><SelectTrigger id="smart-list-mode"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="fixed">Fixa</SelectItem>{(SMART_LIST_DYNAMIC_CREATION || list?.list_mode === 'dynamic') && <SelectItem value="dynamic">Dinâmica</SelectItem>}</SelectContent></Select></div>
        {!dataReady && !isError && !metadata.isError && !relations.isError && <div role="status" className="space-y-2"><p className="text-sm text-muted-foreground">Carregando sua coleção e os metadados…</p><Skeleton className="h-16" /></div>}
        {(isError || metadata.isError || relations.isError || config.isError) && <div role="alert" className="text-sm text-destructive">Não foi possível carregar todos os dados. <Button variant="outline" size="sm" onClick={() => window.location.reload()}>Tentar novamente</Button></div>}
        <SmartRulesForm rules={rules} onChange={changeRules} options={metadata.options} total={dataReady ? candidates.length : undefined} />
      </>}
      {step === 2 && <>
        <div className="flex flex-wrap justify-between items-center gap-2"><div className="flex items-center gap-2"><Checkbox aria-label="Selecionar todos os resultados" checked={allSelected ? true : noneSelected ? false : 'indeterminate'} onCheckedChange={v => setAll(v === true)} /><span className="text-sm" aria-live="polite">{effective.size} selecionados · {candidates.length} resultados</span></div><Button variant="ghost" size="sm" onClick={() => setAll(false)}>Desmarcar todos</Button></div>
        <SmartEntrySelection entries={candidates} selected={effective} pinned={pinned} dynamic={mode === 'dynamic'} onToggle={toggle} onPin={pin} onOpen={setOpenedAnime} />
        {mode === 'dynamic' && <div className="space-y-2"><Label htmlFor="smart-pin-entry">Fixar anime da coleção</Label><Select value="" onValueChange={pin}><SelectTrigger id="smart-pin-entry"><SelectValue placeholder="Escolher anime, mesmo fora dos filtros" /></SelectTrigger><SelectContent>{entries.filter(e => !e.is_archived).map(e => <SelectItem key={e.id} value={e.id}>{e.title}</SelectItem>)}</SelectContent></Select></div>}
        {mode === 'dynamic' && pinned.size > 0 && <div className="space-y-1"><h3 className="text-sm font-medium">Fixados ({pinned.size})</h3>{entries.filter(e => pinned.has(e.id)).map(e => <Button key={e.id} size="sm" variant="secondary" className="h-auto whitespace-normal" onClick={() => pin(e.id)}><Pin className="h-3 w-3 mr-1 shrink-0" />{e.title} ×</Button>)}</div>}
        {rules.viewMode === 'franchise' && <div className="space-y-2"><h3 className="text-sm font-medium">Franquias da coleção</h3>{groups.filter(g => g.entries.some(e => candidates.some(c => c.id === e.id))).map(g => { const eligible = g.entries.filter(e => candidates.some(c => c.id === e.id)); const count = eligible.filter(e => effective.has(e.id)).length; return <div key={g.key} className="flex gap-2 items-center border-b py-2 min-w-0"><Checkbox aria-label={`Selecionar franquia ${g.name}`} checked={count === eligible.length ? true : count ? 'indeterminate' : false} onCheckedChange={v => { const chosen = v === true; if (mode === 'dynamic') setExcluded(prev => { const next = new Set(prev); eligible.forEach(e => chosen ? next.delete(e.id) : next.add(e.id)); return next; }); else setSelected(prev => { const next = new Set(prev); eligible.forEach(e => chosen ? next.add(e.id) : next.delete(e.id)); return next; }); }} /><div className="flex-1 min-w-0"><p className="text-sm break-words">{g.name}</p><p className="text-xs text-muted-foreground">{g.completed}/{g.entries.length} concluídos · {g.progress === null ? 'Total desconhecido' : `${g.progress}%`} · {g.verified ? 'Relações verificadas' : 'Agrupamento sugerido'}</p></div><Button variant="ghost" size="icon" title="Separar títulos" aria-label={`Separar títulos de ${g.name}`} onClick={() => changeRules({ ...rules, groupOverrides: { ...rules.groupOverrides, ...Object.fromEntries(g.entries.map(e => [String(e.mal_id), `private:${e.mal_id}`])) } })}><Split className="h-4 w-4" /></Button></div>; })}
          <div className="flex gap-2 min-w-0"><Select value={mergeTarget} onValueChange={setMergeTarget}><SelectTrigger aria-label="Franquia de destino" className="min-w-0 flex-1"><SelectValue placeholder="Unir selecionados à franquia" /></SelectTrigger><SelectContent>{groups.map(g => <SelectItem key={g.key} value={g.key}>{g.name}</SelectItem>)}</SelectContent></Select><Button variant="outline" size="icon" aria-label="Unir franquias selecionadas" title="Unir franquias" disabled={!mergeTarget || !selectedGroupKeys.length} onClick={() => changeRules({ ...rules, groupOverrides: { ...rules.groupOverrides, ...Object.fromEntries(groups.filter(g => selectedGroupKeys.includes(g.key)).flatMap(g => g.entries.map(e => [String(e.mal_id), mergeTarget]))) } })}><Layers className="h-4 w-4" /></Button></div>
        </div>}
        <div className="flex flex-wrap gap-2 items-center"><Button variant="outline" size="sm" disabled={verify.isPending || checks.isLoading || !verifyIds.length} onClick={() => verify.mutate(verifyIds.slice(0, 10))}><RefreshCw className={`h-4 w-4 mr-2 ${verify.isPending ? 'animate-spin' : ''}`} />{verify.isPending ? 'Verificando…' : 'Verificar relações'}</Button><span className="text-xs text-muted-foreground">{checks.data?.filter(c => c.result === 'verified').length ?? 0} títulos verificados · {verifyIds.length} a verificar</span></div>
        <section className="space-y-2"><h3 className="text-sm font-medium">Na sua coleção, fora da seleção ({localMissing.length})</h3>{localMissing.slice(0, 20).map(e => <div key={e.id} className="flex gap-2 items-center min-w-0"><span className="text-sm flex-1 min-w-0 break-words">{e.title}</span><Button size="sm" variant="outline" disabled={!candidates.some(c => c.id === e.id)} onClick={() => toggle(e.id)}>{candidates.some(c => c.id === e.id) ? 'Incluir' : 'Fora dos filtros'}</Button></div>)}</section>
        <section className="space-y-2"><h3 className="text-sm font-medium">Ainda não está na sua coleção</h3>{suggested.isLoading ? <Skeleton className="h-16" /> : suggested.isError ? <p role="alert" className="text-sm text-destructive">Não foi possível buscar os títulos sugeridos.</p> : suggested.data?.length ? suggested.data.map(e => <div key={e.mal_id} className="flex items-center gap-2"><LazyImage src={e.image_url ?? '/placeholder.svg'} localSrc={e.local_image_url ?? undefined} alt="" containerClassName="w-8 h-12 rounded shrink-0" className="w-full h-full object-cover" /><span className="text-sm flex-1 min-w-0 break-words">{e.title}<span className="block text-xs text-muted-foreground">Relação verificada na fonte</span></span><Button size="sm" variant="outline" onClick={() => setOpenedAnime(e.mal_id)}>Detalhes</Button></div>) : <p className="text-xs text-muted-foreground">{checks.data?.some(c => c.result === 'unavailable') ? 'A fonte não respondeu para alguns títulos. Tente verificar novamente.' : 'Nenhum título adicional encontrado nas relações verificadas. Cobertura pode ser parcial.'}</p>}</section>
      </>}
      {step === 3 && <>
        <h3 className="text-lg font-semibold break-words">{name}</h3><Badge variant="outline">{mode === 'dynamic' ? 'Dinâmica' : 'Fixa'}</Badge>
        <p className="text-sm" aria-live="polite">{reviewEntries.length} animes · {totals.watched} episódios assistidos · {totals.remaining} restantes conhecidos · média {rated.length ? (rated.reduce((n, e) => n + Number(e.rating), 0) / rated.length).toFixed(1) : '—'}</p>
        {!!totals.unknown && <p className="text-xs text-muted-foreground">{totals.unknown} anime(s) com total de episódios desconhecido.</p>}
        <div className="flex flex-wrap gap-1">{describeSmartRules(rules).map(s => <Badge key={s} variant="secondary" className="whitespace-normal break-words">{s}</Badge>)}</div>
        {list && diff && <div role="status" className="space-y-2 border-y py-3"><p className="font-medium text-sm">Prévia da atualização: {diff.added.length} entram · {diff.removed.length} saem · {diff.kept.length} permanecem</p>{diff.added.length > 0 && <p className="text-xs">Entram: {reviewEntries.filter(e => diff.added.includes(e.id)).map(e => e.title).join(', ')}</p>}{diff.removed.length > 0 && <p className="text-xs">Saem: {preview?.before.filter(e => diff.removed.includes(e.anime_entry_id)).map(e => e.anime_entry?.title ?? 'Anime removido').join(', ')}</p>}</div>}
        <div className="flex items-center justify-between gap-2"><Label htmlFor="smart-public">Lista pública</Label><Switch id="smart-public" checked={isPublic} onCheckedChange={setPublic} disabled={busy} /></div>
        {!reviewEntries.length && mode === 'dynamic' && !list && <div className="flex items-center gap-2"><Checkbox id="smart-confirm-empty" checked={confirmEmpty} onCheckedChange={v => setConfirmEmpty(v === true)} /><Label htmlFor="smart-confirm-empty">Criar lista dinâmica mesmo sem resultados atuais</Label></div>}
        <ol className="space-y-2">{reviewEntries.map(e => <li key={e.id} className="text-sm flex items-center gap-2"><LazyImage src={e.image_url ?? '/placeholder.svg'} alt="" containerClassName="w-7 h-10 rounded shrink-0" className="w-full h-full object-cover" /><span className="break-words">{e.title}</span></li>)}</ol>
      </>}
    </div>
    <footer className="flex justify-between gap-2 border-t pt-3 shrink-0">
      <Button variant="outline" size="sm" disabled={busy} onClick={() => step === 0 || list && step === 1 ? onCancel() : setStep(step - 1)}><ChevronLeft className="h-4 w-4 mr-1" />{step === 0 || list && step === 1 ? 'Cancelar' : 'Voltar'}</Button>
      {step < 3 ? <Button size="sm" disabled={busy || step > 0 && (!name.trim() || !dataReady || rules.minRating > rules.maxRating) || step === 2 && mode === 'fixed' && !list && !effective.size} onClick={() => step === 2 ? review() : setStep(step + 1)}>{reviewing ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}{reviewing ? 'Preparando…' : 'Próximo'}<ChevronRight className="h-4 w-4 ml-1" /></Button> : <Button size="sm" disabled={busy || !preview || !reviewEntries.length && !(mode === 'dynamic' && confirmEmpty) && !list} onClick={submit}>{save.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}{save.isPending ? `Salvando ${reviewEntries.length} animes…` : list ? 'Confirmar alterações' : 'Criar lista'}</Button>}
    </footer>
    {openedAnime !== null && <AnimeDetailModal open malId={openedAnime} onOpenChange={open => { if (!open) setOpenedAnime(null); }} />}
  </div>;
}
