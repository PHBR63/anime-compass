import { useMemo } from 'react';
import { 
  Trophy, Tv, Film, Clock, Star, Sparkles, 
  Pause, Target, CalendarClock, Ban, Play, Zap
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { motion, type Variants } from 'framer-motion';

/**
 * Variantes de animação para os cards de template
 */
const containerVariants: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.05,
      delayChildren: 0.1,
    },
  },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 10, scale: 0.95 },
  visible: { 
    opacity: 1, 
    y: 0, 
    scale: 1,
    transition: {
      type: 'spring',
      stiffness: 300,
      damping: 24,
    },
  },
};

// Mantém o contrato antigo sem duplicar critérios ou nomes de modelos.
import { SMART_LIST_TEMPLATES, type SmartListTemplate } from '../SmartListTemplates';
export { SMART_LIST_TEMPLATES, type SmartListTemplate } from '../SmartListTemplates';

const CATEGORY_LABELS: Record<SmartListTemplate['category'], string> = {
  franchise: '📦 Franquias',
  status: '📊 Por Status',
  rating: '⭐ Avaliações',
  special: '✨ Especiais',
};

interface StepModelProps {
  onSelectTemplate: (template: SmartListTemplate) => void;
  onSkip: () => void;
  selectedTemplateId?: string;
}

/**
 * Etapa 1: Seleção de modelo/template
 * Cards maiores e mais espaçosos para fácil seleção
 */
export function StepModel({ onSelectTemplate, onSkip, selectedTemplateId }: StepModelProps) {
  // Agrupa templates por categoria
  const groupedTemplates = useMemo(() => {
    const groups: Record<SmartListTemplate['category'], SmartListTemplate[]> = {
      franchise: [],
      status: [],
      rating: [],
      special: [],
    };
    
    SMART_LIST_TEMPLATES.forEach(t => {
      groups[t.category].push(t);
    });
    
    return groups;
  }, []);

  return (
    <motion.div 
      className="space-y-4 pb-4"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* Header */}
      <motion.div className="text-center space-y-1" variants={itemVariants}>
        <h3 className="font-medium">Escolha um modelo para começar</h3>
        <p className="text-sm text-muted-foreground">
          Selecione um template ou crie do zero
        </p>
      </motion.div>

      {/* Botão criar do zero */}
      <motion.div variants={itemVariants}>
        <Button
          variant="outline"
          className="w-full h-14 gap-3 text-left justify-start border-dashed hover:border-primary hover:bg-primary/5 transition-all duration-200"
          onClick={onSkip}
        >
          <Zap className="h-5 w-5 text-primary" />
          <div>
            <span className="font-medium block">Criar do Zero</span>
            <span className="text-xs text-muted-foreground">Configure manualmente os filtros</span>
          </div>
        </Button>
      </motion.div>

      {/* Grid de templates por categoria */}
      <div className="space-y-4">
        {(Object.keys(groupedTemplates) as SmartListTemplate['category'][]).map((category) => (
          <motion.div 
            key={category} 
            className="space-y-2"
            variants={itemVariants}
          >
            <h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              {CATEGORY_LABELS[category]}
            </h4>
            <motion.div 
              className="grid grid-cols-1 sm:grid-cols-2 gap-2"
              variants={containerVariants}
            >
              {groupedTemplates[category].map((template) => (
                <motion.div
                  key={template.id}
                  variants={itemVariants}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                >
                  <Button
                    variant="outline"
                    className={cn(
                      "w-full h-auto py-3 px-3 flex items-start gap-3 text-left justify-start transition-all duration-200",
                      selectedTemplateId === template.id 
                        ? "border-primary bg-primary/10 ring-1 ring-primary/30 shadow-sm" 
                        : "hover:border-primary/50 hover:bg-secondary/50"
                    )}
                    onClick={() => onSelectTemplate(template)}
                  >
                    <div className="flex-shrink-0 p-2 rounded-lg bg-secondary/50 transition-colors duration-200">
                      {template.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="font-medium block text-sm">{template.name}</span>
                      <span className="text-xs text-muted-foreground line-clamp-2">
                        {template.description}
                      </span>
                    </div>
                  </Button>
                </motion.div>
              ))}
            </motion.div>
          </motion.div>
        ))}
      </div>
    </motion.div>
  );
}
