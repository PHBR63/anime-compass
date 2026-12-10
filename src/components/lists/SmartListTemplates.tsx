import { SMART_TEMPLATES } from '@/lib/smartListLogic';
import { 
  Trophy, Tv, Film, Clock, Star, Sparkles, 
  Pause, Target, CalendarClock, Ban, Play
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ScrollArea, ScrollBar } from '@/components/ui/scroll-area';

export interface SmartListTemplate {
  id: string;
  name: string;
  description: string;
  icon: React.ReactNode;
  criteria: {
    statuses?: string[];
    minRating?: number;
    maxRating?: number;
    onlyFavorites?: boolean;
    franchiseMode?: 'individual' | 'franchise';
    franchiseCriteria?: 'completed' | 'in_progress' | 'multi_season' | 'high_rated' | 'nearly_complete' | 'abandoned';
    animeTypes?: ('main' | 'season' | 'movie' | 'special')[];
    /** Filtro por tamanho de franquia */
    franchiseSize?: 'small' | 'medium' | 'large';
  };
  /** Categoria do template para agrupamento */
  category: 'franchise' | 'status' | 'rating' | 'special';
}

/**
 * Templates pré-configurados para listas inteligentes
 * Organizados por categorias para melhor UX
 */
/** Adaptador de compatibilidade: os critérios são definidos somente na biblioteca compartilhada. */
export const SMART_LIST_TEMPLATES: SmartListTemplate[] = SMART_TEMPLATES.map(t => ({
  id: t.id, name: t.name, description: t.description,
  icon: <Sparkles className="h-4 w-4 text-primary" />,
  category: t.rules.viewMode === 'franchise' ? 'franchise' : t.rules.statuses?.length ? 'status' : t.rules.minRating || t.rules.classification ? 'rating' : 'special',
  criteria: { ...t.rules, franchiseMode: t.rules.viewMode, statuses: t.rules.statuses,
    onlyFavorites: t.rules.onlyFavorites, franchiseCriteria: t.rules.franchiseCriteria ?? undefined,
    franchiseSize: t.rules.franchiseSize ?? undefined,
    animeTypes: t.rules.formats?.includes('Movie') ? ['movie'] : undefined,
  } as SmartListTemplate['criteria'],
}));

/**
 * Obtém templates por categoria
 */
export function getTemplatesByCategory(category: SmartListTemplate['category']): SmartListTemplate[] {
  return SMART_LIST_TEMPLATES.filter(t => t.category === category);
}

/**
 * Labels para categorias de templates
 */
export const CATEGORY_LABELS: Record<SmartListTemplate['category'], string> = {
  franchise: 'Franquias',
  status: 'Por Status',
  rating: 'Avaliações',
  special: 'Especiais',
};

interface SmartListTemplatesProps {
  onSelectTemplate: (template: SmartListTemplate) => void;
  selectedTemplateId?: string;
  /** Mostra templates em layout compacto */
  compact?: boolean;
}

/**
 * Componente para exibir e selecionar templates de listas inteligentes
 * Com scroll horizontal e categorização
 */
export function SmartListTemplates({ 
  onSelectTemplate, 
  selectedTemplateId,
  compact = false,
}: SmartListTemplatesProps) {
  // Agrupa templates por categoria para exibição
  const categories: SmartListTemplate['category'][] = ['franchise', 'status', 'rating', 'special'];
  
  if (compact) {
    // Versão compacta: scroll horizontal
    return (
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">Templates Rápidos</p>
        <ScrollArea className="w-full whitespace-nowrap">
          <div className="flex gap-2 pb-2">
            {SMART_LIST_TEMPLATES.map((template) => (
              <Button
                key={template.id}
                variant="outline"
                size="sm"
                className={cn(
                  "h-8 px-3 gap-1.5 flex-shrink-0",
                  selectedTemplateId === template.id && "border-primary bg-primary/10"
                )}
                onClick={() => onSelectTemplate(template)}
              >
                {template.icon}
                <span className="text-xs">{template.name}</span>
              </Button>
            ))}
          </div>
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
      </div>
    );
  }

  // Versão completa: grid com categorias
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground font-medium">Templates Rápidos</p>
      
      {categories.map((category) => {
        const templates = getTemplatesByCategory(category);
        if (templates.length === 0) return null;
        
        return (
          <div key={category} className="space-y-1.5">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider">
              {CATEGORY_LABELS[category]}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {templates.map((template) => (
                <Button
                  key={template.id}
                  variant="outline"
                  size="sm"
                  className={cn(
                    "h-auto py-1.5 px-2 flex items-center gap-2 justify-start text-left",
                    selectedTemplateId === template.id && "border-primary bg-primary/10"
                  )}
                  onClick={() => onSelectTemplate(template)}
                >
                  <div className="flex-shrink-0">{template.icon}</div>
                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-medium block truncate">{template.name}</span>
                    <span className="text-[10px] text-muted-foreground block truncate">
                      {template.description}
                    </span>
                  </div>
                </Button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
