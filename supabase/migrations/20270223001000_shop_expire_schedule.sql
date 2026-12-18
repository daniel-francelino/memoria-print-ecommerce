-- Enqueues the shop.expire job every 10 minutes through pg_cron, bucketed so one run exists per window.
-- The queue is drained by POST /api/jobs/tick, called every minute by the external memoria-print-api service.

do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'shop-expire') then
    perform cron.unschedule('shop-expire');
  end if;
  perform cron.schedule(
    'shop-expire',
    '*/10 * * * *',
    $cmd$select public.jobs_enqueue('shop.expire', 'shop.expire:' || floor(extract(epoch from now()) / 600)::bigint::text)$cmd$
  );
exception
  when undefined_file or feature_not_supported or insufficient_privilege or invalid_schema_name or undefined_table then
    raise notice 'pg_cron unavailable (%): enqueue shop.expire (every 10 min) another way.', sqlerrm;
end $$;
