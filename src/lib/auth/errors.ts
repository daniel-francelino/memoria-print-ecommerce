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
    "Esta variação foi alterada por outra pessoa entretanto. Recarregue a página para ver as alterações.",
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
