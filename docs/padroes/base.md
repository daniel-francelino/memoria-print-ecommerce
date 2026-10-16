# Padrões de interface e comportamento

Referência transversal. O projeto atual é de uma única marca; regras multiempresa só se aplicam se esse âmbito for introduzido explicitamente. Usar português do Brasil e o design system definido em AGENTS.md.

**1. Listagens e paginação**

- Todas as listagens que possam crescer devem ter paginação, por navegação entre páginas ou scroll infinito.
- Busca, filtros e ordenação devem considerar todos os registos, não apenas os já carregados.
- Ao alterar filtros ou busca, reiniciar a paginação.
- Exibir estados de carregamento, lista vazia, nenhum resultado e erro.
- No scroll infinito, evitar registos duplicados e indicar quando todos foram carregados.

**2. Carregamento e bloqueio de ações**

- Usar skeleton no carregamento inicial de páginas, listas e detalhes, mantendo o espaço dos elementos para evitar mudanças no layout.
- Durante envio de formulários, exibir loading no botão e impedir envios duplicados.
- Bloquear as ações que dependem da operação em andamento ou possam entrar em conflito com ela.
- Manter disponíveis as ações independentes, como navegar ou cancelar quando permitido.
- Em caso de erro, encerrar o loading, liberar as ações e permitir tentar novamente.
- Preservar os dados preenchidos quando uma operação falhar.

**3. Formulários e validação**

- Todos os formulários devem ter validação no frontend e no backend.
- Identificar os campos obrigatórios e informar formatos e limites esperados.
- Exibir mensagens claras junto ao campo com erro.
- Validar formatos, limites, relações entre campos e regras do negócio.
- Ao tentar enviar um formulário inválido, direcionar o foco para o primeiro erro.
- Impedir múltiplos envios enquanto o pedido estiver em andamento.
- Avisar antes de descartar alterações não guardadas.
- Nos uploads, validar tipo, tamanho e quantidade de ficheiros.

**4. Feedback das operações**

- Informar o resultado de ações como criar, editar, eliminar e exportar.
- Mostrar mensagens de erro úteis, sem expor detalhes internos.
- Confirmar ações destrutivas, identificando o registo afetado.
- Oferecer recuperação ou desfazer quando aplicável.
- Não indicar sucesso antes de confirmar a conclusão da operação.

**5. Navegação e consistência**

- Manter cabeçalhos, botões e ações em posições consistentes.
- Usar os mesmos componentes e termos para comportamentos equivalentes.
- Preservar filtros e posição da lista ao voltar de um detalhe, quando possível.
- Fornecer uma ação principal clara em cada página.
- Tratar páginas inexistentes e acesso negado com orientação para continuar.

**6. Responsividade e acessibilidade**

- Permitir uso no telemóvel, tablet e computador.
- Evitar overflow horizontal e mudanças inesperadas no layout.
- Adaptar tabelas e ações para ecrãs pequenas.
- Garantir navegação por teclado, foco visível e labels nos campos.
- Não comunicar estados apenas por cores.
- Oferecer áreas de toque adequadas e contraste legível.

**7. Autenticação, permissões e isolamento**

- Proteger páginas e operações que exigem autenticação.
- Validar permissões no backend, além de controlar a interface.
- Em um SaaS com várias empresas, isolar os dados de cada empresa em todas as consultas e operações.
- Tratar sessão expirada sem perder desnecessariamente o trabalho do utilizador.
- Nunca confiar em um identificador de empresa enviado pelo frontend sem verificar o acesso.

**8. Dados e confiabilidade**

- Validar entradas e regras de negócio antes de gravar dados.
- Evitar duplicidade em operações críticas, especialmente pedidos e pagamentos.
- Definir padrões para datas, moeda, fuso horário e arredondamento.
- Registrar alterações relevantes e quem as realizou.
- Definir backup, recuperação e exportação dos dados.
- Evitar incluir dados sensíveis nos logs.

**9. Componentes reutilizáveis**

- Priorizar componentes genéricos para elementos recorrentes: botões, campos, modais, tabelas, paginação, skeletons e mensagens de estado.
- Antes de criar um componente, verificar se já existe um que possa ser reutilizado ou adaptado.
- Configurar variações por propriedades e slots, evitando copiar componentes com pequenas diferenças.
- Separar componentes visuais das regras específicas do negócio.
- Manter uma responsabilidade clara por componente.
- Evitar componentes com excesso de configurações. Criar abstrações quando houver reutilização real.

**10. Organização do código**

- Organizar funcionalidades por módulo, como produtos, clientes, pedidos e financeiro.
- Separar apresentação, regras de negócio e acesso aos dados.
- Extrair lógica partilhada para composables, hooks, serviços ou funções utilitárias.
- Usar nomes claros e consistentes para ficheiros, variáveis e funções.
- Remover código morto, imports desnecessários e código comentado sem finalidade.

**11. Tipagem e contratos**

- Usar tipagem consistente para dados, propriedades e respostas da API.
- Evitar `any`; quando necessário, justificar e limitar o seu uso.
- Definir contratos claros para pedidos, respostas e erros.
- Validar dados externos em tempo de execução: a tipagem sozinha não garante que uma resposta seja válida.
- Padronizar os metadados de paginação.

**12. Integração com APIs**

- Centralizar a configuração do cliente HTTP e o tratamento comum de erros.
- Cancelar ou ignorar pedidos antigas quando uma nova busca ou filtro as substituir.
- Aplicar debounce nas buscas para evitar pedidos a cada tecla.
- Atualizar ou invalidar os dados em cache após alterações.
- Preservar filtros e paginação ao atualizar uma listagem.
- Usar tentativas automáticas apenas quando forem seguras, evitando duplicar operações.

**13. Design system**

- Centralizar cores, tipografia, espaçamentos, bordas e tamanhos em tokens.
- Padronizar estados dos componentes: normal, hover, foco, desabilitado, loading e erro.
- Evitar valores visuais arbitrários espalhados pelo código.
- Reutilizar padrões de layout para páginas de listagem, detalhe e formulário.

**14. Segurança**

- Manter credenciais e segredos eliminsivamente no backend.
- Verificar autenticação, permissões e acesso aos registos em cada operação.
- Usar consultas parametrizadas e tratar conteúdo fornecido pelos utilizadores.
- Aplicar limites às pedidos e uploads.
- Recolher e armazenar apenas os dados pessoais necessários.

**15. Qualidade e manutenção**

- Usar formatter e linter com configuração partilhada.
- Testar regras de negócio, permissões e fluxos críticos.
- Verificar cenários de erro, conexão lenta e envios duplicados.
- Manter alterações pequenas e com objetivo claro.
- Documentar decisões relevantes, configuração e execução do projeto.
- Automatizar verificações de tipos, lint, testes e build antes da publicação.

**16. Desempenho e observabilidade**

- Carregar módulos e imagens sob demanda quando adequado.
- Evitar consultas repetidas e respostas com dados desnecessários.
- Usar virtualização em listas extensas quando houver necessidade.
- Monitorar erros e operações importantes, sem registrar dados sensíveis.
- Identificar pedidos nos logs para facilitar a investigação de problemas.

**Checklist de conclusão de uma funcionalidade**

- [ ] Paginação implementada quando aplicável.
- [ ] Skeleton e estados de carregamento definidos.
- [ ] Ações conflitantes bloqueadas durante operações.
- [ ] Estados vazio, sucesso e erro tratados.
- [ ] Formulários validados no frontend e no backend.
- [ ] Permissões e isolamento de dados verificados.
- [ ] Layout revisado no telemóvel, tablet e computador.
- [ ] Fluxos principais e falhas relevantes verificados.