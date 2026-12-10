import { useState } from 'react';
import { ResponsiveModal } from '@/components/ui/responsive-modal';
import { SmartListBuilder } from './SmartListBuilder';
import type { CustomList } from '@/hooks/useCustomLists';
interface Props { list: CustomList; open: boolean; onOpenChange: (open: boolean) => void }
/** Edita regras e conversões com prévia sem fechar durante a gravação. */
export function SmartListEditModal({ list, open, onOpenChange }: Props) {
  const [busy, setBusy] = useState(false);
  return <ResponsiveModal open={open} onOpenChange={v => { if (!busy) onOpenChange(v); }} title="Regras da lista" size="2xl" scrollable={false} contentClassName="flex flex-col min-h-0 pb-4">
    {open && <SmartListBuilder key={list.id} list={list} onBusyChange={setBusy} onSuccess={() => onOpenChange(false)} onCancel={() => onOpenChange(false)} />}
  </ResponsiveModal>;
}
