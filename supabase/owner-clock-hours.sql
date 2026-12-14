-- Run only in the existing Cuentas Claras database.
-- The existing staff write RPC, authorization and historical records are unchanged.
begin;
create or replace function app_private.owner_clock_hours(p_since date,p_date date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or app_private.device_allowed() is distinct from true then
    raise exception 'Acceso denegado' using errcode='42501';
  end if;
  if p_since is null or p_date is null or p_date-p_since not between 0 and 6 then
    raise exception 'Rango de fechas inválido' using errcode='22023';
  end if;
  return jsonb_build_object(
    'marks',coalesce((
      select jsonb_agg(jsonb_build_object('workerId',m.worker_id,'shift',m.shift,'event',m.event,
        'date',m.report_date,'time',to_char(m.recorded_at at time zone 'America/Lima','HH24:MI'),
        'at',m.recorded_at) order by m.recorded_at)
      from app_private.worker_attendance_events m
      where m.report_date between p_since and p_date and m.event in ('entrada','salida')
    ),'[]'::jsonb),
    'openShifts',coalesce((
      select jsonb_agg(distinct (s->>'shift')::int)
      from public.cuentas_claras_state c
      cross join lateral jsonb_array_elements(coalesce(c.data->'shifts','[]'::jsonb)) s
      where c.id=1 and s->>'date'=p_date::text and s->>'shift' in ('1','2')
        and s->>'counted' is null and coalesce(s->>'closed','false')<>'true'
    ),'[]'::jsonb)
  );
end $$;
create or replace function public.grafiplot_owner_clock_hours(p_since date,p_date date)
returns jsonb language sql stable security invoker set search_path='' as
$$ select app_private.owner_clock_hours(p_since,p_date) $$;
revoke all on function app_private.owner_clock_hours(date,date), public.grafiplot_owner_clock_hours(date,date) from public,anon,authenticated;
grant execute on function app_private.owner_clock_hours(date,date), public.grafiplot_owner_clock_hours(date,date) to authenticated;
notify pgrst, 'reload schema';
commit;
