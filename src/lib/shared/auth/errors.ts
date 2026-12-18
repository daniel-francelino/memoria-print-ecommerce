import { SHOP_CAP_REACHED_MESSAGE } from "@/lib/shared/markets/quote-types";

const messages: Record<string, string> = {
  cannot_change_own_access: "Não pode alterar o seu próprio estado ou perfil.",
  last_admin_required: "Precisa existir pelo menos um administrador ativo.",
  not_allowed: "Não tem permissão para esta alteração.",
  role_not_assignable: "Não pode atribuir este perfil.",
  system_role_protected: "O perfil de administração é protegido e não pode ser alterado.",
  role_in_use: "Este perfil ainda está atribuído a usuários. Mude-lhes o perfil primeiro.",
  admin_only_action: "Esta ação é exclusiva da administração.",
  missing_required_action:
    "Algumas ações exigem outras (por exemplo, para criar é preciso também poder ver).",
  role_not_found: "Perfil não encontrado.",
  forbidden: "Sem permissões para esta ação.",
  category_not_active: "A categoria escolhida não está ativa.",
  collection_not_active: "A coleção escolhida não está ativa.",
  category_locked:
    "A categoria só pode mudar num rascunho sem variações. Crie um novo produto, se for preciso.",
  product_not_ready:
    "Para ativar o produto é preciso pelo menos uma variação ativa e um preço superior a zero em todas as variações ativas.",
  product_not_deletable: "Só é possível excluir produtos em rascunho. Arquive-o em alternativa.",
  product_archived: "Este produto está arquivado e não aceita novas variações.",
  product_not_found: "Produto não encontrado.",
  variant_not_found: "Variação não encontrada.",
  limit_reached: "Foi atingido o limite de itens permitido.",
  attributes_locked:
    "Os atributos do produto não podem mais mudar porque tem variações. Crie outro produto, se for preciso.",
  attribute_invalid: "Algum dos atributos escolhidos não pertence à categoria ou não está ativo.",
  session_invalid: "O upload expirou ou não é mais válido. Envie o arquivo de novo.",
  too_many_attachments:
    "Uma encomenda guarda até 5 arquivos. Para mais imagens ou arquivos, adicione um link que reúna todos.",
  too_many_links: "Uma encomenda guarda até 10 links de referência.",
  link_invalid: "Indique um título e um endereço que comece com http:// ou https://.",
  link_not_found: "Link não encontrado.",
  order_not_cancelled: "A encomenda não está cancelada.",
  order_cancelled: "Esta encomenda foi cancelada: a conversa está só para leitura.",
  order_not_draft: "O orçamento só pode ser enviado enquanto a encomenda é um rascunho.",
  order_empty: "Acrescente pelo menos uma linha antes de enviar o orçamento.",
  quote_invalid: "Indique a validade do orçamento, de 1 a 60 dias.",
  message_invalid: "Escreva uma mensagem de até 2.000 caracteres.",
  template_invalid: "Dê um título de até 60 caracteres e escreva o texto da resposta.",
  template_not_found: "Resposta pronta não encontrada.",
  template_limit: "Há no máximo 30 respostas prontas. Apague alguma para criar outra.",
  hours_invalid: "Escreva o horário de atendimento, com até 300 caracteres.",
  message_not_found: "Mensagem não encontrada.",
  message_too_old_to_delete: "Só é possível apagar uma mensagem nos 5 minutos seguintes ao envio.",
  attachment_not_found: "Arquivo não encontrado.",
  attachment_invalid: "Indique um título de até 120 caracteres.",
  media_in_use: "O arquivo tem utilizações que impedem a eliminação.",
  media_not_found: "Arquivo não encontrado.",
  not_an_image: "Este arquivo é um documento e não pode ser usado como imagem.",
  media_unavailable:
    "Alguma das imagens escolhidas não está mais disponível (arquivada, excluída ou sem permissão para a escolher).",
  too_many_images: "Cada produto pode ter no máximo 10 imagens.",
  image_primary_required: "Escolha exatamente uma imagem principal.",
  product_images_pkey: "A mesma imagem não pode aparecer duas vezes na galeria.",
  version_conflict:
    "Estes dados foram alterados por outra pessoa entretanto. Recarregue a página para ver as alterações.",
  insufficient_stock:
    "Não há estoque disponível suficiente (o estoque reservado para outros pedidos não conta).",
  quantity_invalid: "Quantidade inválida. Use um valor positivo, com no máximo 3 casas decimais.",
  quantity_not_integer: "Este item só aceita quantidades inteiras.",
  count_below_reserved: "A contagem é inferior ao estoque reservado. Resolva primeiro as reservas.",
  no_difference: "A contagem é igual ao saldo atual: não há nada a corrigir.",
  stock_item_not_found: "Item de estoque não encontrado.",
  item_inactive: "Este item de estoque está inativo.",
  movement_immutable: "Os movimentos confirmados não se alteram. Registre um estorno.",
  already_reversed: "Este movimento já foi estornado (ou é um estorno).",
  movement_automatic: "Este movimento veio de uma encomenda e só pode ser corrigido por ela.",
  stock_not_empty: "Só é possível inativar um item sem estoque físico nem reservas.",
  stock_in_use: "A variação tem estoque ou reservas: resolva-os antes de mudar o fornecimento.",
  unit_locked: "A unidade não pode mudar depois do primeiro movimento.",
  reservation_not_found: "Não existe reserva ativa para esta linha.",
  whole_minimum: "O mínimo precisa ser um número inteiro para unidades e folhas.",
  stock_items_name_uniq: "Já existe um item com este nome.",
  order_not_found: "Encomenda não encontrada.",
  order_public_code_immutable: "O código público da encomenda não pode ser alterado.",
  order_public_code_unavailable:
    "Não foi possível gerar o código público da encomenda. Tente novamente.",
  order_closed: "Esta encomenda já está concluída ou cancelada.",
  order_awaiting_payment: "Esta encomenda aguarda pagamento e não pode ser alterada.",
  awaiting_limit: "Já tens encomendas a aguardar pagamento. Paga uma delas ou espera que expire.",
  order_number_immutable: "O número da encomenda não pode ser alterado.",
  order_checkout_immutable: "O pagamento vinculado à encomenda não pode ser alterado.",
  order_not_confirmed:
    "Enquanto a encomenda é um rascunho, as linhas se editam no próprio formulário.",
  supply_changed:
    "O produto mudou de estoque para sob encomenda (ou o contrário) desde que a linha foi criada. Remova a linha e adicione o produto de novo.",
  unknown_notification_kind: "Tipo de aviso desconhecido.",
  unknown_focus: "Filtro desconhecido.",
  not_authenticated: "Inicie sessão para continuar.",
  calendar_invalid: "Os dados do compromisso são inválidos.",
  calendar_not_found: "Compromisso não encontrado.",
  art_code_locked: "O código de arte do produto não pode ser alterado.",
  order_locked: "Depois de confirmada, as linhas e o acordo não se mais alteram diretamente.",
  status_invalid: "Esta ação não é possível no estado atual da encomenda.",
  customer_required: "Escolha o cliente antes de confirmar.",
  items_required: "Acrescente pelo menos uma linha antes de confirmar.",
  due_date_required: "Indique o prazo prometido antes de confirmar.",
  responsible_required: "Indique o responsável antes de confirmar.",
  terms_required: "Indique as condições de pagamento antes de confirmar.",
  contact_required:
    "Uma encomenda personalizada precisa de um email, celular ou Instagram do cliente.",
  address_required:
    "Para envio, o cliente precisa de endereço completa (rua, código postal, localidade e país).",
  order_price_required: "Todas as linhas precisam de um valor superior a zero.",
  variant_unavailable: "Algum dos artigos não está mais disponível para venda.",
  discount_requires_permission: "Sem permissão para aplicar descontos.",
  stage_invalid:
    "Esta etapa não é possível neste momento (siga a ordem: criação, aprovação, produção).",
  in_transit: "Há artigos em transporte: confirme a recepção antes de cancelar.",
  reason_required: "Indique o motivo.",
  fulfillment_invalid: "Quantidades inválidas: só se entrega o que está preparado.",
  customers_email_check: "O email não é válido.",
  customers_instagram_check: "O Instagram não é válido. Use só letras, números, ponto e _.",
  customers_phone_check: "O celular não é válido. Use apenas números, espaços, + ( ) . / -",
  option_invalid:
    "As opções escolhidas não são válidas: use uma opção ativa por atributo, da categoria do produto.",
  required_option_missing: "Falta escolher uma opção num atributo obrigatório.",
  price_required: "O preço precisa ser superior a zero numa variação ativa de um produto ativo.",
  price_requires_permission: "Sem permissão para definir ou alterar preços.",
  cost_requires_permission: "Sem permissão para definir ou alterar custos.",
  receivable_not_found: "Conta a receber não encontrada.",
  payment_invalid: "Pagamento inválido: confirme o valor, o meio e a data.",
  payment_exceeds_balance: "O valor ultrapassa o que falta receber ou pagar.",
  verification_required: "Confirme que verificou a recepção do valor (exceto dinheiro).",
  date_in_future: "A data não pode ser futura.",
  refund_exceeds_after_adjustment:
    "O aumento do valor devido deixaria um reembolso em aberto acima do que há para devolver. Conclua ou cancele o reembolso antes.",
  refund_exceeds: "O reembolso ultrapassa o valor por devolver ou o que o recebimento permite.",
  refund_original_invalid: "O recebimento escolhido não é válido para este reembolso.",
  payment_not_found: "Movimento não encontrado.",
  reverse_blocked: "Não é possível estornar: há reembolsos que dependem deste recebimento.",
  payments_immutable: "Os movimentos de pagamento não podem ser alterados nem apagados.",
  session_already_open: "Já existe uma caixa aberta. Feche-a antes de abrir outra.",
  session_not_open: "Esta caixa não está mais aberta.",
  session_not_found: "Caixa não encontrada.",
  session_not_yours: "Esta caixa pertence a outra pessoa.",
  session_closed: "Os movimentos de uma caixa não se alteram.",
  session_not_closed: "Só se reabre uma caixa fechada.",
  amount_invalid: "Valor inválido. Indique um valor positivo.",
  cash_count_required: "Indique o dinheiro contado.",
  cash_note_required: "A diferença é superior a 2 €: escreva uma nota a explicar.",
  sku_invalid:
    "Com o sufixo, algum SKU deixa de ser válido (3 a 40 caracteres: letras, números, ponto, hífen ou _). Use um sufixo mais curto.",
  channel_invalid: "O canal escolhido não é válido.",
  fair_required: "Indique a feira onde a venda foi feita.",
  variant_made_to_order:
    "Este artigo é feito por encomenda: crie uma encomenda em vez de uma venda direta.",
  stock_item_missing: "O artigo ainda não tem estoque associado.",
  discount_invalid: "Desconto inválido: use uma percentagem ou um valor, não ambos.",
  discount_exceeds: "O desconto não pode ultrapassar o total dos artigos.",
  zero_reason_required: "Uma venda de valor zero precisa de justificação.",
  due_required: "Indique o vencimento do valor que fica por receber.",
  sale_not_found: "Venda não encontrada.",
  sale_not_active: "Esta venda já está anulada.",
  return_invalid: "Devolução inválida: escolha artigos e quantidades.",
  return_exceeds: "A quantidade devolvida ultrapassa o que foi vendido.",
  expense_not_found: "Despesa não encontrada.",
  expense_locked: "Uma despesa anulada não pode mais ser editada.",
  expense_amount_locked:
    "O valor total de uma despesa confirmada não pode mudar: anule-a e registre outra.",
  installment_invalid: "Alguma das parcelas de pagamento precisa de valor e vencimento válidos.",
  installments_mismatch: "As parcelas de pagamento precisam somar exatamente o valor da despesa.",
  installment_paid_locked: "Uma parcela já paga não pode ser removida nem alterada.",
  installment_not_found: "Parcela de pagamento não encontrada.",
  installment_paid: "Esta parcela já foi paga.",
  expense_invalid: "Despesa inválida: confirme a descrição, o valor e a data.",
  allocations_mismatch: "Os destinos precisam somar exatamente o valor da despesa.",
  allocation_invalid: "Algum dos destinos não é válido.",
  allocation_target_required:
    "Indique o destino (encomenda, venda ou feira/lote, conforme a natureza).",
  expense_not_confirmed: "Confirme a despesa antes de registrar pagamentos.",
  order_item_not_found: "Linha da encomenda não encontrada.",
  order_not_active: "A encomenda ainda não foi confirmada ou já foi cancelada.",
  material_invalid: "Escolha uma embalagem ou um material de estoque.",
  cost_invalid: "Valor de custo inválido, ou há custos ainda por apurar nesta linha.",
  cost_closed: "O custo desta linha já está fechado.",
  entry_not_found: "Registro de custo não encontrado ou já apurado.",
  range_invalid: "Período inválido: use datas válidas e no máximo cerca de 5 anos.",
  range_too_large:
    "Período demasiado longo para este detalhe. Reduza o período ou agrupe por semana ou mês.",
  bucket_invalid: "Agrupamento inválido.",
  currency_invalid: "Moeda inválida para este relatório.",
  group_invalid: "Agrupamento do ranking inválido.",
  fair_not_found: "Feira não encontrada.",
  fair_invalid: "Dados da feira inválidos: confirme o nome e que o fim não é anterior ao início.",
  fair_incomplete:
    "Para confirmar a participação são precisos as datas, o local (nome e endereço) e o responsável.",
  fair_status_invalid: "Esta mudança de estado não é possível neste momento.",
  fair_has_activity:
    "Já há vendas nesta feira: não se cancela. Marque-a como realizada e registre o que aconteceu nas notas.",
  fair_not_confirmed: "A feira precisa estar confirmada para esta operação.",
  fair_stock_missing:
    "Não há esse estoque na banca. Registre primeiro um reforço de estoque levado para a feira.",
  fair_not_carried: "Confirme primeiro as quantidades levadas deste artigo.",
  fair_already_carried:
    "As quantidades levadas já foram confirmadas. Use «Reforço» para levar mais.",
  fair_item_in_use: "O artigo já tem movimentos nesta feira e não pode ser removido da lista.",
  fair_stock_pending:
    "Ainda há estoque na banca: registre o regresso ou as perdas antes de concluir o balanço.",
  fair_archive_blocked: "Só se arquiva uma feira realizada ou cancelada e sem estoque na banca.",
  fair_delete_blocked:
    "Só se exclui uma edição em avaliação sem vendas, encomendas, despesas nem movimentos.",
  fair_events_immutable: "Os movimentos da feira não podem ser alterados.",
  task_not_found: "Tarefa não encontrada.",
  budget_not_found: "Custo previsto não encontrado.",
  folder_invalid: "Indique um nome de pasta com 1 a 60 caracteres.",
  folder_not_found: "Pasta não encontrada.",
  folder_duplicate: "Já existe uma pasta com este nome neste nível.",
  folder_depth: "As pastas podem ter no máximo 3 níveis.",
  folder_not_empty: "A pasta não está vazia: mova ou exclua primeiro o que contém.",
  too_many_assets: "Escolha no máximo 200 imagens de cada vez.",
  virtual_folder_not_found: "Pasta virtual não encontrada ou já expirou.",
  virtual_folder_duplicate: "Já existe uma pasta virtual com este nome.",
  virtual_folder_invalid: "Pasta virtual inválida: confirme o nome, a nota e o prazo.",
  virtual_folder_full: "Uma pasta virtual pode ter no máximo 1000 arquivos.",
  share_target_invalid: "O que quer compartilhar não está mais disponível.",
  share_invalid: "Link inválido: confirme a etiqueta, a mensagem e o limite de downloads.",
  share_invalid_expiry: "A validade precisa ser uma data futura (no máximo 10 anos).",
  password_weak: "A senha precisa ter entre 8 e 128 caracteres.",
  share_not_found: "Link não encontrada.",
  portal_link_not_found: "Esta encomenda não tem um link ativo para o cliente.",
  portal_password_invalid: "A senha precisa ter de 6 a 32 letras ou números.",
  share_not_active: "Este link já foi revogada ou deixou de ser válida.",
  supplier_not_found: "Fornecedor não encontrado.",
  supplier_inactive: "O fornecedor está inativo: reative-o ou escolha outro.",
  supplier_item_not_found: "Artigo do fornecedor não encontrado.",
  purchase_not_found: "Compra não encontrada.",
  purchase_locked: "Esta compra não pode mais ser alterada neste estado.",
  purchase_invalid: "Compra inválida: confirme o fornecedor e os valores.",
  purchase_lines_required: "Acrescente pelo menos uma linha (no máximo 100).",
  purchase_line_invalid:
    "Alguma linha não é válida: confirme a descrição, a quantidade (até 3 casas) e o preço.",
  receipt_empty: "Indique o que chegou.",
  receipt_date_invalid: "A data de recepção não pode ser futura.",
  receipt_invalid: "Recepção inválida: confirme as linhas e as quantidades.",
  receipt_over: "Chegou mais do que o pedido. Confirme a recepção a mais para a aceitar.",
  receipt_not_found: "Recepção não encontrada.",
  receipt_reversed: "Esta recepção já foi estornada.",
  nothing_to_invoice: "Não há valor a faturar nesta compra: indique os preços das linhas.",
  tracking_locked:
    "A contagem de um item não muda depois de ter movimentos ou reservas, nem nos produtos acabados.",
  setting_not_found: "Este grupo de configurações não existe.",
  setting_invalid: "As configurações enviadas não são válidas.",
  draft_changed:
    "O conteúdo foi alterado enquanto você revisava a publicação. Revise novamente antes de publicar.",
  nothing_to_publish: "Não há alterações por publicar: o site já mostra esta versão.",
  release_not_found: "Versão não encontrada.",
  release_is_current: "Esta versão já é a que está publicada.",
  collection_not_found: "Coleção não encontrada.",
  listing_not_eligible: "Só coleções e produtos ativos no ERP podem entrar no site.",
  listing_image_invalid:
    "Essa imagem não pode ser usada aqui: escolha uma imagem do produto (ou da coleção) no ERP.",
  showcase_price_denied: "Sem permissão para mostrar ou esconder preços no site.",
  listing_kind_invalid: "Tipo de item da vitrine inválido.",
  page_not_found: "Página não encontrada.",
  block_not_found: "Bloco não encontrado.",
  block_invalid: "O conteúdo do bloco não é válido.",
  site_pages_seo_check: "O SEO da página não é válido.",
  redirect_invalid: "Redirecionamento inválido: confirme os dois endereços.",
  redirect_reserved:
    "Este endereço pertence ao próprio site (página inicial, catálogo, backoffice…) e não pode ser redirecionado.",
  redirect_chain:
    "Isto criaria uma cadeia ou um ciclo de redirecionamentos: o destino não pode ser outro endereço redirecionado.",
  redirect_not_found: "Redirecionamento não encontrado.",
  page_invalid: "Os dados da página não são válidos: confirme o endereço e o título.",
  page_slug_taken:
    "Este endereço já é usado por outra página ou por um redirecionamento. Escolha outro.",
  page_limit: "Foi atingido o limite de 100 páginas.",
  block_limit: "Cada página pode ter no máximo 60 blocos.",
  page_system: "A página inicial e o catálogo não podem ser apagados.",
  page_has_children: "Esta página tem páginas dentro dela. Mova-as ou exclua-as primeiro.",
  page_parent_invalid:
    "Esta página não pode ficar dentro da página escolhida (máximo de três níveis, e nunca dentro de si mesma).",
  block_in_use: "Este bloco partilhado ainda é usado por páginas. Retire-o delas primeiro.",
  content_block_invalid: "O conteúdo do bloco não é válido para este tipo.",
  content_block_not_found: "Bloco de conteúdo não encontrado.",
  content_block_in_use:
    "Este bloco de conteúdo ainda está associado a categorias. Retire-o delas primeiro.",
  content_block_kind_mismatch: "O bloco não é do tipo esperado.",
  content_block_image_invalid: "Uma das imagens do bloco não existe na biblioteca.",
  category_not_found: "Categoria não encontrada.",
  site_content_blocks_name_uniq: "Já existe um bloco deste tipo com este nome.",
  block_anchor_taken: "Já existe um bloco com esta âncora numa das páginas onde este bloco está.",
  menu_not_found: "Menu não encontrado.",
  menu_invalid: "O menu não é válido: confirme o nome e os links (no máximo dois níveis).",
  menu_in_use:
    "Este menu ainda é usado por um cabeçalho, rodapé ou bloco. Troque o menu neles primeiro.",
  layout_not_found: "Layout não encontrado.",
  layout_invalid: "O layout não é válido: confirme o nome e os campos.",
  layout_in_use: "Este layout é usado por páginas. Escolha outro nelas primeiro.",
  layout_default: "Este é o layout padrão do site. Defina outro como padrão antes de o excluir.",
  release_format_old:
    "Esta versão é de um formato anterior à reorganização do site e não pode ser restaurada.",
  site_menu_items_label_check:
    "Cada link do menu precisa de texto em português, inglês e espanhol (pode ficar vazio, mas não ultrapassar 60 caracteres).",
  fair_listing_invalid: "Os dados da feira para o site não são válidos.",
  schedule_pending:
    "Há uma publicação agendada. Cancele-a ou espere que entre no ar antes de publicar de novo.",
  schedule_invalid: "Escolha uma data entre daqui a 5 minutos e os próximos 90 dias.",
  schedule_not_found: "Esta publicação já não está agendada (entrou no ar ou foi cancelada).",
  request_not_found: "Pedido não encontrado.",
  request_invalid: "O pedido não é válido: confirme os campos.",
  too_many_requests: "Recebemos muitos pedidos agora. Tente de novo daqui a pouco.",
  site_redirects_from_path_key: "Já existe um redirecionamento para este endereço.",
  media_not_published:
    "Há imagens do site que ainda não estão no espaço público. Tente publicar de novo.",
  media_in_use_on_site:
    "Esta imagem ainda é usada pelo site (no conteúdo em edição ou na versão publicada).",
  site_media_publications_version_id_fkey:
    "Esta imagem está publicada no site: retire-a primeiro em Site › Imagens do site.",
  suppliers_name_uniq: "Já existe um fornecedor com este nome.",
  supplier_items_name_uniq: "Este fornecedor já tem um artigo com este nome.",
  supplier_items_preferred_uniq: "Já existe um fornecedor preferido para este item.",
  product_categories_name_uniq: "Já existe uma categoria com este nome.",
  product_attributes_name_uniq: "Já existe um atributo com este nome nesta categoria.",
  product_attribute_options_name_uniq: "Já existe uma opção com este nome neste atributo.",
  collections_name_uniq: "Já existe uma coleção com este nome.",
  product_variants_sku_uniq: "Já existe uma variação com este SKU.",
  product_variants_signature_uniq:
    "Este produto já tem uma variação com esta combinação de opções.",
  made_to_order_has_lead_time:
    "Indique o prazo estimado em dias úteis para produção por encomenda.",
  product_variants_sku_check:
    "SKU inválido: use 3 a 40 caracteres (letras, números, ponto, hífen ou sublinhado).",
  market_not_found: "Mercado não encontrado.",
  market_criteria_unmet: "O mercado ainda não cumpre os critérios para esta mudança de estado.",
  market_transition_invalid: "Esta mudança de estado não é possível para o mercado.",
  market_not_open: "A loja não está aberta neste país.",
  pod_link_not_found: "Vínculo com o fornecedor de impressão não encontrado.",
  pod_provider_not_found: "Fornecedor de impressão não encontrado.",
  pod_variant_already_linked: "Esta variação já tem um vínculo ativo com outro fornecedor.",
  store_not_found: "Produto da loja Gelato não encontrado.",
  store_state_invalid: "Esta mudança de estado do produto da loja Gelato não é permitida.",
  store_in_flight:
    "Já há uma operação em andamento neste produto da loja Gelato. Aguarde ou verifique o estado.",
  store_duplicate:
    "Já existe um produto da loja Gelato para este produto e template, ou a variação já está vinculada a outro produto.",
  store_uid_mismatch: "A Gelato devolveu um produto diferente do template. Nada foi vinculado.",
  store_open_orders: "Há pedidos em produção para estas variações.",
  store_links_pending: "Vincule as variações antes de publicar o produto na Gelato.",
  pod_provider_inactive: "O fornecedor de impressão está inativo.",
  pod_provider_not_configured: "A conexão com o fornecedor de impressão não está configurada.",
  pod_provider_auth: "O fornecedor de impressão recusou as credenciais configuradas.",
  pod_provider_rate_limited:
    "O fornecedor de impressão limitou os pedidos. Aguarde um pouco e tente de novo.",
  pod_quote_not_attempted: "Este destino não foi cotado nesta chamada. Tente de novo.",
  pod_quote_recent: "Já existe uma cotação recente para este destino.",
  pod_provider_rejected: "O fornecedor de impressão recusou o pedido de cotação.",
  pod_provider_unavailable:
    "O fornecedor de impressão está indisponível no momento. Tente novamente em instantes.",
  order_files_in_use:
    "Os anexos do pedido estão em uso por arquivos de impressão e não podem ser apagados.",
  print_file_not_found: "Arquivo de impressão não encontrado.",
  print_file_not_ready: "O arquivo de impressão não está pronto para este uso.",
  print_source_not_found: "A imagem de origem não foi encontrada ou não está ativa.",
  price_not_found: "Preço não encontrado.",
  price_currency_mismatch: "A moeda do preço é diferente da moeda do mercado.",
  variant_not_external: "Só variações de produção externa podem ter preço ativo em um mercado.",
  pod_link_not_verified: "O vínculo com o fornecedor de impressão ainda não foi verificado.",
  pod_destination_not_verified: "O destino deste mercado ainda não foi verificado no vínculo.",
  pod_provider_not_production:
    "O fornecedor de impressão precisa estar ativo e em produção para este mercado.",
  pod_product_uid_mismatch: "O produto da cotação é diferente do produto do vínculo.",
  cost_unknown: "Custo por apurar: registre uma cotação completa para este destino.",
  cost_currency_mismatch: "A moeda da cotação de custo é diferente da moeda do mercado.",
  quote_sandbox: "A cotação é de teste (sandbox) e não vale para ativar preço neste mercado.",
  tax_not_modeled: "O imposto deste mercado ainda não está modelado na margem.",
  quote_manual: "Cotação manual não serve para ativar preço: use uma cotação do fornecedor.",
  quote_stale: "A cotação de custo está vencida: registre uma cotação nova.",
  shipping_rate_missing: "O mercado usa frete fixo por zona, mas não há tarifa fixa ativa.",
  price_active_exists:
    "Há preço ativo para esta variação: retire o preço antes de fazer esta mudança.",
  margin_unset: "A margem mínima do mercado ainda não foi definida.",
  margin_impossible: "Com a margem mínima e a taxa do método, nenhum preço cobre o custo.",
  margin_below_minimum:
    "O preço está abaixo do custo, frete, taxa do método e margem mínima. Veja o valor em falta no cálculo.",
  multi_currency_not_ready:
    "Há mais de uma moeda ativa e a liberação de várias moedas não foi feita.",
  currency_not_released: "Esta moeda ainda não foi liberada para a loja.",
  fx_buffer_unknown: "A margem de câmbio das moedas não base ainda não foi definida.",
  fx_rate_missing: "Não há taxa de câmbio de referência para esta moeda.",
  currency_mismatch: "A moeda do pagamento, do recebível e do pedido precisa ser a mesma.",
  currency_immutable: "A moeda de um registro de dinheiro não pode ser alterada.",
  currency_not_base: "Vendas de feira e do PDV, e pedidos de feira, só aceitam a moeda base.",
  terms_invalid: "Pagamento antecipado só vale para pedidos da loja.",
  order_charge_invalid: "A cobrança do pedido (frete, imposto ou taxa) não é válida.",
  order_charge_duplicate: "O pedido já tem uma cobrança deste tipo.",
  order_charge_amount_invalid:
    "O valor da cobrança do pedido precisa ser um número inteiro de centavos.",
  order_charges_immutable: "As cobranças de um pedido não podem ser alteradas nem apagadas.",
  shop_order_invalid: "Os dados do pedido da loja não são válidos.",

  payments_origin_check: "Pagamento por gateway exige fornecedor e referência; manual não os tem.",
  payments_provider_ref_uniq: "Já existe um pagamento com esta referência do fornecedor.",
  payments_source_check: "A origem do pagamento precisa ser manual ou gateway.",
  payments_provider_check: "O fornecedor do pagamento precisa ter entre 1 e 40 caracteres.",
  payments_provider_lower_check: "O fornecedor do pagamento precisa estar em minúsculas.",
  payments_external_ref_check: "A referência do fornecedor precisa ter entre 1 e 200 caracteres.",
  payments_method_detail_check:
    "Os detalhes do método precisam ser um objeto de até 2000 caracteres.",

  payment_method_missing: "O mercado não tem nenhum método de pagamento habilitado.",
  payment_fee_unknown: "A taxa de um método habilitado ainda não foi definida na moeda do mercado.",
  payment_method_not_found: "Método de pagamento não encontrado.",
  payment_method_not_allowed: "Este método de pagamento não é permitido neste país ou moeda.",
  quote_input_invalid: "Carrinho inválido: confira os itens e as quantidades.",
  catalog_input_invalid: "Busca inválida: confira o texto e a página pedida.",
  destination_not_served: "A loja ainda não envia para o seu país.",
  cart_empty: "O carrinho está vazio.",
  cart_quantity_invalid: "Indique uma quantidade inteira maior que zero.",
  cart_quantity_too_large: "Quantidade acima do máximo permitido por item.",
  price_unavailable: "Um dos itens não está disponível para compra neste país.",
  variant_not_sellable: "Um dos itens não pode ser enviado para este destino.",
  item_unavailable: "Este item não está disponível no momento.",
  unavailable: "Indisponível no momento. Tente novamente mais tarde.",
  variant_not_active: "A variação e o produto precisam estar ativos para ter preço em um mercado.",
  total_too_large: "O total do pedido, em centavos, ultrapassa o limite permitido.",
  gateway_record_immutable:
    "Este registro do gateway de pagamento não pode ser alterado nem apagado.",
  gateway_record_invalid: "Os dados do registro do gateway de pagamento não são válidos.",
  payment_state_transition_invalid: "Esta mudança de estado não é permitida: o estado só avança.",
  payment_session_order_mismatch: "O pedido da sessão de pagamento não corresponde ao recebível.",
  refund_payment_mismatch: "O movimento de reembolso não corresponde ao reembolso do gateway.",
  gateway_payment_manual_blocked:
    "Pagamento recebido pelo gateway só pode ser devolvido por reembolso do gateway, não por lançamento manual.",
  refund_blocked_dispute:
    "Há uma disputa aberta ou perdida neste pagamento: o reembolso fica bloqueado até a decisão.",
  job_invalid: "Os dados da tarefa em segundo plano não são válidos.",
  job_not_found: "Tarefa em segundo plano não encontrada.",
  newsletter_email_column_missing: "Não foi possível apagar os dados de newsletter agora.",
  job_lock_lost: "A tarefa não está reservada para este processo.",
  payments_method_detail_keys_check:
    "Os detalhes do método só aceitam marca, país, tipo, final do cartão, carteira e rede, em texto curto.",
  payments_gateway_method_check: "Pagamento por gateway não pode ser em dinheiro.",
  payment_sessions_provider_external_uniq:
    "Já existe uma sessão de pagamento com esta referência do fornecedor.",
  payment_sessions_idempotency_uniq: "Já existe uma sessão de pagamento com esta chave.",
  payment_sessions_one_active_receivable_uniq:
    "Este recebível já tem uma sessão de pagamento ativa.",
  payment_sessions_one_active_checkout_uniq: "Este checkout já tem uma sessão de pagamento ativa.",
  payment_gateway_events_provider_event_uniq: "Este evento do gateway já foi recebido.",
  payment_refunds_idempotency_uniq: "Já existe um reembolso com esta chave.",
  payment_refunds_provider_external_uniq:
    "Já existe um reembolso com esta referência do fornecedor.",
  payment_disputes_provider_external_uniq: "Esta disputa já foi registrada.",
  payment_exceptions_dedupe_uniq: "Esta exceção de pagamento já foi registrada.",
  jobs_dedupe_key_uniq: "Já existe uma tarefa com esta chave.",
  payment_session_not_found: "Sessão de pagamento não encontrada.",
  payment_session_in_progress:
    "Há um pagamento em andamento nesta sessão. Aguarde a confirmação antes de gerar outro link.",
  payment_session_idempotency_conflict:
    "Esta chave já foi usada em outra sessão de pagamento, com dados diferentes.",
  gateway_event_not_found: "Evento do gateway de pagamento não encontrado.",
  payment_session_blocked_exception:
    "Há uma exceção de pagamento em aberto neste recebível. Resolva-a antes de gerar outro link de pagamento.",
  payment_session_not_attached: "A sessão de pagamento ainda não foi vinculada ao gateway.",
  payment_refund_not_found: "Reembolso do gateway não encontrado.",
  payment_refund_idempotency_conflict:
    "Esta chave já foi usada em outro reembolso, com dados diferentes.",
  payment_manual_blocked_exception:
    "Há uma exceção de pagamento em aberto neste recebível. Resolva-a antes de lançar um pagamento manual.",
  receivable_money_exception_open:
    "Há uma exceção de pagamento em aberto neste recebível. Resolva-a antes de reembolsar, estornar ou aumentar o valor devido.",
  payment_exception_not_found: "Exceção de pagamento não encontrada.",
  refund_gateway_unavailable:
    "O gateway de pagamento não está configurado. O reembolso não foi enviado.",
  refund_gateway_rejected:
    "O gateway recusou o reembolso. Confira o valor e o pagamento e tente de novo.",
  refund_outcome_unknown:
    "O gateway não respondeu a tempo. O reembolso ficou em verificação: não repita, o sistema confere sozinho.",
  refund_payment_unlinked:
    "Este recebimento não tem referência no gateway. O reembolso não foi enviado.",
  payments_effect_sign_check:
    "O efeito do movimento precisa ter o sinal do tipo: recebimento soma, reembolso subtrai.",
  shop_record_immutable: "Este registro da loja não pode ser alterado nem apagado.",
  invoice_order_invalid: "Só pedidos da loja que não estão cancelados podem receber fatura.",
  invoice_data_invalid:
    "Os dados da fatura não são válidos. Confira o número, a data e a referência.",
  invoice_document_invalid: "O documento precisa ser um PDF ativo anexado a este pedido.",
  invoice_duplicate: "Já existe um documento com esta série e este número.",
  invoice_already_registered:
    "Este pedido já tem uma fatura ativa. Anule-a antes de registrar outra.",
  invoice_date_invalid: "A data de emissão não pode ser futura nem anterior à criação do pedido.",
  invoice_has_credit_notes: "Esta fatura tem notas de crédito ativas. Anule-as primeiro.",
  attachment_in_use: "Este arquivo é o PDF de uma fatura registrada e não pode ser removido.",
  invoice_not_found: "Fatura não encontrada.",
  invoice_already_void: "Esta fatura já foi anulada.",
  invoice_credit_without_invoice: "A nota de crédito exige uma fatura registrada neste pedido.",
  pod_order_invalid: "Os dados do pedido de produção não são válidos.",
  pod_order_immutable: "Este registro de produção não pode mais ser alterado.",
  pod_state_invalid: "Esta mudança de estado da produção não é permitida.",
  pod_reference_invalid: "A referência do pedido de produção não confere com o pedido.",
  pod_item_invalid:
    "O item não pode entrar neste pedido de produção. Confira a quantidade e o arquivo de impressão.",
  pod_send_blocked:
    "O pedido não pode ser enviado à produção: confirme o pagamento e a situação do pedido.",
  pod_orders_active_uniq: "Este pedido já tem um pedido de produção ativo.",
  pod_orders_reference_uniq: "Já existe um pedido de produção com esta referência.",
  pod_file_unavailable: "Não foi possível gerar o link de um arquivo de impressão. Tente de novo.",
  pod_not_found_at_provider:
    "O fornecedor não confirmou o pedido. Confira no portal do fornecedor antes de reenviar.",
  pod_provider_failed: "O fornecedor de impressão marcou o pedido como falho.",
  pod_provider_canceled: "O pedido foi cancelado no fornecedor de impressão.",
  pod_send_failed: "O envio à produção falhou. Confira o pedido antes de tentar de novo.",
  pod_outcome_unknown: "O resultado do envio ainda não foi confirmado pelo fornecedor.",
  pod_create_called: "O pedido foi enviado ao fornecedor e aguarda a confirmação.",
  pod_send_actor_invalid: "Quem envia o pedido precisa de permissão para enviar à produção.",
  pod_send_reason_required: "Informe o motivo do envio manual (de 3 a 300 caracteres).",
  pod_input_invalid:
    "Os dados do pedido de produção não passaram na validação antes do envio. Corrija o pedido e tente de novo.",
  pod_recipient_invalid: "O pedido não tem um e-mail de contato para enviar à produção.",
  pod_shipment_method_missing:
    "Não há método de envio cotado para este destino. Atualize as cotações do fornecedor.",
  supply_external_locked:
    "Itens de produção externa não passam por preparo nem entrega manual: o envio é registrado no pedido de produção.",
  pod_tracking_invalid:
    "Informe a transportadora e o código de rastreio (o link, se houver, deve começar por https://).",
  pod_shipment_items_invalid:
    "As quantidades do envio não conferem com o que ainda falta enviar neste pedido.",
  pod_exception_actor_invalid:
    "Quem registra a ocorrência precisa de permissão para enviar à produção.",
  pod_exception_invalid:
    "Confira o número do pedido, o tipo e o texto (de 3 a 300 caracteres). O link de rastreio deve começar por https://.",
  pod_exception_not_found: "Ocorrência não encontrada.",
  pod_exception_resolved: "Esta ocorrência já foi resolvida.",
  pod_exception_log_full:
    "O histórico desta ocorrência chegou ao limite. Resolva e abra outra se precisar.",
  pod_event_invalid: "O evento recebido do fornecedor de impressão não é válido.",
  pod_event_not_found: "Evento do fornecedor de impressão não encontrado.",
  pod_event_reason_invalid: "Informe o motivo do reprocessamento (de 3 a 300 caracteres).",
  pod_event_terminal: "Este evento já foi concluído ou descartado e não pode ser reprocessado.",
  pod_resend_unconfirmed: "O reenvio precisa da confirmação da equipe.",
  pod_resend_not_allowed:
    "Só dá para reenviar um envio que falhou e que a Gelato não conhece. Atualize a lista e confira o estado.",
  pod_resend_search_required:
    "Antes de reenviar, é preciso consultar a Gelato pela referência anterior. Tente de novo.",
  pod_resend_found:
    "A Gelato já tem este pedido. Não reenvie: confira o estado no portal da Gelato.",
  pod_resend_blocked:
    "O reenvio não passou nas verificações do pedido. Nada foi enviado; atualize a lista e confira.",
  pod_reprint_unconfirmed: "A reimpressão precisa da confirmação da equipe.",
  pod_reprint_invalid: "Escolha o motivo da reimpressão e quem paga o custo.",
  pod_reprint_not_allowed:
    "Só dá para reimprimir um pedido que a Gelato já entregou. Atualize a tela e confira o estado.",
  pod_reprint_limit_reached:
    "Este pedido já atingiu o limite de reimpressões. Um administrador pode ajustar o limite.",
  pod_reprint_blocked:
    "A reimpressão não passou nas verificações do pedido. Nada foi enviado; atualize a tela e confira.",
  pod_reprint_limit_invalid: "O limite de reimpressões deve ficar entre 0 e 10.",
  dispute_evidence_not_found: "Disputa ou pacote de evidências não encontrado.",
  dispute_evidence_not_open:
    "A disputa não está mais aguardando resposta. Atualize a tela e confira o estado.",
  dispute_evidence_invalid:
    "Os dados do pacote de evidências não são válidos (observação de 3 a 300 caracteres).",
  dispute_evidence_limit: "Esta disputa já atingiu o limite de versões do pacote de evidências.",
  dispute_evidence_submitted: "O pacote desta disputa já foi enviado e não pode ser refeito.",
  dispute_evidence_stale: "Existe uma versão mais nova do pacote. Atualize a tela.",
  dispute_evidence_decided: "Este pacote já foi decidido e não aceita outra decisão.",
  dispute_evidence_overdue: "O prazo para enviar evidências desta disputa já venceu.",
  dispute_evidence_not_approved: "O pacote precisa estar aprovado para esta ação.",
  pod_exception_cost_invalid:
    "Confira o tipo, quem paga, o valor, a moeda e a observação do custo (de 3 a 300 caracteres).",
  dispute_evidence_too_large:
    "O pacote ficou grande demais. Fale com o suporte técnico antes de continuar.",
  pod_exception_cost_conflict:
    "Já existe um custo com esta chave e dados diferentes. Atualize a tela e registre de novo.",
  pod_exception_cost_currency:
    "A moeda do custo precisa ser a do pedido ou a da cobrança da Gelato.",
  pod_exception_cost_limit: "Esta ocorrência já tem o máximo de custos registrados.",
  pod_cancel_actor_invalid:
    "Quem cancela na Gelato precisa de permissão para cancelar pedidos de produção.",
  pod_cancel_unconfirmed: "O cancelamento precisa da confirmação da equipe.",
  pod_cancel_invalid: "Informe o motivo do cancelamento (de 3 a 300 caracteres).",
  pod_cancel_not_allowed:
    "Só dá para cancelar um pedido enviado ou aceito pela Gelato. Depois que entra em produção, o cancelamento não é mais possível por aqui.",
  pod_cancel_refund_blocked:
    "O reembolso só pode ser pedido depois que a Gelato confirmar o cancelamento.",
  pod_cancel_order_open:
    "Antes do reembolso, cancele o pedido no ERP: é o cancelamento do pedido que reduz o valor devido e libera o reembolso.",
  pod_cancel_refund_exists:
    "Já existe um reembolso para este cancelamento. Não dá para marcar como não cancelado.",
  pod_cancel_refund_nothing:
    "Não há valor a reembolsar neste pedido. Confira se o pedido foi ajustado e se já não foi reembolsado.",
  return_policy_invalid: "O país ou o prazo de devolução não é válido (de 1 a 365 dias).",
  return_window_unset: "Este país ainda não tem prazo de devolução definido.",
  return_window_expired: "O prazo de devolução deste país já terminou.",
  return_not_delivered: "O pedido ainda não consta como entregue.",
  return_country_missing: "O pedido não tem país de entrega válido.",
  return_order_invalid: "Este pedido não aceita devolução.",
  return_items_invalid: "Escolha itens e quantidades válidos para devolver.",
  return_custom_excluded: "Itens personalizados não entram em devolução.",
  return_quantity_exceeds: "A quantidade ultrapassa o que ainda pode ser devolvido.",
  return_not_found: "Devolução não encontrada.",
  return_state_invalid: "Esta mudança de estado da devolução não é permitida.",
  return_record_immutable: "Esta devolução não pode mais ser alterada.",
  return_reason_invalid: "Informe o motivo da devolução (de 3 a 300 caracteres).",
  return_decision_invalid:
    "Os dados da decisão não são válidos (observação de 3 a 300 caracteres).",
  return_refund_exceeds_lines: "O valor do reembolso ultrapassa o valor dos itens devolvidos.",
  return_refund_not_ready: "A devolução precisa estar recebida para pedir o reembolso.",
  return_refund_nothing: "Não há valor a reembolsar nesta devolução.",
  return_refund_actor_invalid: "Sem permissão para pedir o reembolso desta devolução.",
  return_refund_mismatch: "O reembolso não corresponde a esta devolução.",
  return_refund_open: "Já existe um reembolso em andamento para esta devolução.",
  store_paused: "A loja está em pausa. Tente novamente mais tarde.",
  custom_order_required: "Esta encomenda não é um pedido personalizado.",
  quote_not_accepted: "O orçamento atual ainda não foi aceito pelo cliente.",
  quote_total_mismatch:
    "O valor a receber não confere com o orçamento aceito. Revise a encomenda antes de gerar o link.",
  payment_not_due: "Não há valor a receber nesta encomenda.",
  order_not_open: "A encomenda precisa estar confirmada e em andamento.",
  request_customer_required: "Crie o cliente a partir do pedido antes de vincular a encomenda.",
  request_already_converted: "Este pedido já está vinculado a outra encomenda.",
  request_order_mismatch: "O cliente da encomenda é diferente do cliente do pedido.",
  request_linked:
    "Este pedido já virou uma encomenda: o estado dele não pode mais ser alterado aqui.",
  order_already_linked: "Esta encomenda já está vinculada a outro pedido.",
  analytics_invalid: "O período ou o evento de estatística não é válido.",
  analytics_country_not_empty:
    "A migração dos países das estatísticas foi interrompida: há contadores por produto ou coleção.",
  analytics_purge_invalid: "O limite da limpeza de estatísticas da loja não é válido.",
  ops_panel_invalid: "O período do painel é inválido. Escolha entre 1 e 365 dias.",
  cap_reached: SHOP_CAP_REACHED_MESSAGE,
  fx_rate_invalid: "A taxa de câmbio informada não é válida.",
  cart_not_found: "Carrinho não encontrado.",
  cart_item_not_found: "Este item não está no carrinho.",
  tracking_purge_invalid: "O limite da limpeza de códigos de acompanhamento não é válido.",
  customer_credential_protected: "O acesso por código de e-mail não pode ser removido.",
  customer_purge_invalid: "O limite da limpeza de dados de acesso de clientes não é válido.",
  waitlist_invalid: "Os dados da lista de espera não são válidos.",
  waitlist_consent_required: "É preciso aceitar o aviso para entrar na lista de espera.",
  newsletter_invalid: "Os dados da newsletter não são válidos.",
  newsletter_consent_required: "É preciso aceitar o aviso para se inscrever na newsletter.",
  newsletter_purge_invalid: "O limite da limpeza da newsletter não é válido.",
  email_event_invalid: "O evento de e-mail não é válido.",
  email_suppression_invalid: "Os dados da supressão de e-mail não são válidos.",
  email_events_purge_invalid: "O limite da limpeza de eventos de e-mail não é válido.",
  jobs_purge_invalid: "O limite da limpeza de tarefas não é válido.",
  support_invalid: "Os dados do pedido de suporte não são válidos.",
  support_not_found: "Pedido de suporte não encontrado.",
  support_closed: "Este pedido de suporte está fechado. Reabra-o para responder.",
  support_status_invalid: "Esta mudança de estado do pedido de suporte não é permitida.",
  support_assignee_invalid: "Esta pessoa não pode receber pedidos de suporte.",
  support_attachment_limit: "O pedido de suporte atingiu o máximo de imagens.",
  funnel_invalid: "O evento de navegação não é válido.",
  waitlist_purge_invalid: "O limite da limpeza da lista de espera não é válido.",
  cart_purge_invalid: "O limite da limpeza de carrinhos não é válido.",
  cart_immutable: "A identificação do carrinho não pode ser alterada.",
  account_required: "Entre na sua conta para continuar.",
  cart_not_claimed: "O carrinho ainda não está associado à sua conta. Tente novamente.",
  cart_handle_limit: "O carrinho atingiu o máximo de dispositivos associados.",
  cart_token_conflict: "A identificação do carrinho já está em uso.",
  cart_token_invalid: "A identificação do carrinho não é válida.",
  product_slug_immutable: "O endereço do produto não pode ser alterado nem removido.",
  product_slug_locale_invalid: "O idioma do endereço do produto não é válido.",
  cart_market_mismatch: "O país do carrinho não corresponde ao mercado.",
  cart_too_many_lines: "O carrinho atingiu o máximo de itens diferentes.",
  checkout_record_invalid: "Os dados do checkout não são válidos.",
  checkout_lines_invalid: "As linhas do checkout não são válidas ou não somam o subtotal.",
  checkout_immutable:
    "O checkout não pode ser alterado: só o estado, a data de pagamento e o pedido mudam.",
  checkout_state_transition_invalid: "Esta mudança de estado do checkout não é permitida.",
  checkout_session_missing:
    "O checkout só aguarda pagamento com uma sessão de pagamento ativa, com o mesmo valor e moeda.",
  payment_session_checkout_mismatch:
    "A sessão de pagamento precisa ter o total e a moeda do checkout.",
  legal_version_invalid: "A versão do documento legal não é válida.",
  legal_version_duplicate: "Já existe uma versão com este rótulo para este documento e idioma.",
  legal_document_versions_label_uniq:
    "Já existe uma versão com este rótulo para este documento e idioma.",
  shop_checkouts_idempotency_uniq: "Já existe um checkout com esta chave.",
  shop_checkouts_order_uniq: "Este pedido já está ligado a outro checkout.",
  shop_carts_token_hash_uniq: "Já existe um carrinho com esta identificação.",
  rate_limit_invalid: "Os parâmetros do limite de tentativas não são válidos.",
  terms_not_accepted: "Para continuar, aceite os termos de compra.",
  checkout_ship_to_invalid: "Confira o endereço de entrega: faltam dados ou há campos inválidos.",
  checkout_customer_invalid: "Confira o nome e o e-mail informados.",
  checkout_blocked: "Indisponível no momento. Tente novamente mais tarde.",
  shipping_method_unavailable: "Esta opção de envio já não está disponível. Escolha outra opção.",
  shipping_price_changed: "O preço do envio mudou. Confira o novo total antes de pagar.",
  shipping_quote_stale: "A cotação de envio expirou. Confira as opções de envio atualizadas.",
  shipping_quote_immutable: "A cotação de envio guardada não pode ser alterada.",
  shipping_method_invalid: "A opção de envio escolhida não é válida.",
  order_shipping_immutable: "O método de envio do pedido não pode ser alterado desta forma.",
  checkout_expired: "Esta tentativa de pagamento expirou. Volte ao carrinho e comece de novo.",
  checkout_idempotency_conflict: "Esta tentativa pertence a outro carrinho. Comece de novo.",
  checkout_not_found: "Checkout não encontrado.",
  checkout_not_in_review: "Este checkout não tem pagamento em revisão para resolver.",
  checkout_live: "O checkout ainda está ativo; aguarda que expire antes de resolver.",
  order_status_terminal: "Uma encomenda expirada ou falhada não pode mudar de estado.",
  cart_changed: "O carrinho mudou. Confira os itens e tente de novo.",
  checkout_in_progress: "Há um pagamento em andamento para este carrinho. Aguarde a confirmação.",
  checkout_sweep_invalid: "O limite da limpeza de checkouts não é válido.",
  amount_mismatch: "O valor recebido não confere com o total do checkout.",
  settle_total_mismatch: "O total do pedido não confere com o total do checkout.",
  settle_order_state: "A encomenda criada pelo checkout não ficou confirmada.",
  settle_promote_failed: "Não foi possível confirmar a encomenda que aguardava pagamento.",
  settle_session_unattached:
    "A sessão de pagamento do checkout ainda não foi vinculada ao gateway.",
  settle_facts_invalid: "Os dados do pagamento do checkout não são válidos.",
  review_token_invalid: "Este link de avaliação não é válido ou já foi utilizado.",
  review_rating_invalid: "Escolha uma nota de 1 a 5.",
  review_body_invalid: "Escreva a avaliação com até 2.000 caracteres.",
  review_not_found: "Avaliação não encontrada.",
  review_reason_invalid: "Indique o motivo da rejeição, com 3 a 500 caracteres.",
  review_status_invalid: "Estado de avaliação inválido.",
  review_transition_invalid: "Esta avaliação já está neste estado ou foi apagada.",
  review_dispatch_invalid: "O limite do envio de pedidos de avaliação não é válido.",
  review_sweep_invalid: "O limite da verificação de pedidos de avaliação não é válido.",
  "violates RESTRICT setting of foreign key": "Não é possível excluir: o registro está em uso.",
};

export const dbErrorMessage = (raw: string, fallback = "Não foi possível salvar a alteração.") => {
  const code = Object.keys(messages).find((key) => raw.includes(key));
  return code ? (messages[code] ?? fallback) : fallback;
};

export type ErrorCode =
  | "denied"
  | "not_found"
  | "conflict"
  | "in_use"
  | "invalid"
  | "unavailable"
  | "account_required"
  | "cart_not_claimed"
  | "cart_handle_limit"
  | "cart_token_conflict"
  | "cart_changed"
  | "checkout_in_progress"
  | "awaiting_limit"
  | "shipping_price_changed"
  | "shipping_quote_stale"
  | "shipping_method_unavailable"
  | "unknown";

const PASSTHROUGH_CODES: readonly string[] = [
  "account_required",
  "cart_not_claimed",
  "cart_handle_limit",
  "cart_token_conflict",
  "cart_changed",
  "checkout_in_progress",
  "awaiting_limit",
  "shipping_price_changed",
  "shipping_quote_stale",
  "shipping_method_unavailable",
];

const deniedKeys = [
  "forbidden",
  "not_allowed",
  "not_authenticated",
  "admin_only_action",
  "_requires_permission",
];

export const dbErrorCode = (raw: string): ErrorCode => {
  const key = Object.keys(messages)
    .filter((candidate) => raw.includes(candidate))
    .sort((a, b) => b.length - a.length)[0];
  if (!key) return raw.includes("foreign key") ? "in_use" : "unknown";
  if (PASSTHROUGH_CODES.includes(key)) return key as ErrorCode;
  if (deniedKeys.some((denied) => key.includes(denied))) return "denied";
  if (key.endsWith("_not_found")) return "not_found";
  if (key === "version_conflict" || key.endsWith("_uniq") || key.endsWith("_key")) {
    return "conflict";
  }
  if (key.includes("_in_use") || key.includes("foreign key") || key.endsWith("_fkey")) {
    return "in_use";
  }
  return "invalid";
};
