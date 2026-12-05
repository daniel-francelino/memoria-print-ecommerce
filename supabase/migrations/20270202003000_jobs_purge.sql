-- Jobs retention (implementation plan A9, gate item L22). Existing migrations are untouched. Nothing here is executed against a database yet.
--   * jobs_purge(p_limit): service role only. Deletes finished jobs in batches: state 'done' older than 30 days (completed_at) and state 'dead' older
--     than 90 days (updated_at). queued, running and failed jobs are never touched. Returns the number of rows deleted.
--   * jobs are append-only: jobs_no_delete_trg blocked every delete. It is replaced by jobs_delete_guard, which allows a delete only inside jobs_purge
--     (transaction-local setting app.jobs_purge) and only for a done or dead row. Truncate stays blocked.
--   * Deleting a job frees its dedupe_key. Consequence: a producer that enqueues the same key again after the retention would create a new job.
--   Error codes: jobs_purge_invalid, gateway_record_immutable.

create function public.jobs_delete_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('app.jobs_purge', true), '') = 'on' and old.state in ('done', 'dead') then
    return old;
  end if;
  raise exception 'gateway_record_immutable';
end $$;

drop trigger jobs_no_delete_trg on public.jobs;
create trigger jobs_no_delete_trg
  before delete on public.jobs for each row execute function public.jobs_delete_guard();

create function public.jobs_purge(p_limit int) returns int
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'jobs_purge_invalid';
  end if;
  perform set_config('app.jobs_purge', 'on', true);
  with doomed as (
    select id from public.jobs
     where (state = 'done' and completed_at < now() - interval '30 days')
        or (state = 'dead' and updated_at < now() - interval '90 days')
     order by updated_at limit p_limit
  )
  delete from public.jobs j using doomed d where j.id = d.id;
  get diagnostics n = row_count;
  perform set_config('app.jobs_purge', 'off', true);
  return n;
end $$;

revoke all on function public.jobs_delete_guard() from public, anon, authenticated;
revoke all on function public.jobs_purge(int) from public, anon, authenticated;
grant execute on function public.jobs_purge(int) to service_role;
