-- Customers: an optional birthday, to remember the people who buy.

alter table public.customers
  add column birth_date date
    check (birth_date is null or (birth_date >= date '1900-01-01' and birth_date <= current_date));

-- Changing the birthday is changing the contact: same permission as the other fields.
create or replace function public.customers_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    if new.status is distinct from old.status then
      if new.status = 'archived' and not public.has_action('customers.delete') then
        raise exception 'forbidden';
      end if;
      if new.status = 'active' and not public.has_action('customers.update') then
        raise exception 'forbidden';
      end if;
    end if;
    if (new.name, new.email, new.phone, new.phone_country, new.birth_date, new.address_recipient,
        new.address_line1, new.address_line2, new.postal_code, new.city, new.country, new.source_id,
        new.source_ref, new.notes)
       is distinct from
       (old.name, old.email, old.phone, old.phone_country, old.birth_date, old.address_recipient,
        old.address_line1, old.address_line2, old.postal_code, old.city, old.country, old.source_id,
        old.source_ref, old.notes)
       and not public.has_action('customers.update') then
      raise exception 'forbidden';
    end if;
  end if;
  return new;
end $$;
