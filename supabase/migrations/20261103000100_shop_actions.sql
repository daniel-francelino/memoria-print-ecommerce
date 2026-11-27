insert into public.actions (key, module, description, admin_only, requires) values
  ('markets.view', 'markets', 'Ver os mercados (países), os seus estados e critérios', false, '{}'),
  ('markets.configure', 'markets',
   'Editar parâmetros, preços, portes, impostos, métodos de pagamento e critérios dos mercados',
   false, '{markets.view}'),
  ('markets.switch', 'markets', 'Mudar o estado de um mercado: abrir, pausar e fechar um país',
   false, '{markets.view}'),
  ('shop.view', 'shop', 'Ver os pedidos e o funil da loja', false, '{}'),
  ('shop.manage', 'shop', 'Pausar a loja e alterar as configurações da loja', false, '{shop.view}'),
  ('payments.gateway', 'payments',
   'Ver sessões, eventos e exceções do gateway de pagamento e reprocessar eventos',
   false, '{payments.view}'),
  ('pod.view', 'pod', 'Ver vínculos, cotações e pedidos de impressão sob demanda', false, '{orders.view}'),
  ('pod.link', 'pod', 'Ligar variações ao fornecedor de impressão e gerar os arquivos de impressão',
   false, '{pod.view,variants.view}'),
  ('pod.send', 'pod', 'Enviar e reenviar pedidos ao fornecedor de impressão',
   false, '{pod.view,orders.view}'),
  ('pod.cancel', 'pod', 'Cancelar pedidos no fornecedor de impressão', false, '{pod.send}')
on conflict (key) do nothing;
