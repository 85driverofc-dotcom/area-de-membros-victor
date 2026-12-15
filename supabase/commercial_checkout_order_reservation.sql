
begin;
alter table public.orders add column if not exists checkout_token_hash text, add column if not exists checkout_ip_hash text, add column if not exists checkout_started_at timestamptz;
create index if not exists orders_checkout_ip_recent on public.orders(checkout_ip_hash,created_at desc) where checkout_token_hash is not null;
create index if not exists orders_checkout_student_recent on public.orders(student_id,created_at desc) where checkout_token_hash is not null;
create or replace function public.reserve_commercial_checkout(p_order uuid,p_secret_hash text,p_ip_hash text,p_slug text,p_method text,p_name text,p_email text,p_phone text,p_expected integer) returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.checkouts%rowtype;p public.products%rowtype; f public.product_offers%rowtype; o public.orders%rowtype; sid uuid; price integer;
begin
 if current_user<>'service_role' then raise exception 'Service role required';end if;
 if p_order is null or p_secret_hash!~'^[a-f0-9]{64}$' or p_ip_hash!~'^[a-f0-9]{64}$' or p_slug!~'^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug)>100 or p_method not in ('pix','card') or length(trim(p_name)) not between 2 and 180 or length(trim(p_email)) not between 5 and 254 or p_phone!~'^[0-9]{10,15}$' or p_expected is null then return jsonb_build_object('error','invalid');end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('checkout-order:'||p_order::text,0));
 select * into o from public.orders where id=p_order;
 if found then
  if o.checkout_token_hash is distinct from p_secret_hash or o.payment_method is distinct from p_method or o.amount_cents is distinct from p_expected or not exists(select 1 from public.checkouts cc where cc.id=o.checkout_id and cc.slug=p_slug) then return jsonb_build_object('error','conflict');end if;
  return jsonb_build_object('id',o.id,'claimed',false,'amount',o.amount_cents,'provider_id',o.provider_id,'status',o.status);
 end if;
 select * into c from public.checkouts where slug=p_slug and status='ready';
 if not found or (p_method='pix' and not c.allow_pix) or (p_method='card' and not c.allow_card) then return jsonb_build_object('error','unavailable');end if;
 select * into p from public.products where id=c.product_id and active;
 if not found or p.id='e1a00000-0000-4000-8000-000000000001' then return jsonb_build_object('error','unavailable');end if;
 price=p.price_cents;
 if c.offer_id is not null then select * into f from public.product_offers where id=c.offer_id and product_id=p.id and active; if not found then return jsonb_build_object('error','unavailable');end if;price=f.price_cents;end if;
 if price<1000 or price>10000000 or p_expected<>price then return jsonb_build_object('error','price_changed');end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('checkout-ip:'||p_ip_hash,0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('checkout-email:'||lower(trim(p_email)),0));
 if (select count(*) from public.orders where checkout_ip_hash=p_ip_hash and created_at>now()-interval '10 minutes')>=6 then return jsonb_build_object('error','rate_limit');end if;
 select id into sid from public.students where lower(trim(email))=lower(trim(p_email));
 if sid is not null and (select count(*) from public.orders where student_id=sid and checkout_token_hash is not null and created_at>now()-interval '10 minutes')>=3 then return jsonb_build_object('error','rate_limit');end if;
 if sid is not null and exists(select 1 from public.orders where student_id=sid and checkout_id=c.id and status='pending' and checkout_token_hash is not null and created_at>now()-interval '20 minutes') then return jsonb_build_object('error','pending_order');end if;
 if sid is null then insert into public.students(name,email,phone) values(trim(p_name),lower(trim(p_email)),p_phone) on conflict((lower(trim(email)))) do nothing returning id into sid;
 if sid is null then select id into sid from public.students where lower(trim(email))=lower(trim(p_email));end if;end if;
 insert into public.orders(id,product_id,student_id,amount_cents,status,payment_method,checkout_id,access_days_snapshot,checkout_token_hash,checkout_ip_hash,checkout_started_at)
 values(p_order,p.id,sid,price,'pending',p_method,c.id,p.access_days,p_secret_hash,p_ip_hash,now());
 return jsonb_build_object('id',p_order,'claimed',true,'amount',price,'product_name',p.name,'status','pending');
end $$;
revoke all on function public.reserve_commercial_checkout(uuid,text,text,text,text,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.reserve_commercial_checkout(uuid,text,text,text,text,text,text,text,integer) to service_role;
commit;
