import { Star, StarOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import type { ContagemClassificacao, OpcaoClassificacao } from '@/lib/myListLogic';

interface ClassificacaoFilterProps {
  /** Opção atual do filtro rápido ('todas' significa nenhum filtro aplicado). */
  value: OpcaoClassificacao;
  onChange: (value: OpcaoClassificacao) => void;
  /** Quantos animes da lista têm e não têm classificação. */
  counts: ContagemClassificacao;
}

/** Rótulos e ícones de cada opção do filtro rápido de classificação. */
const OPCOES = [
  { value: 'com', rotulo: 'Com classificação', icone: Star },
  { value: 'sem', rotulo: 'Sem classificação', icone: StarOff },
] as const;

/**
 * Filtro rápido por classificação da Minha Lista.
 * Mostra só os animes com estrelas ou só os sem nenhuma nota.
 * Clicar de novo no chip ativo desliga o filtro.
 */
export function ClassificacaoFilter({ value, onChange, counts }: ClassificacaoFilterProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
      <span className="text-xs text-muted-foreground">Classificação:</span>
      {OPCOES.map(({ value: opcao, rotulo, icone: Icone }) => {
        const ativo = value === opcao;
        const total = opcao === 'com' ? counts.com : counts.sem;
        return (
          <Button
            key={opcao}
            type="button"
            variant={ativo ? 'default' : 'ghost'}
            size="sm"
            aria-pressed={ativo}
            onClick={() => onChange(ativo ? 'todas' : opcao)}
            className={cn(
              'rounded-full transition-all h-8 md:h-9 px-3 md:px-4 text-xs md:text-sm touch-manipulation',
              ativo && 'glow-primary'
            )}
          >
            <Icone className={cn('h-3.5 w-3.5 mr-1.5', opcao === 'com' && 'fill-current')} />
            {rotulo}
            <span className={cn(
              'ml-1.5 md:ml-2 px-1 md:px-1.5 py-0.5 text-[10px] md:text-xs rounded-full',
              ativo ? 'bg-primary-foreground/20' : 'bg-secondary'
            )}>
              {total}
            </span>
          </Button>
        );
      })}
    </div>
  );
}
