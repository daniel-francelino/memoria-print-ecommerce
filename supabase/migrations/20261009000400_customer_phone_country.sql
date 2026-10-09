-- Customers: the phone is kept in the international format (+351912345678) together with the
-- country the person chose, so the screens can show it the way that country writes it. Matching
-- of duplicates keeps working: it compares digits (`phone_norm`), the last nine for long numbers.

alter table public.customers
  add column phone_country text
    check (phone_country is null or phone_country ~ '^[A-Z]{2}$');

-- A country only makes sense next to a number.
alter table public.customers
  add constraint customers_phone_country_needs_phone
    check (phone_country is null or phone is not null);

-- Numbers saved before this column existed: the country is known when they carry the code.
update public.customers
   set phone_country = case
         when phone like '+351%' then 'PT'
         when phone like '+55%'  then 'BR'
       end
 where phone is not null and phone_country is null;

-- Changing the country of a phone is changing the contact: same permission as the other fields.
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
    if (new.name, new.email, new.phone, new.phone_country, new.address_recipient, new.address_line1,
        new.address_line2, new.postal_code, new.city, new.country, new.source_id, new.source_ref,
        new.notes)
       is distinct from
       (old.name, old.email, old.phone, old.phone_country, old.address_recipient, old.address_line1,
        old.address_line2, old.postal_code, old.city, old.country, old.source_id, old.source_ref,
        old.notes)
       and not public.has_action('customers.update') then
      raise exception 'forbidden';
    end if;
  end if;
  return new;
end $$;
