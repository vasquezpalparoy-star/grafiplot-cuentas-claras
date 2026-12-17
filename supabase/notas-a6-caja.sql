-- Aplicar únicamente después de verificar un respaldo restaurable de Caja.
-- No modifica pedidos_pendientes ni las funciones de emisión/recojo.
begin;
create or replace function public.grafiplot_a6_caja_registrar(
 p_id uuid, p_tipo text, p_monto numeric, p_medio text, p_momento timestamptz,
 p_cliente text, p_deuda uuid, p_referencia text
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 d jsonb; rev integer; mov jsonb; deudas jsonb; vistos jsonb; registrado jsonb; deuda jsonb;
 evento jsonb; e jsonb; saldo numeric; turno integer; local_ts timestamp; fecha text; limite time;
 proveedor text; k text; cliente text;
begin
 if auth.uid() is null then raise exception 'Inicia sesión en Caja' using errcode='42501'; end if;
 cliente:=btrim(coalesce(p_cliente,''));
 proveedor:=btrim(coalesce(p_referencia,''));
 if p_id is null or p_tipo is null or p_tipo not in ('nota','cobro')
 or p_monto is null or not (p_monto between 0.01 and 9999999.99) or p_monto<>round(p_monto,2)
 or p_momento is null or not isfinite(p_momento) or p_momento>now()+interval '5 minutes'
 or length(cliente)>80 or length(proveedor)>60
 or (p_tipo='cobro' and p_medio is null)
 or (p_tipo='nota' and (p_deuda is not null or proveedor<>''))
 or (p_medio is not null and p_medio not in ('efectivo','yape'))
 or (proveedor<>'' and p_medio is distinct from 'yape') then
   raise exception 'Datos de caja inválidos' using errcode='22023';
 end if;
 -- Usa exactamente las políticas de lectura/escritura de Caja del usuario/dispositivo.
 select data,revision into d,rev from public.cuentas_claras_state where id=1 for update;
 if not found then raise exception 'La cuenta o PC no tiene acceso a Caja, o Caja no está inicializada' using errcode='42501'; end if;
 k:=p_id::text;
 local_ts:=p_momento at time zone 'America/Lima'; fecha:=local_ts::date::text;
 limite:=coalesce(nullif(d#>>'{settings,shift2Start}','')::time,time '16:00');
 turno:=case when local_ts::time>=limite then 2 else 1 end;
 evento:=jsonb_build_object('type',p_tipo,'amount',p_monto,'method',p_medio,'at',p_momento,'customer',cliente,'debtId',p_deuda,'reference',proveedor,'uid',auth.uid());
 vistos:=coalesce(d->'a6Events','{}'::jsonb);
 deudas:=coalesce(d->'a6Receivables','{}'::jsonb);
 mov:=coalesce(d->'entries','[]'::jsonb);
 registrado:=vistos->k;
 if registrado is not null then
  if registrado<>evento then raise exception 'La operación ya fue usada con datos distintos'; end if;
  return jsonb_build_object('ok',true,'id',p_id,'reused',true);
 end if;
 if p_medio is not null and exists (
  select 1 from jsonb_array_elements(coalesce(d->'shifts','[]'::jsonb)) s
  where s->>'date'=fecha and s->>'shift'=turno::text
    and (s->>'closed'='true' or (p_medio='efectivo' and s->>'counted' is not null))
 ) then raise exception 'Turno ya contado o cerrado; revisa Caja antes de sincronizar este cobro'; end if;
 if p_medio is not null and exists (
  select 1 from jsonb_array_elements(mov) x
  where x->>'date'=fecha and x->>'shift'=turno::text and x->>'method'=p_medio
   and not coalesce((x->>'excluded')::boolean,false) and (x->>'amount')::numeric>0
   and (x->>'concept' like 'Ventas del turno%' or x->>'concept' like 'Ventas en efectivo%'
        or x->>'concept' like 'Cobros Yape del turno%' or x->>'concept'='Yape anotado a mano')
   and not coalesce((x->>'cashCountAuto')::boolean,false) and coalesce(x->>'sourceId','')<>'sin-a6'
 ) then raise exception 'Hay un total manual del turno que podría incluir este cobro; concílialo en Caja'; end if;
 if p_medio='yape' and exists (
  select 1 from jsonb_array_elements(coalesce(d->'yape','[]'::jsonb)) y
  where y->>'date'=fecha and y->>'shift'=turno::text and y->>'kind'='cobro'
    and y->>'status'='incluido' and nullif(y->>'linkedEntryId','') is null
    and (y->>'amount')::numeric=p_monto
 ) then raise exception 'Ya hay un Yape del mismo importe en Caja; verifica el movimiento antes de registrarlo dos veces'; end if;
 if proveedor<>'' and exists(select 1 from jsonb_each(vistos) v where v.value->>'reference'=proveedor) then
   raise exception 'La operación Yape ya está registrada en Notas A6';
 end if;
 if p_tipo='nota' and p_medio is null then
  deudas:=jsonb_set(deudas,array[k],jsonb_build_object('id',k,'date',fecha,'customer',cliente,'total',p_monto,'paid',0));
 elsif p_medio is not null then
  if p_deuda is not null then
   deuda:=deudas->(p_deuda::text);
   if deuda is null then raise exception 'No se encontró la nota por cobrar en Caja'; end if;
   saldo:=(deuda->>'total')::numeric-(deuda->>'paid')::numeric;
   if p_monto>saldo then raise exception 'El abono supera el saldo por cobrar'; end if;
   deudas:=jsonb_set(deudas,array[p_deuda::text,'paid'],to_jsonb((deuda->>'paid')::numeric+p_monto));
  end if;
  e:=jsonb_build_object('id',k,'date',fecha,'shift',turno,'amount',p_monto,'kind','venta',
   'method',p_medio,'sourceId','a6:'||k,'concept',case when p_deuda is not null then 'Abono Notas A6 · '||coalesce(deuda->>'customer','') when p_tipo='nota' then 'Nota A6 · '||cliente else 'Cobro Notas A6' end);
  if proveedor<>'' then e:=e||jsonb_build_object('note','Operación Yape: '||proveedor); end if;
  mov:=mov||jsonb_build_array(e);
 end if;
 d:=d||jsonb_build_object('entries',mov,'a6Events',jsonb_set(vistos,array[k],evento),'a6Receivables',deudas,'revision',rev+1);
 update public.cuentas_claras_state set data=d,revision=rev+1,updated_at=now() where id=1 and revision=rev;
 if not found then raise exception 'Caja no confirmó el registro' using errcode='42501'; end if;
 return jsonb_build_object('ok',true,'id',p_id,'reused',false);
end $$;
revoke all on function public.grafiplot_a6_caja_registrar(uuid,text,numeric,text,timestamptz,text,uuid,text) from public,anon;
grant execute on function public.grafiplot_a6_caja_registrar(uuid,text,numeric,text,timestamptz,text,uuid,text) to authenticated;
commit;
