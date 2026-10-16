# Revisão da documentação — 5 de outubro de 2026

Âmbito: documentação Markdown de `docs/`, README do projeto, convenções de rotas e referência de marca. Foram confrontados pontos de autenticação, catálogo, notificações e site com o código local. Não foram aplicadas migrações, alteradas funcionalidades ou verificados serviços remotos.

## Melhorias efetuadas

| Problema encontrado | Correção documental |
|---|---|
| Autenticação ainda ensinava `app_role`, `has_role` e acesso exclusivo de admin, embora o código use ações configuráveis | Substituído o modelo antigo por referências ao schema e às ações efetivas; eliminados exemplos SQL obsoletos |
| Índice afirmava ausência de migrações de catálogo | Registada a migração local em preparação e separadas implementação, aplicação remota e validação |
| Plano da landing page descrevia como ausentes secções já presentes no código | Identificado como histórico e ligado à implementação atual |
| Coleções revelava preços com `products.view`, contrariando Variações | Exigido também `variants.view` para preços |
| Atributos obrigatórios tinham efeitos contraditórios sobre produtos/variações existentes | Definida evolução sem alteração retroativa das combinações vendidas e bloqueio da alteração estrutural em produtos com variações |
| Variações mencionava rascunho como estado adicional e permissões diferentes para ativar | Preparação passa a usar estado inativo; transições de estado centralizadas em `variants.delete` |
| Coleção rascunho podia receber produtos num documento, mas Produtos só aceitava coleção ativa | Uniformizado: novas associações só a coleções ativas |
| MVP mantinha confirmação de vendas offline, apesar de Vendas a excluir | Alinhado com rascunho preservado e confirmação apenas após sucesso do servidor |
| Notificações misturava estado arquivado com resolvido, atraso com antiguidade e saldo físico com disponível | Alinhadas semânticas com implementação atual e módulos comerciais; assinaladas diferenças que ainda exigem código |
| Anulação com nova venda conflituava com unicidade de venda por OS | Explicitada a cadeia de correção, referências e reutilização da conta, sem nova entrega fictícia |
| Exportação CSV era descrita como cópia de segurança completa | Separados exportação de dados e restauro de base de dados, autenticação e ficheiros |
| Padrões gerais usavam terminologia brasileira | Ajustada a terminologia operacional para português europeu |

## Pendências por prioridade

### Antes de implementar os fluxos dependentes

| Prioridade | Pendência | O que falta definir ou validar |
|---|---|---|
| Alta | Catálogo em desenvolvimento | Durante a revisão surgiram ações, funções e rotas de catálogo. Reconciliar `20261005000300_catalog.sql`, `ACTION_KEYS`, rotas e especificações antes de declarar entrega. A migração observada valida atributos obrigatórios da categoria, mas o contrato revisto prevê conjunto fixado por produto; essa diferença ainda precisa de implementação/validação |
| Alta | Compras a fornecedores | Proposta em [Fornecedores e compras](../modulos/compras-fornecedores.md), à espera de decisão nas questões em aberto. Documento próprio: encomenda ao fornecedor, receções parciais, cancelamento do remanescente, custos de aquisição, datas previstas e entrada idempotente de stock. Calendário contém apenas o contrato mínimo |
| Alta | Exportação (módulo 9) | Documento próprio: conjuntos/colunas permitidos, filtros, limites, exportações extensas, ficheiros temporários, expiração e consistência temporal |
| Alta | Backup e recuperação | Responsável, frequência, retenção, destino, acessos, ficheiros incluídos, perda de dados tolerada e tempo de recuperação. Validar restauro conjunto de dados e objetos, não só descarga de CSV |
| Alta | Valores comerciais e impostos | Confirmar se os valores introduzidos são montantes finais e qual a base usada nos custos; não misturar bases nem apresentar resultado como lucro contabilístico antes de definir esse contrato. Não há cálculo fiscal especificado |
| Alta | Operações compostas e permissões | Validar matriz completa de sinal, consumo, entrega, desconto, reembolso, correção e geração automática de venda. `sales.apply_discount` exige atualmente `sales.create`: decidir se essa dependência serve também quem só gere OS |
| Alta | Configuração de acesso em produção | Verificar aplicação de migrações, SMTP, redirecionamentos e rotina de arranque. A documentação identifica palavra-passe inicial no repositório e RPC `email_for_username` acessível sem sessão; não considerar esses pontos resolvidos por esta revisão |
| Alta | Notificações e âmbito privado | A infraestrutura atual verifica utilizador/tipo; compromissos pessoais e anexos exigem ainda autorização sobre a origem. A limpeza pode remover a chave de deduplicação de avisos ativos lidos antigos; preservar marcador de ciclo ou limitar limpeza antes de ativar avisos comerciais duradouros |

### Antes de usar dados reais

| Prioridade | Pendência | Resultado esperado |
|---|---|---|
| Média | Dados iniciais e importação | Categorias/opções, SKUs, preços, saldos iniciais e histórico a importar; validação e reconciliação da carga |
| Média | Política de operação | Sinal, condições de entrega a prazo, prazos úteis/feriados, tratamento de alterações, retrabalho e limites de descontos |
| Média | Dados pessoais e anexos | Procedimento de exportação/anonimização, retenção por origem e preservação de documentos referenciados |
| Média | Multimédia | Capacidade/quota, processamento disponível, formatos ativados e recuperação dos ficheiros; não ativar vídeo/publicação antes das dependências |
| Média | Notificações | Frequência real do agendador, antecedências e destinatários; diferenciar lembrete diário de aviso à hora |
| Média | Qualidade e entrega | Testes de permissões diretos, concorrência da última unidade, repetição após falha de rede, devoluções, revisão de custos e restauro. Guardar evidência por entrega |
| Baixa | Experiência adicional | PWA, venda offline, integrações externas e relatórios agendados continuam fora da entrega inicial até especificação própria |

## Cenários transversais a validar

1. Produto com imagem reutilizada em coleção → variação → entrada de stock → venda de feira → recebimento dividido → resultado e histórico coerentes.
2. OS com sinal → nova versão de arte e aprovação → consumo → expedição parcial → cancelamento do restante → venda final e reembolso sem duplicações.
3. Compra de material recebida parcialmente → atualização da previsão no Calendário → consumo na OS → custo apurado sem contar a aquisição duas vezes.
4. Venda anulada por erro e substituída → mesma obrigação revista e dinheiro preservado, sem dupla saída nem duas vendas válidas da mesma OS.
5. Remover acesso a um módulo → impedir consultas, miniaturas, exportações e avisos sobre origens privadas; respeitar expiração das ligações já emitidas.
6. Restaurar dados e multimédia num ambiente isolado → confirmar referências, saldos, documentos e acesso, sem enviar notificações a clientes ou equipa durante o ensaio.

## Como encerrar esta revisão

Validação documental efetuada: 26 ficheiros Markdown lidos pelo verificador, 207 referências locais verificadas, sem ficheiros/secções em falta nem caracteres de substituição UTF-8. `git diff --check -- docs README.md` não assinalou erros de espaços. Estes controlos não substituem os cenários funcionais acima nem confirmam o ambiente Supabase.

As contradições textuais corrigidas não significam funcionalidades implementadas. As pendências devem ser convertidas em entregas com responsável e evidência. O [índice de documentação](../README.md) passa a distinguir estado observado, especificação e histórico, para evitar voltar a misturá-los.
