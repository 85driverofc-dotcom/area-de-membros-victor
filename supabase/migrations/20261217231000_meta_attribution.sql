create table public.meta_order_source (
 order_id uuid primary key references public.orders(id) on delete cascade,
 ad_id text not null check(ad_id ~ '^[0-9]{5,24}$'),
 adset_id text check(adset_id ~ '^[0-9]{5,24}$'),
 campaign_id text check(campaign_id ~ '^[0-9]{5,24}$')
);
alter table public.meta_order_source enable row level security;
revoke all on public.meta_order_source from public, anon, authenticated;
grant select,insert on public.meta_order_source to service_role;
create function public.meta_paid_summary(start_day date,end_day date,zone_name text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(t),'[]'::jsonb) from (
 select s.ad_id,s.adset_id,s.campaign_id,count(*) as orders,sum(o.amount_cents) as gross,
 case when count(o.fee_cents)=count(*) then sum(o.fee_cents) end as fees
 from public.orders o join public.meta_order_source s on s.order_id=o.id
 where o.status='paid' and o.checkout_id='2f4e9a77-10cb-4672-b182-6316d2483948'
 and o.paid_at >= (start_day::timestamp at time zone zone_name)
 and o.paid_at < ((end_day+1)::timestamp at time zone zone_name)
 group by 1,2,3) t
$$;
revoke all on function public.meta_paid_summary(date,date,text) from public,anon,authenticated;
grant execute on function public.meta_paid_summary(date,date,text) to service_role;
