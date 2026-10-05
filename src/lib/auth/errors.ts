// The database raises error codes; the UI text is Portuguese.
const messages: Record<string, string> = {
  cannot_change_own_access: "Não pode alterar o seu próprio estado ou perfil.",
  last_admin_required: "Tem de existir pelo menos um administrador ativo.",
  not_allowed: "Não tem permissão para esta alteração.",
  role_not_assignable: "Não pode atribuir este perfil.",
  system_role_protected: "O perfil de administração é protegido e não pode ser alterado.",
  role_in_use: "Este perfil ainda está atribuído a utilizadores. Mude-lhes o perfil primeiro.",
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
  product_not_deletable: "Só é possível eliminar produtos em rascunho. Arquive-o em alternativa.",
  product_archived: "Este produto está arquivado e não aceita novas variações.",
  product_not_found: "Produto não encontrado.",
  variant_not_found: "Variação não encontrada.",
  limit_reached: "Foi atingido o limite de itens permitido.",
  attributes_locked:
    "Os atributos do produto já não podem mudar porque tem variações. Crie outro produto, se for preciso.",
  attribute_invalid: "Algum dos atributos escolhidos não pertence à categoria ou não está ativo.",
  session_invalid: "O upload expirou ou já não é válido. Carregue o ficheiro de novo.",
  media_in_use: "O ficheiro tem utilizações que impedem a eliminação.",
  media_not_found: "Ficheiro não encontrado.",
  media_unavailable:
    "Alguma das imagens escolhidas já não está disponível (arquivada, eliminada ou sem permissão para a escolher).",
  too_many_images: "Cada produto pode ter no máximo 10 imagens.",
  image_primary_required: "Escolha exatamente uma imagem principal.",
  product_images_pkey: "A mesma imagem não pode aparecer duas vezes na galeria.",
  version_conflict:
    "Estes dados foram alterados por outra pessoa entretanto. Recarregue a página para ver as alterações.",
  insufficient_stock:
    "Não há stock disponível suficiente (o stock reservado para outros pedidos não conta).",
  quantity_invalid: "Quantidade inválida. Use um valor positivo, com no máximo 3 casas decimais.",
  quantity_not_integer: "Este item só aceita quantidades inteiras.",
  count_below_reserved: "A contagem é inferior ao stock reservado. Resolva primeiro as reservas.",
  no_difference: "A contagem é igual ao saldo atual: não há nada a corrigir.",
  stock_item_not_found: "Item de stock não encontrado.",
  item_inactive: "Este item de stock está inativo.",
  movement_immutable: "Os movimentos confirmados não se alteram. Registe um estorno.",
  already_reversed: "Este movimento já foi estornado (ou é um estorno).",
  movement_automatic: "Este movimento veio de uma encomenda e só pode ser corrigido por ela.",
  stock_not_empty: "Só é possível inativar um item sem stock físico nem reservas.",
  stock_in_use: "A variação tem stock ou reservas: resolva-os antes de mudar o fornecimento.",
  unit_locked: "A unidade não pode mudar depois do primeiro movimento.",
  reservation_not_found: "Não existe reserva ativa para esta linha.",
  whole_minimum: "O mínimo tem de ser um número inteiro para unidades e folhas.",
  stock_items_name_uniq: "Já existe um item com este nome.",
  order_not_found: "Encomenda não encontrada.",
  order_closed: "Esta encomenda já está concluída ou cancelada.",
  order_locked: "Depois de confirmada, as linhas e o acordo já não se alteram diretamente.",
  status_invalid: "Esta ação não é possível no estado atual da encomenda.",
  customer_required: "Escolha o cliente antes de confirmar.",
  items_required: "Acrescente pelo menos uma linha antes de confirmar.",
  due_date_required: "Indique o prazo prometido antes de confirmar.",
  responsible_required: "Indique o responsável antes de confirmar.",
  terms_required: "Indique as condições de pagamento antes de confirmar.",
  contact_required: "Uma encomenda personalizada precisa de um email ou telemóvel do cliente.",
  address_required:
    "Para envio, o cliente precisa de morada completa (rua, código postal, localidade e país).",
  order_price_required: "Todas as linhas precisam de um valor superior a zero.",
  variant_unavailable: "Algum dos artigos já não está disponível para venda.",
  discount_requires_permission: "Sem permissão para aplicar descontos.",
  stage_invalid:
    "Esta etapa não é possível neste momento (siga a ordem: criação, aprovação, produção).",
  in_transit: "Há artigos em transporte: confirme a receção antes de cancelar.",
  reason_required: "Indique o motivo.",
  fulfillment_invalid: "Quantidades inválidas: só se entrega o que está preparado.",
  customers_email_check: "O email não é válido.",
  customers_phone_check: "O telemóvel não é válido. Use apenas números, espaços, + ( ) . / -",
  option_invalid:
    "As opções escolhidas não são válidas: use uma opção ativa por atributo, da categoria do produto.",
  required_option_missing: "Falta escolher uma opção num atributo obrigatório.",
  price_required: "O preço tem de ser superior a zero numa variação ativa de um produto ativo.",
  price_requires_permission: "Sem permissão para definir ou alterar preços.",
  cost_requires_permission: "Sem permissão para definir ou alterar custos.",
  // Database constraints (matched by name in the error message)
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
  "violates RESTRICT setting of foreign key": "Não é possível eliminar: o registo está em uso.",
};

export const dbErrorMessage = (raw: string, fallback = "Não foi possível guardar a alteração.") => {
  const code = Object.keys(messages).find((key) => raw.includes(key));
  return code ? (messages[code] ?? fallback) : fallback;
};
