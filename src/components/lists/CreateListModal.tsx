import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { ResponsiveModal } from '@/components/ui/responsive-modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SMART_LIST_UPGRADES } from '@/lib/smartListConfig';
import { SmartListBuilder } from './SmartListBuilder';
import { useCreateList } from '@/hooks/useCustomLists';
interface Props { open: boolean; onOpenChange: (open: boolean) => void }
/** Cria listas manuais ou inteligentes mantendo um único corpo rolável e fechamento seguro. */
export function CreateListModal({ open, onOpenChange }: Props) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setPublic] = useState(false);
  const [tab, setTab] = useState('manual');
  const [busy, setBusy] = useState(false);
  const create = useCreateList();
  const close = (value: boolean) => { if (!value && (busy || create.isPending)) return; if (!value) { setName(''); setDescription(''); setPublic(false); setTab('manual'); } onOpenChange(value); };
  const success = () => { setName(''); setDescription(''); setPublic(false); setTab('manual'); onOpenChange(false); };
  return <ResponsiveModal open={open} onOpenChange={close} title="Criar nova lista" size="2xl" scrollable={false} contentClassName="flex flex-col min-h-0 pb-4">
    <Tabs value={tab} onValueChange={setTab} className="shrink-0 pb-3"><TabsList className="grid grid-cols-2 w-full"><TabsTrigger value="manual" disabled={busy}>Manual</TabsTrigger><TabsTrigger value="smart" disabled={create.isPending || busy || !SMART_LIST_UPGRADES}><Sparkles className="h-4 w-4 mr-1" />Inteligente</TabsTrigger></TabsList></Tabs>
    {tab === 'smart' && open ? <SmartListBuilder onBusyChange={setBusy} onSuccess={success} onCancel={() => close(false)} /> : <>
      <div className="flex-1 overflow-y-auto min-h-0 space-y-4 pb-4">
        <div className="space-y-2"><Label htmlFor="manual-list-name">Nome da lista</Label><Input id="manual-list-name" value={name} maxLength={50} onChange={e => setName(e.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor="manual-list-description">Descrição</Label><Textarea id="manual-list-description" value={description} maxLength={300} onChange={e => setDescription(e.target.value)} /></div>
        <div className="flex items-center justify-between gap-2"><Label htmlFor="manual-list-public">Lista pública</Label><Switch id="manual-list-public" checked={isPublic} onCheckedChange={setPublic} /></div>
      </div>
      <footer className="flex justify-end gap-2 border-t pt-3 shrink-0"><Button variant="outline" disabled={create.isPending} onClick={() => close(false)}>Cancelar</Button><Button disabled={!name.trim() || create.isPending} onClick={() => create.mutate({ name: name.trim(), description, is_public: isPublic }, { onSuccess: success })}>{create.isPending ? 'Salvando…' : 'Criar lista'}</Button></footer>
    </>}
  </ResponsiveModal>;
}
