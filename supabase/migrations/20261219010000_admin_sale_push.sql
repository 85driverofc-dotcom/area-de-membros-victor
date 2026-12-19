-- Private Web Push credentials, device registrations and reliable notification queue.
create table public.admin_push_keys (
 id smallint primary key check(id = 1),
 public_key text not null,
 private_jwk jsonb not null
);
create table public.admin_push_devices (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references public.admin_users(user_id) on delete cascade,
 endpoint text not null unique,
 p256dh text not null,
 auth text not null,
 created_at timestamptz not null default now(),
 last_test_at timestamptz
);
create index admin_push_devices_user_idx on public.admin_push_devices(user_id);
create table public.admin_push_outbox (
 order_id uuid not null references public.orders(id) on delete cascade,
 device_id uuid not null references public.admin_push_devices(id) on delete cascade,
 net_cents integer not null check(net_cents >= 0),
 created_at timestamptz not null default now(),
 attempts integer not null default 0,
 lease_until timestamptz,
 lease_token uuid,
 finished_at timestamptz,
 primary key(order_id, device_id)
);
create index admin_push_pending_idx on public.admin_push_outbox(created_at) where finished_at is null;
create index admin_push_device_idx on public.admin_push_outbox(device_id);
alter table public.admin_push_keys enable row level security;
alter table public.admin_push_devices enable row level security;
alter table public.admin_push_outbox enable row level security;
revoke all on public.admin_push_keys, public.admin_push_devices, public.admin_push_outbox from public, anon, authenticated;
grant select,insert on public.admin_push_keys to service_role;
grant select,insert,update,delete on public.admin_push_devices to service_role;
grant select,insert,update,delete on public.admin_push_outbox to service_role;

create function public.queue_admin_sale_push() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
 -- Only the existing service-role verified payment flow may enqueue real sales.
 if current_user = 'service_role' and old.status <> 'paid' and new.status = 'paid'
 and new.checkout_id is not null and new.checkout_token_hash is not null
 and new.provider_id like 'pay_%' and new.paid_at is not null
 and new.amount_cents > 0 and new.fee_cents between 0 and new.amount_cents
 and new.product_id not in ('e1a00000-0000-4000-8000-000000000001','e1a00000-0000-4000-8000-000000000011')
 and new.id not in ('e1a00000-0000-4000-8000-000000000003','e1a00000-0000-4000-8000-000000000015')
 then
   insert into public.admin_push_outbox(order_id,device_id,net_cents)
   select new.id,d.id,new.amount_cents-new.fee_cents from public.admin_push_devices d
   on conflict do nothing;
 end if;
 return new;
exception when others then
 -- A notification must never interrupt payment confirmation or enrollment.
 raise warning 'Could not queue admin sale notification';
 return new;
end $$;
revoke all on function public.queue_admin_sale_push() from public,anon,authenticated;
grant execute on function public.queue_admin_sale_push() to service_role;
create trigger queue_admin_sale_push after update of status on public.orders
for each row when (old.status is distinct from new.status) execute function public.queue_admin_sale_push();

create function public.claim_admin_push(p_order uuid default null)
returns table(order_id uuid, device_id uuid, net_cents integer, lease_token uuid,
 attempts integer, endpoint text, p256dh text, auth text)
language sql security invoker set search_path = '' as $$
 with candidates as (
   select q.order_id,q.device_id from public.admin_push_outbox q
   join public.orders o on o.id=q.order_id and o.status='paid'
   where q.finished_at is null and q.attempts<5 and q.created_at>now()-interval '1 hour'
     and (q.lease_until is null or q.lease_until<now())
     and (p_order is null or q.order_id=p_order)
   order by q.created_at limit 15 for update of q skip locked
 ), claimed as (
   update public.admin_push_outbox q set attempts=q.attempts+1,
    lease_until=now()+interval '2 minutes',lease_token=gen_random_uuid()
   from candidates c where q.order_id=c.order_id and q.device_id=c.device_id
   returning q.*
 )
 select c.order_id,c.device_id,c.net_cents,c.lease_token,c.attempts,d.endpoint,d.p256dh,d.auth
 from claimed c join public.admin_push_devices d on d.id=c.device_id;
$$;
revoke all on function public.claim_admin_push(uuid) from public,anon,authenticated;
grant execute on function public.claim_admin_push(uuid) to service_role;
