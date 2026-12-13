-- Drops the address-level recipient name columns. The recipient name lives on the customer profile (20270217000100_customer_profile_names.sql).
-- Apply ONLY after 20270217000100 is applied and the application that no longer reads these columns is deployed.
-- Destroys data: customer_addresses.name / first_name / last_name. Their constraints go with them. The address functions recreated in 20270217000100
-- do not reference them. Production held 1 address with no name at 2026-12-12.

alter table public.customer_addresses
  drop column name,
  drop column first_name,
  drop column last_name;
