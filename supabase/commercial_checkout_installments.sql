alter table public.checkouts
  add column sales_enabled boolean not null default false,
  add column max_installments smallint not null default 1 check (max_installments between 1 and 12),
  add constraint checkout_sales_require_ready check (not sales_enabled or status = 'ready');

alter table public.orders
  add column installment_count smallint not null default 1 check (installment_count between 1 and 12),
  add column provider_installment_id text unique,
  add column provider_customer_id text,
  add constraint commercial_installments_check check (
    (installment_count=1 and provider_installment_id is null) or
    (installment_count>1 and payment_method='card' and amount_cents>=500*installment_count
      and checkout_token_hash is not null and (provider_id is null)=(provider_installment_id is null))
  );

create function public.checkout_has_lesson(p_product uuid) returns boolean
language sql stable security invoker set search_path='' as $$
  select exists (
    select 1 from public.course_modules m join public.course_lessons l on l.module_id=m.id
    where m.product_id=p_product and m.published and l.published and coalesce(l.release_days,0)=0
      and (nullif(trim(l.body),'') is not null or nullif(trim(l.video_key),'') is not null
        or exists (select 1 from public.lesson_materials a where a.lesson_id=l.id and nullif(trim(a.object_key),'') is not null))
  )
$$;
revoke all on function public.checkout_has_lesson(uuid) from public,anon,authenticated;
grant execute on function public.checkout_has_lesson(uuid) to service_role;

-- The backend can verify readiness, but cannot edit the course or its offer.
grant select (id,product_id,published) on public.course_modules to service_role;
grant select (id,module_id,body,video_key,published,release_days) on public.course_lessons to service_role;
grant select (lesson_id,object_key) on public.lesson_materials to service_role;

create or replace function public.reserve_store_order(p_order uuid,p_secret_hash text,p_ip_hash text,p_slug text,p_method text,
  p_name text,p_email text,p_phone text,p_expected integer,p_count integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.checkouts%rowtype; result jsonb;
begin
  if current_user<>'service_role' then raise exception 'Service role required'; end if;
  select * into c from public.checkouts where slug=p_slug and sales_enabled and status='ready';
  if not found or not public.checkout_has_lesson(c.product_id) then
    return jsonb_build_object('error','unavailable');
  end if;
  if p_count is null or p_count not between 1 and c.max_installments or
     (p_count>1 and (p_method<>'card' or p_expected<500*p_count)) then
    return jsonb_build_object('error','invalid');
  end if;
  result:=public.reserve_commercial_checkout(p_order,p_secret_hash,p_ip_hash,p_slug,p_method,p_name,p_email,p_phone,p_expected);
  if result->>'claimed'='true' then
    update public.orders set installment_count=p_count where id=p_order and checkout_id=c.id and product_id=c.product_id and provider_id is null
      and exists(select 1 from public.checkouts x where x.id=c.id and x.sales_enabled and x.status='ready'
        and x.product_id=c.product_id and x.slug=p_slug and x.max_installments>=p_count);
    if not found then raise exception 'Reservation mismatch'; end if;
  elsif result->>'claimed'='false' and not exists (
    select 1 from public.orders where id=p_order and checkout_id=c.id and installment_count=p_count
  ) then return jsonb_build_object('error','conflict');
  end if;
  return result;
end $$;
revoke all on function public.reserve_store_order(uuid,text,text,text,text,text,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.reserve_store_order(uuid,text,text,text,text,text,text,text,integer,integer) to service_role;
notify pgrst,'reload schema';

