-- Product reviews, phase 1: moderation permission. Not granted to any role; the system admin role passes through is_admin().
insert into public.actions (key, module, description, admin_only, requires) values
  ('orders.moderate_reviews', 'orders', 'Moderar avaliações de produtos (aprovar, rejeitar, apagar)', false, '{orders.view}')
on conflict (key) do nothing;
