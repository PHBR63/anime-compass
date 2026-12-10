# Listas inteligentes

## Entregas
- Seleção explícita: desmarcar todos mantém zero; mudanças de filtros removem apenas os selecionados que ficaram inelegíveis.
- Criação atômica e idempotente, com confirmação de integrantes e revisão para evitar alterações concorrentes.
- Pesquisa por título principal/inglês/japonês, nota pessoal, classificação, status, favoritos, gênero, ano, formato e episódios restantes.
- Modelos e regras centralizados em `src/lib/smartListLogic.ts`; os componentes antigos permanecem apenas como adaptadores de compatibilidade, sem duplicar modelos, e não controlam o criador.
- Franquias calculadas sobre toda a coleção, formato do catálogo prioritário, relações verificadas e ajustes privados.
- Sugestões separadas entre itens da coleção fora da seleção e títulos catalogados ainda não adicionados.
- Listas fixas preservadas; listas dinâmicas calculadas no banco sem cron ou navegador aberto.
- Regras/exceções privadas, prévia de edição/conversão, composição compartilhada para detalhes, cartões, perfis e exportação.

## Regras importantes
- Lista dinâmica não adiciona animes à Minha Lista automaticamente.
- Fixados ignoram filtros, mas não recuperam animes removidos, arquivados ou pertencentes a terceiros.
- Listas públicas mantêm a restrição atual de detalhes de entradas para pessoas autenticadas. Não foi aberto acesso anônimo às entradas ou aos perfis.
- Total desconhecido não satisfaz filtros por episódios restantes e não gera conclusão falsa de franquia.
- Agrupamento sugerido pelo nome não prova que uma franquia inteira foi concluída.
- Editar regras mostra entradas/saídas; alterações de integrantes desde a prévia exigem nova revisão.
- Mudanças de metadados/relações podem alterar futuros integrantes dinâmicos; a lista fixa continua inalterada.

## Fonte de relações
A função isolada `anime-relations` usa `https://api.tenrai.org/v1/anime/{mal_id}/relations`, sem credenciais externas. Só aceita lotes de até 10 IDs pertencentes à coleção autenticada, valida respostas e grava com cliente de serviço. Uma concessão global recuperável de 65 segundos limita chamadas simultâneas. Cache verificado dura 24 horas; falhas permitem tentar depois de um minuto. Nenhum importador/agendamento foi alterado.

A cobertura é parcial. O botão verifica os próximos títulos pendentes em pequenos lotes; vínculos sem animes no catálogo não produzem uma ficha inventada. Retentativas não apagam vínculos já conhecidos. MAL↔Kitsu não é usado como prova de sequência.

## Reversão
- `SMART_LIST_UPGRADES=false` desabilita a entrada de criação inteligente sem apagar listas existentes.
- `SMART_LIST_DYNAMIC_CREATION=false` impede criar novas dinâmicas; dinâmicas já criadas continuam legíveis e editáveis.
- Conversão para fixa é explícita, com prévia e preservação dos integrantes atuais.
- Não remover tabelas/colunas para reverter: alterações aditivas mantêm compatibilidade.

## Testes
- `bun test tests/smartListLogic.test.ts tests/animeRelations.test.ts`
- `tests/sql/smart-lists.sql`: executar somente em PostgreSQL isolado descartável. Cobre transação, rollback, duplicados, retentativa, seleção vazia, privacidade, IDs de terceiros, filtros, exceções, arquivados, conversão e prévia desatualizada.
- Jornada autenticada com conta exclusiva de teste e larguras 320/390/768/1280/1162, sem modificar a coleção do proprietário.
