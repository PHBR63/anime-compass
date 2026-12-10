# Upgrades completos das listas inteligentes

## Objetivo
Tornar a criação de listas confiável e rápida, melhorar franquias e sugestões, ampliar filtros e oferecer listas dinâmicas sem alterar as listas atuais automaticamente.

## Preservação e decisões padrão
- Listas existentes continuam **fixas**, com os mesmos integrantes, ordem, privacidade e compartilhamento.
- Lista dinâmica será uma escolha explícita. Converter uma lista existente exige prévia dos integrantes e confirmação do dono.
- Remover um integrante de uma lista nunca remove o anime da Minha Lista.
- Não alterar importações Jikan/Kitsu, agendamentos, checkpoints, textos editoriais ou traduções.
- Utilizar somente o backend já conectado e fontes públicas gratuitas; sem novos serviços, credenciais ou IA externa.
- Manter a criação em quatro etapas: **Modelo → Filtros → Seleção → Finalizar**, com controles utilizáveis por toque e teclado.

## 1. Seleção correta e previsível
- Eliminar a interpretação atual de seleção vazia como “incluir todos”.
- Ao entrar na seleção pela primeira vez, selecionar explicitamente os resultados; depois, permitir selecionar todos, alguns ou nenhum.
- “Desmarcar todos” deixa zero selecionados e bloqueia a criação de uma lista fixa.
- Ao mudar filtros, manter apenas selecionados ainda elegíveis e informar os nomes que saíram; novos resultados não são selecionados silenciosamente.
- Alterar somente o nome da lista não modifica a seleção.
- Checkboxes individuais e de franquia com estado parcial, contadores coerentes e ações acessíveis.
- Validar etapas também na navegação direta e no envio final; impedir saltos que contornem campos obrigatórios.

## 2. Criação rápida e segura
- Substituir a adição sequencial por uma operação transacional: criar a lista e inserir seus integrantes em lote.
- Validar no servidor que cada entrada pertence ao usuário conectado; impedir IDs de terceiros e duplicados.
- Salvar tudo ou nada, sem deixar uma lista vazia ou incompleta após uma falha.
- Identificador de operação para que uma retentativa após perda de conexão não crie outra lista.
- Um estado “Salvando N animes…” e um único aviso final; bloquear envio repetido durante toda a operação.
- Preservar o formulário e a seleção quando houver erro. Não apresentar porcentagem fictícia para uma gravação atômica.

## 3. Franquias mais confiáveis
- Separar agrupamento da coleção e filtros de exibição: calcular conclusão e média sobre o grupo completo da coleção, não apenas sobre os itens que passaram pelo filtro.
- Preferir o formato do catálogo a suposições pelo título; distinguir série, filme, OVA, ONA e especial quando a fonte informar.
- Usar relações de sequência/prequela e outros vínculos pertinentes verificáveis para conectar títulos com nomes diferentes.
- Manter a heurística de nomes como sugestão quando não houver relação verificada, preservando caracteres japoneses na comparação.
- Permitir ao dono separar ou unir agrupamentos sugeridos, sem modificar o catálogo global.
- Distinguir “Coleção concluída” de “Todos os títulos conhecidos da franquia concluídos”; não afirmar completude quando faltarem relações ou dados.
- Progresso com total desconhecido não conta como zero episódios nem produz falsa conclusão; percentuais ficam limitados a 0–100%.

## 4. Sugestões reais de títulos faltantes
- Separar dois blocos: **Na sua coleção, fora da seleção** e **Ainda não está na sua coleção**.
- No primeiro, permitir incluir os itens elegíveis diretamente; explicar quando um filtro os impede de entrar.
- No segundo, mostrar títulos e capas do catálogo ligados por relações verificadas, com indicação do motivo da sugestão.
- Abrir uma única janela compartilhada de detalhes, mantendo o criador e suas escolhas intactos.
- Adicionar à Minha Lista apenas por ação explícita. Depois, atualizar os candidatos sem mudar seleções silenciosamente.
- Exibir estados de carregamento, indisponibilidade e ausência de vínculo; não confundir fonte indisponível com “não falta nenhum”.

## 5. Filtros, pesquisa e modelos
- Pesquisa simultânea por título principal, inglês e japonês, reutilizando a busca já existente sem pré-normalização adicional ou mudança recusada na Minha Lista.
- Filtros: status, favoritos, com/sem classificação, faixa de nota, gênero, ano, formato e episódios restantes.
- Usar nota pessoal de 0–5, sem misturar com a nota pública do catálogo.
- Total desconhecido não satisfaz filtros por episódios restantes; mostrar sua condição separadamente.
- Combinar categorias de filtros com “E” e opções dentro da mesma categoria com “OU”.
- Novos modelos: **Sem classificação**, **Faltam até 3 episódios**, **Filmes para assistir**, **Pausados para retomar**.
- “Faltam até 3 episódios”: assistindo ou pausado, total conhecido e de 1 a 3 episódios restantes.
- “Filmes para assistir”: formato filme, planejado/assistindo/pausado; excluir completos e abandonados.
- Corrigir modelos existentes para que nome, descrição e critérios coincidam, especialmente “Terminar Logo” e “Franquias Completas”.
- Mostrar critérios ativos e quantidade de resultados antes de selecionar; limpar filtros sem apagar nome ou privacidade.
- Prévia final com integrantes, episódios assistidos/restantes conhecidos, média e critérios aplicados.

## 6. Listas fixas e dinâmicas
- **Fixa:** salva os animes escolhidos; mudanças posteriores de nota/status não alteram seus integrantes.
- **Dinâmica:** salva regras e inclui automaticamente entradas elegíveis da Minha Lista, inclusive novos favoritos; não adiciona animes à coleção por conta própria.
- Integrantes dinâmicos calculados no servidor, sem depender de navegador aberto, cron ou um processo permanente de sincronização.
- Seleção dinâmica oferece exceções explícitas: excluir um resultado ou fixar uma entrada própria. Fixados podem ignorar filtros, mas não podem recuperar entradas removidas/arquivadas nem entradas de terceiros.
- Ao editar regras ou converter uma lista existente, mostrar quem entra, sai e permanece; aplicar somente após confirmação.
- Listas dinâmicas podem ficar vazias quando ninguém corresponder, com estado vazio claro; criar uma nova dinâmica com zero resultados exige confirmação explícita.
- Identificar o tipo na lista e permitir editar regras ou converter para fixa, preservando os integrantes atuais mediante confirmação.
- Ordenação dinâmica determinística; manter a ordem manual das listas fixas. Para reordenar livremente uma dinâmica, oferecer conversão para fixa.
- Visitas e links compartilhados consultam a mesma composição no servidor, respeitando exatamente as restrições de privacidade existentes; visitantes não acessam regras/exceções privadas nem alteram a lista.

## 7. Celular, desempenho e acessibilidade
- Usar a base ResponsiveModal e preservar título/rodapé visíveis, com uma área principal de rolagem e sem cortes pelo teclado virtual.
- Evitar montar todos os resultados e animar cada item em coleções grandes; aproveitar virtualização onde houver volume, com seleção independente dos itens montados.
- Buscar metadados em lote e relações sob demanda, com cache e limites; não criar uma consulta por card.
- Usar componentes existentes, cores semânticas, foco visível, nomes acessíveis e preferência de movimento reduzido.
- Testar larguras de 320, 390, 768 e 1280 px e a tela atual de 1162×651; sem transbordo ou ações dependentes de passar o mouse.

## Detalhes técnicos
- Centralizar regras puras e versionadas de filtros, seleção, modelos, estatísticas e agrupamento, com testes próximos à suíte existente; eliminar definições duplicadas de modelos após conferir consumidores.
- Reutilizar `listSearch`, metadados do catálogo, utilitários de data e ciclo de recuperação de imagens existentes.
- Adicionar, sem renomear/remover estruturas atuais, o modo e a versão das regras à lista; manter regras/exceções privadas em estruturas com acesso do proprietário.
- Criar operações SQL de criação atômica, prévia e composição dinâmica. Identidade sempre obtida da sessão; não confiar em um `user_id` enviado pelo navegador.
- Escrita apenas pelo proprietário, leitura de composição conforme as políticas atuais; privilégios explícitos, RLS e índices. Não ampliar acesso a perfis nem criar permissões administrativas novas.
- Prévia e aplicação de edição usam revisão esperada para detectar mudanças concorrentes, sem aplicar uma diferença desatualizada silenciosamente.
- O catálogo atual não persiste relações de franquia. Criar cache separado de relações verificadas, origem e data, alimentado sob demanda por uma função isolada que consulta uma fonte gratuita realmente disponível; o mapa MAL↔Kitsu sozinho não é uma relação de sequência.
- Não integrar essa consulta aos importadores atuais. Em falha, manter agrupamentos sugeridos e oferecer retentativa, sem inventar vínculos nem marcar a franquia como completa.
- Registrar arquitetura em AGENTS.md e acompanhar execução no roadmap, sem alterar pendências antigas fora deste escopo.

## Validação obrigatória
- Testes unitários de seleção vazia/parcial, mudanças de filtros, busca nos três títulos, classificação, limites de nota, modelos, episódios desconhecidos e estatísticas de franquia antes dos filtros.
- Testes de banco positivos/negativos: transação completa, rollback após erro, retentativa sem duplicar, IDs alheios rejeitados, usuário anônimo sem escrita, edição concorrente e privacidade das regras.
- Testar listas públicas/privadas sem ampliar a visibilidade de perfis ou entradas, preservando o compartilhamento existente.
- Com conta de teste autenticada: criar fixa, ler integrantes, criar dinâmica, mudar favorito/status e confirmar entrada/saída, aplicar exceção, editar com prévia e converter para fixa.
- Simular falhas de rede e relações, testar retomada do formulário, detalhes e adição de sugeridos; executar jornadas em celular/tablet/desktop.
- Comparar quantidade, ordem e privacidade de listas existentes antes/depois; conferir logs atuais e revisão de segurança antes de publicar.

## Ordem de entrega e reversão
1. Seleção e criação transacional.
2. Filtros/modelos e agrupamento correto da coleção.
3. Relações verificadas e sugestões reais.
4. Listas dinâmicas, exceções e compatibilidade do compartilhamento.
5. Validação integrada, documentação e publicação após revisão.

Ativar as novidades por controles independentes. Se houver regressão, desativar a criação dinâmica mantendo listas fixas intactas; listas dinâmicas existentes devem continuar legíveis pela composição segura, sem apagar regras ou converter dados automaticamente. Mudanças de banco serão aditivas.

**Limitação externa:** a cobertura de relações depende da fonte gratuita; entregar indicação de cobertura e falhas, nunca prometer todas as franquias completas. Este plano não aciona importações nem altera dados agora.
