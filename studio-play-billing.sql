-- Apply after studio-registration-manual.sql. Only the verification function uses this RPC.
begin;
create or replace function public.studio_play_credit(owner_id uuid,sku text,receipt text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 o studio_private.payment_orders%rowtype;
 order_key uuid;
 plan_name text;
 price integer;
 ref text;
begin
 if owner_id is null or receipt is null or receipt !~ '^[0-9a-f]{64}$' then raise exception 'Bad receipt'; end if;
 case sku
  when 'studio_intro_15d' then plan_name:='registration'; price:=1000;
  when 'studio_renew_30d' then plan_name:='manual'; price:=10000;
  else raise exception 'Unknown product';
 end case;
 ref:='play_'||receipt;
 perform pg_advisory_xact_lock(hashtextextended(ref,913));
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text,912));
 select * into o from studio_private.payment_orders where environment='production' and payment_id=ref;
 if found then
   if o.user_id<>owner_id or o.plan<>plan_name or o.status<>'paid' then raise exception 'Receipt mismatch'; end if;
   return jsonb_build_object('paid',true,'duplicate',true);
 end if;
 if plan_name='registration' and (exists(select from public.studio_trials where user_id=owner_id)
   or exists(select from studio_private.payment_orders where user_id=owner_id and environment='production' and status='paid')) then
   raise exception 'Already registered';
 end if;
 insert into studio_private.payment_orders(user_id,environment,plan,amount_paise)
 values(owner_id,'production',plan_name,price) returning id into order_key;
 return public.studio_payment_fulfill(order_key,'production',price,'INR',ref);
end $$;
revoke all on function public.studio_play_credit(uuid,text,text) from public,anon,authenticated;
grant execute on function public.studio_play_credit(uuid,text,text) to service_role;
notify pgrst,'reload schema';
commit;
