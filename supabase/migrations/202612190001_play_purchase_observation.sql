-- Apply only after backup and staging verification; existing v1 RPC is unchanged.
alter table public.studio_play_purchases add column if not exists observed_at timestamptz;
create or replace function public.studio_play_record_purchase_v2(
 p_user_id uuid, p_purchase_token text, p_product_id text, p_expiry_time timestamptz,
 p_subscription_state text, p_is_eligible boolean, p_observed_at timestamptz
) returns boolean language plpgsql set search_path to '' as $$
declare owner_id uuid;
begin
 if p_user_id is null or p_purchase_token is null or length(p_purchase_token)<8
 or p_product_id is distinct from 'apanam_premium_monthly' or p_expiry_time is null
 or p_is_eligible is null or p_observed_at is null or p_observed_at > now()+interval '1 minute'
 then return false; end if;
 insert into public.studio_play_purchases(purchase_token,user_id,product_id,expiry_time,subscription_state,is_eligible,observed_at)
 values(p_purchase_token,p_user_id,p_product_id,p_expiry_time,p_subscription_state,p_is_eligible,p_observed_at)
 on conflict(purchase_token) do update set expiry_time=excluded.expiry_time,
 subscription_state=excluded.subscription_state,is_eligible=excluded.is_eligible,
 observed_at=excluded.observed_at,updated_at=now()
 where public.studio_play_purchases.user_id=excluded.user_id
 and public.studio_play_purchases.product_id=excluded.product_id
 and (public.studio_play_purchases.observed_at is null or public.studio_play_purchases.observed_at<=excluded.observed_at)
 returning user_id into owner_id;
 return coalesce(owner_id=p_user_id,false);
end $$;
revoke all on function public.studio_play_record_purchase_v2(uuid,text,text,timestamptz,text,boolean,timestamptz) from public,anon,authenticated;
grant execute on function public.studio_play_record_purchase_v2(uuid,text,text,timestamptz,text,boolean,timestamptz) to service_role;
