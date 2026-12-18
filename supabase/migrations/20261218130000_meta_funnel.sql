create table public.meta_purchase_delivery(
 order_id uuid primary key references public.orders(id) on delete cascade,
 visitor uuid not null,
 source_url text not null,
 matching jsonb not null,
 created timestamptz not null default now(),
 next_try timestamptz not null default now(),
 attempts int not null default 0,
 sent_at timestamptz
);
alter table public.meta_purchase_delivery enable row level security;
revoke all on public.meta_purchase_delivery from public,anon,authenticated;
grant select,insert,update,delete on public.meta_purchase_delivery to service_role;
create index meta_delivery_ready on public.meta_purchase_delivery(next_try) where sent_at is null;
create index meta_delivery_visitor on public.meta_purchase_delivery(visitor);
create function public.meta_claim_sales(target uuid default null)
returns table(order_id uuid,source_url text,matching jsonb,amount_cents integer,paid_at timestamptz)
language plpgsql security invoker set search_path='' as $$
begin
 if target is null then
 delete from public.meta_purchase_delivery d where d.created<now()-interval '30 days';
 end if;
 return query
 with ready as (
 select d.order_id,o.amount_cents,o.paid_at from public.meta_purchase_delivery d join public.orders o on o.id=d.order_id
 where (target is null or d.order_id=target) and d.sent_at is null and d.next_try<=now()
 and o.status='paid' and o.paid_at between now()-interval '6 days' and now() and o.amount_cents>0
 and o.checkout_token_hash is not null and o.provider_id is not null
 order by d.next_try limit 12 for update of d skip locked
 )
 update public.meta_purchase_delivery d set attempts=d.attempts+1,next_try=now()+interval '2 minutes'*least(60,1<<least(d.attempts,6))
 from ready r where d.order_id=r.order_id
 returning d.order_id,d.source_url,d.matching,r.amount_cents::int,r.paid_at::timestamptz;
end $$;
revoke all on function public.meta_claim_sales(uuid) from public,anon,authenticated;
grant execute on function public.meta_claim_sales(uuid) to service_role;
