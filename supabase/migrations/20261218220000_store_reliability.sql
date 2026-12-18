-- Track retry order independently of the payment status and creation date.
create table public.store_check_queue (
 order_id uuid primary key references public.orders on delete cascade,
 checked_at timestamptz not null
);
alter table public.store_check_queue enable row level security;
revoke all on public.store_check_queue from public,anon,authenticated;
grant select,insert,update,delete on public.store_check_queue to service_role;
create function public.claim_store_checks() returns setof jsonb
language sql security invoker set search_path='' as $$
 with batch as (
 select o.id from public.orders o left join public.store_check_queue q on q.order_id=o.id
 where o.status='pending' and o.checkout_token_hash is not null and o.provider_customer_id is not null
 and o.checkout_started_at between now()-interval '7 days' and now()-interval '1 minute'
 and (q.checked_at is null or q.checked_at < now()-interval '4 minutes')
 order by coalesce(q.checked_at,o.checkout_started_at),o.id limit 6 for update of o skip locked
 ), leased as (
 insert into public.store_check_queue(order_id,checked_at) select id,now() from batch
 on conflict(order_id) do update set checked_at=now() returning order_id
 )
 select to_jsonb(t) from (
 select o.id,provider_id,provider_customer_id,provider_installment_id,installment_count,amount_cents,fee_cents,payment_method,checkout_id,status,paid_at,checkout_started_at
 from public.orders o join leased on o.id=leased.order_id
 ) t
$$;
revoke all on function public.claim_store_checks() from public,anon,authenticated;
grant execute on function public.claim_store_checks() to service_role;

create function public.reserve_tracked_order(p_order uuid,p_secret_hash text,p_ip_hash text,p_slug text,p_method text,p_name text,p_email text,p_phone text,p_expected integer,p_count integer,p_source jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r jsonb; q uuid; v uuid;
begin
 r:=public.reserve_store_order(p_order,p_secret_hash,p_ip_hash,p_slug,p_method,p_name,p_email,p_phone,p_expected,p_count);
 if r->>'claimed' is distinct from 'true' then return r; end if;
 if p_source->>'ad_id' ~ '^[0-9]{5,24}$' then
 insert into public.meta_order_source(order_id,ad_id,adset_id,campaign_id)
 values(p_order,p_source->>'ad_id',p_source->>'adset_id',p_source->>'campaign_id');
 end if;
 q:=(p_source->>'quiz_id')::uuid; v:=(p_source->>'visit')::uuid;
 if q is not null and v is not null then
 insert into public.victor_quiz_events(quiz_id,visit,step,edition,variant)
 select q,v,'checkout',edition,variant from public.victor_quiz_events where quiz_id=q and visit=v and step='visit'
 on conflict do nothing;
 insert into public.victor_quiz_orders(order_id,quiz_id,visit)
 select p_order,q,v where exists(select 1 from public.victor_quiz_events where quiz_id=q and visit=v and step='checkout');
 end if;
 if p_source->'delivery' is not null then
 insert into public.meta_purchase_delivery(order_id,visitor,source_url,matching)
 values(p_order,(p_source#>>'{delivery,visitor}')::uuid,p_source#>>'{delivery,source_url}',p_source#>'{delivery,matching}');
 end if;
 return r;
end $$;
revoke all on function public.reserve_tracked_order(uuid,text,text,text,text,text,text,text,integer,integer,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_tracked_order(uuid,text,text,text,text,text,text,text,integer,integer,jsonb) to service_role;
create or replace function public.meta_paid_summary(start_day date,end_day date,zone_name text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(t),'[]'::jsonb) from (
 select s.ad_id,s.adset_id,s.campaign_id,count(*) as orders,sum(o.amount_cents) as gross,
 case when count(o.fee_cents)=count(*) then sum(o.fee_cents) end as fees
 from public.orders o join public.meta_order_source s on s.order_id=o.id
 where o.status='paid' and o.checkout_id is not null and o.checkout_token_hash is not null
 and o.paid_at >= (start_day::timestamp at time zone zone_name)
 and o.paid_at < ((end_day+1)::timestamp at time zone zone_name)
 group by 1,2,3) t
$$;
revoke all on function public.meta_paid_summary(date,date,text) from public,anon,authenticated;
grant execute on function public.meta_paid_summary(date,date,text) to service_role;
notify pgrst,'reload schema';
