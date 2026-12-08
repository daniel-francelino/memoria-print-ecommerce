insert into public.actions (key, module, description, admin_only, requires) values
  ('pod.store_manage', 'pod', 'Criar, atualizar, desconectar e excluir produtos da loja Gelato e escolher a imagem de impressão',
   false, '{pod.view,pod.link}'),
  ('pod.store_publish', 'pod', 'Publicar na Gelato um produto da loja já criado como rascunho',
   false, '{pod.store_manage}')
on conflict (key) do nothing;
