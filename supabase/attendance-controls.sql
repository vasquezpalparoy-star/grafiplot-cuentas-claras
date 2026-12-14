-- Deploy only to Cuentas Claras, AFTER owner-clock-hours.sql.
-- Back up current RPC definitions; test on a clone before changing production.
begin;

do $$
begin
 if to_regclass('app_private.worker_attendance_events') is null
 or to_regprocedure('public.grafiplot_worker_action(text,text,jsonb)') is null
 or to_regprocedure('public.grafiplot_worker_status(text)') is null
 or to_regprocedure('app_private.device_allowed()') is null
 or to_regprocedure('app_private.owner_clock_hours(date,date)') is null then
   raise exception 'La versión instalada de Cuentas Claras no coincide con esta actualización';
 end if;
end $$;

create table app_private.staff_pin (
 worker_id text primary key,
 salt text not null,
 digest bytea not null,
 failures int not null default 0,
 blocked_until timestamptz
);
create table app_private.staff_pin_secret (
 singleton boolean primary key check(singleton),
 pepper text not null
);
insert into app_private.staff_pin_secret values(true,gen_random_uuid()::text||gen_random_uuid()::text);

create table app_private.staff_exit_correction (
 id bigint generated always as identity primary key,
 worker_id text not null,
 report_date date not null,
 shift smallint not null check(shift in (1,2)),
 prior_exit timestamptz,
 corrected_exit timestamptz not null,
 reason text not null check(length(reason) between 5 and 240),
 actor uuid not null,
 changed_at timestamptz not null default clock_timestamp()
);
create index staff_exit_by_shift on app_private.staff_exit_correction(worker_id,report_date,shift,id desc);
alter table app_private.staff_pin enable row level security;
alter table app_private.staff_pin_secret enable row level security;
alter table app_private.staff_exit_correction enable row level security;
revoke all on app_private.staff_pin, app_private.staff_pin_secret, app_private.staff_exit_correction from public,anon,authenticated;

create function app_private.owner_staff_pin(p_worker text,p_pin text) returns boolean
language plpgsql security definer set search_path='' as $$
declare s text:=gen_random_uuid()::text; pepper text;
begin
 if auth.uid() is null or app_private.device_allowed() is distinct from true then
   raise exception 'Acceso denegado' using errcode='42501';
 end if;
 if p_pin is null or p_pin !~ '^[0-9]{4}$' then raise exception 'El PIN debe tener cuatro números'; end if;
 if not exists(select 1 from public.cuentas_claras_state c,
  lateral jsonb_array_elements(coalesce(c.data->'workers','[]'::jsonb)) w
  where c.id=1 and w->>'id'=p_worker and w->>'active'='true') then
   raise exception 'Selecciona un trabajador activo';
 end if;
 select k.pepper into strict pepper from app_private.staff_pin_secret k;
 insert into app_private.staff_pin(worker_id,salt,digest) values(p_worker,s,sha256(convert_to(pepper||s||p_pin,'UTF8')))
 on conflict(worker_id) do update set (salt,digest,failures,blocked_until)=(excluded.salt,excluded.digest,0,null);
 return true;
end $$;

create function app_private.owner_correct_exit(p_worker text,p_date date,p_shift smallint,p_time time,p_reason text) returns boolean
language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); first_at timestamptz; original_exit timestamptz; next_exit timestamptz;
begin
 if actor_id is null or app_private.device_allowed() is distinct from true then
   raise exception 'Acceso denegado' using errcode='42501';
 end if;
 if p_worker is null or p_date is null or p_shift is null or p_shift not in (1,2) or p_time is null
 or extract(second from p_time)<>0 or p_time>=time '24:00' or length(btrim(coalesce(p_reason,''))) not between 5 and 240
 then raise exception 'Completa la salida y el motivo de la corrección'; end if;
 perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(p_worker,p_date,p_shift)::text,3401));
 select min(recorded_at) filter(where event='entrada'),min(recorded_at) filter(where event='salida')
 into first_at,original_exit from app_private.worker_attendance_events
 where worker_id=p_worker and report_date=p_date and shift=p_shift;
 if first_at is null then raise exception 'Este turno no tiene una entrada registrada'; end if;
 -- Same local date only. Do not silently assume a next-day departure.
 next_exit:=(p_date+p_time) at time zone 'America/Lima';
 if date_trunc('minute',first_at)>next_exit or next_exit>clock_timestamp() then
   raise exception 'La salida no puede ser anterior a la entrada ni posterior a la hora actual';
 end if;
 select coalesce((select c.corrected_exit from app_private.staff_exit_correction c
   where c.worker_id=p_worker and c.report_date=p_date and c.shift=p_shift order by c.id desc limit 1),original_exit)
 into original_exit;
 insert into app_private.staff_exit_correction(worker_id,report_date,shift,prior_exit,corrected_exit,reason,actor)
 values(p_worker,p_date,p_shift,original_exit,next_exit,btrim(p_reason),actor_id);
 return true;
end $$;

-- Preserve the old owner report and staff RPCs for rollback; they no longer have direct client grants.
alter function app_private.owner_clock_hours(date,date) rename to owner_clock_hours_original;
alter function public.grafiplot_worker_action(text,text,jsonb) rename to grafiplot_worker_action_original;
alter function public.grafiplot_worker_status(text) rename to grafiplot_worker_status_original;
revoke all on function app_private.owner_clock_hours_original(date,date),
 public.grafiplot_worker_action_original(text,text,jsonb),public.grafiplot_worker_status_original(text) from public,anon,authenticated;
do $$
begin
 if to_regprocedure('app_private.worker_action(text,text,jsonb)') is not null then
  execute 'revoke all on function app_private.worker_action(text,text,jsonb) from public,anon,authenticated';
 end if;
end $$;

create function app_private.corrected_staff_marks(p_marks jsonb,p_since date,p_date date,p_owner boolean) returns jsonb
language sql stable security invoker set search_path='' as $$
 with corrections as (
  select distinct on (worker_id,report_date,shift) worker_id,report_date,shift,corrected_exit,reason
  from app_private.staff_exit_correction where report_date between p_since and p_date
  order by worker_id,report_date,shift,id desc
 ), items as (
  select j.value as mark from jsonb_array_elements(coalesce(p_marks,'[]'::jsonb)) j
  where j.value->>'event'<>'salida' or not exists (
   select 1 from corrections c where c.worker_id=j.value->>'workerId'
   and c.shift::text=j.value->>'shift' and c.report_date::text=coalesce(j.value->>'date',p_date::text)
  )
  union all
  select jsonb_build_object('workerId',c.worker_id,'shift',c.shift,'date',c.report_date,
    'event','salida','at',c.corrected_exit,'time',to_char(c.corrected_exit at time zone 'America/Lima','HH24:MI'))
    || case when p_owner then jsonb_build_object('correctionReason',c.reason) else '{}'::jsonb end
  from corrections c
 )
 select coalesce(jsonb_agg(mark) filter(where mark is not null),'[]'::jsonb) from items
$$;
-- jsonb concatenation needs an empty object for the employee view, never the audit reason.
-- The phone time list and owner list use the same corrected exit.
create function app_private.staff_status_secured(p_token text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare payload jsonb; d date:=(now() at time zone 'America/Lima')::date;
begin
 payload:=public.grafiplot_worker_status_original(p_token);
 if payload->>'authorized' is distinct from 'true' then return payload; end if;
 return payload || jsonb_build_object(
  'attendance',app_private.corrected_staff_marks(payload->'attendance',d,d,false),
  'pinWorkers',coalesce((select jsonb_agg(k.worker_id) from app_private.staff_pin k
   where exists(select 1 from jsonb_array_elements(coalesce(payload->'workers','[]'::jsonb)) w where w->>'id'=k.worker_id)),'[]'::jsonb));
end $$;

create function app_private.staff_action_secured(p_token text,p_action text,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare wid text:=p_payload->>'workerId'; digits text:=p_payload->>'pin'; d date; sh smallint;
 saved app_private.staff_pin%rowtype; pepper text;
begin
 if p_action is distinct from 'asistencia' then
  return public.grafiplot_worker_action_original(p_token,p_action,p_payload);
 end if;
 if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'Dispositivo inválido'; end if;
 perform 1 from app_private.worker_access where token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex') for share;
 if not found then raise exception 'Celular no autorizado' using errcode='42501'; end if;
 if wid is null or (p_payload->>'date') is null or p_payload->>'date'<>(now() at time zone 'America/Lima')::date::text
 or coalesce(p_payload->>'shift','') not in ('1','2') or coalesce(p_payload->>'event','') not in ('entrada','salida') then
  raise exception 'Marcación inválida';
 end if;
 d:=(p_payload->>'date')::date; sh:=(p_payload->>'shift')::smallint;
 perform pg_advisory_xact_lock(hashtextextended(jsonb_build_array(wid,d,sh)::text,3401));
 select * into saved from app_private.staff_pin k where k.worker_id=wid for update;
 if found then
  if saved.blocked_until>clock_timestamp() then return jsonb_build_object('pinError','Demasiados intentos. Espera 15 minutos.'); end if;
  if saved.blocked_until is not null then saved.failures:=0; end if;
  if digits is null or digits !~ '^[0-9]{4}$' then return jsonb_build_object('pinError','Ingresa tu PIN de cuatro dígitos.'); end if;
  select k.pepper into strict pepper from app_private.staff_pin_secret k;
  if saved.digest is distinct from sha256(convert_to(pepper||saved.salt||digits,'UTF8')) then
   update app_private.staff_pin set failures=saved.failures+1,
    blocked_until=case when saved.failures>=4 then clock_timestamp()+interval '15 minutes' else null end where worker_id=wid;
   return jsonb_build_object('pinError',case when saved.failures>=4 then 'Demasiados intentos. Espera 15 minutos.' else 'PIN incorrecto.' end);
  end if;
  update app_private.staff_pin set failures=0,blocked_until=null where worker_id=wid;
 end if;
 if p_payload->>'event'='salida' and exists(select 1 from app_private.staff_exit_correction c where c.worker_id=wid and c.report_date=d and c.shift=sh) then
  return jsonb_build_object('pinError','La salida ya fue registrada por administración.');
 end if;
 -- Never pass PIN through to the existing attendance writer or event history.
 return public.grafiplot_worker_action_original(p_token,p_action,p_payload-'pin');
end $$;

create function app_private.owner_clock_hours(p_since date,p_date date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare payload jsonb;
begin
 payload:=app_private.owner_clock_hours_original(p_since,p_date);
 return jsonb_set(payload,'{marks}',app_private.corrected_staff_marks(payload->'marks',p_since,p_date,true));
end $$;

create or replace function public.grafiplot_owner_clock_hours(p_since date,p_date date) returns jsonb
 language sql stable security invoker set search_path='' as $$ select app_private.owner_clock_hours(p_since,p_date) $$;
create function public.grafiplot_owner_staff_pin(p_worker text,p_pin text) returns boolean
 language sql security invoker set search_path='' as $$ select app_private.owner_staff_pin(p_worker,p_pin) $$;
create function public.grafiplot_owner_correct_exit(p_worker text,p_date date,p_shift smallint,p_time time,p_reason text) returns boolean
 language sql security invoker set search_path='' as $$ select app_private.owner_correct_exit(p_worker,p_date,p_shift,p_time,p_reason) $$;
create function public.grafiplot_worker_action(p_token text,p_action text,p_payload jsonb) returns jsonb
 language sql security invoker set search_path='' as $$ select app_private.staff_action_secured(p_token,p_action,p_payload) $$;
create function public.grafiplot_worker_status(p_token text) returns jsonb
 language sql stable security invoker set search_path='' as $$ select app_private.staff_status_secured(p_token) $$;

revoke all on function app_private.corrected_staff_marks(jsonb,date,date,boolean),
 app_private.owner_clock_hours(date,date),app_private.owner_staff_pin(text,text),app_private.owner_correct_exit(text,date,smallint,time,text),
 app_private.staff_action_secured(text,text,jsonb),app_private.staff_status_secured(text),public.grafiplot_owner_clock_hours(date,date),
 public.grafiplot_owner_staff_pin(text,text),public.grafiplot_owner_correct_exit(text,date,smallint,time,text),
 public.grafiplot_worker_action(text,text,jsonb),public.grafiplot_worker_status(text) from public,anon,authenticated;
grant execute on function app_private.owner_clock_hours(date,date),app_private.owner_staff_pin(text,text),app_private.owner_correct_exit(text,date,smallint,time,text),
 public.grafiplot_owner_clock_hours(date,date),public.grafiplot_owner_staff_pin(text,text),public.grafiplot_owner_correct_exit(text,date,smallint,time,text) to authenticated;
grant execute on function app_private.staff_action_secured(text,text,jsonb),app_private.staff_status_secured(text),
 public.grafiplot_worker_action(text,text,jsonb),public.grafiplot_worker_status(text) to anon,authenticated;
notify pgrst,'reload schema';
commit;
