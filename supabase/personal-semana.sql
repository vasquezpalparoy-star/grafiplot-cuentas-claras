-- Read-only weekly attendance; only an existing authorized Cuentas Claras device can read.
begin;
create or replace function app_private.attendance_week_cc(p_from date,p_to date) returns jsonb
language plpgsql stable security definer set search_path='' as $week$
begin
 if app_private.device_allowed() is distinct from true then raise exception 'Acceso denegado' using errcode='42501'; end if;
 if p_from is null or p_to is null or not isfinite(p_from) or not isfinite(p_to) or p_to-p_from not between 0 and 6 then
  raise exception 'Elige un rango de hasta siete días' using errcode='22023';
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('workerId',e.worker_id,'date',e.report_date,'shift',e.shift,'event',e.event,'time',to_char(e.recorded_at at time zone 'America/Lima','HH24:MI'),'at',e.recorded_at) order by e.recorded_at,e.id) from app_private.worker_attendance_events e where e.report_date between p_from and p_to and e.shift in (1,2) and e.event in ('entrada','salida')),'[]'::jsonb);
end;
$week$;
revoke all privileges on function app_private.attendance_week_cc(date,date) from public,anon,authenticated;
grant execute on function app_private.attendance_week_cc(date,date) to authenticated;
create or replace function public.grafiplot_attendance_week(p_from date,p_to date) returns jsonb
language sql stable security invoker set search_path='' as $query$
 select app_private.attendance_week_cc(p_from,p_to);
$query$;
revoke all privileges on function public.grafiplot_attendance_week(date,date) from public,anon,authenticated;
grant execute on function public.grafiplot_attendance_week(date,date) to authenticated;
notify pgrst,'reload schema';
commit;
