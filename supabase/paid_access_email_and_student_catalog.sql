
begin;
alter table public.access_email_outbox add column if not exists lease_token uuid, add column if not exists lease_until timestamptz, add column if not exists last_error text;
create schema if not exists victor_internal;
revoke all on schema victor_internal from public, anon, authenticated;
grant usage on schema victor_internal to service_role;
create or replace function victor_internal.claim_access_email(p_order uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare a public.access_email_outbox%rowtype; buyer record; token uuid=gen_random_uuid();
begin
 select q.* into a from public.access_email_outbox q
 join public.orders o on o.id=q.order_id and o.status='paid'
 join public.students s on s.id=o.student_id
 join public.enrollments e on e.order_id=o.id and e.student_id=s.id and e.status='active' and e.starts_at<=now() and (e.expires_at is null or e.expires_at>now())
 where q.status='pending' and q.attempts<5 and (q.lease_until is null or q.lease_until<=now()) and (p_order is null or q.order_id=p_order)
 and not exists(select 1 from auth.users u join public.admin_users ad on ad.user_id=u.id where lower(trim(u.email))=lower(trim(s.email)))
 order by q.created_at limit 1 for update of q skip locked;
 if not found then return null; end if;
 select s.email,s.id as student_id,s.user_id,u.id as auth_id
 into buyer from public.orders o join public.students s on s.id=o.student_id
 left join auth.users u on lower(trim(u.email))=lower(trim(s.email)) where o.id=a.order_id;
 if buyer.user_id is not null and buyer.user_id is distinct from buyer.auth_id then
  update public.access_email_outbox set status='failed',last_error='account_mismatch' where id=a.id;
  return null;
 end if;
 update public.access_email_outbox set attempts=attempts+1,lease_token=token,lease_until=now()+interval '5 minutes',last_error=null where id=a.id;
 return jsonb_build_object('id',a.id,'order_id',a.order_id,'email',buyer.email,'existing',buyer.auth_id is not null,'token',token,'attempts',a.attempts+1);
end $$;
revoke all on function victor_internal.claim_access_email(uuid) from public,anon,authenticated;
grant execute on function victor_internal.claim_access_email(uuid) to service_role;
create or replace function public.claim_access_email(p_order uuid default null) returns jsonb language sql security invoker set search_path='' as $$ select victor_internal.claim_access_email(p_order) $$;
revoke all on function public.claim_access_email(uuid) from public,anon,authenticated;
grant execute on function public.claim_access_email(uuid) to service_role;

create or replace function victor_internal.student_catalog(p_uid uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.students%rowtype; em text; courses jsonb;
begin
 if p_uid is null or exists(select 1 from public.admin_users where user_id=p_uid) then return null; end if;
 select lower(trim(email)) into em from auth.users where id=p_uid and email_confirmed_at is not null;
 if em is null then return null; end if;
 select * into s from public.students where lower(trim(email))=em and (user_id is null or user_id=p_uid) for update;
 if not found or exists(select 1 from public.students where user_id=p_uid and id<>s.id) then return null; end if;
 if not exists(select 1 from public.enrollments e where e.student_id=s.id and e.status='active' and e.starts_at<=now() and (e.expires_at is null or e.expires_at>now()) and (e.source<>'purchase' or exists(select 1 from public.orders o where o.id=e.order_id and o.status='paid'))) then return jsonb_build_object('name',s.name,'courses','[]'::jsonb); end if;
 update public.students set user_id=p_uid where id=s.id and user_id is null;
 with entitled as (
 select e.product_id,min(e.starts_at) starts_at from public.enrollments e where e.student_id=s.id and e.status='active' and e.starts_at<=now() and (e.expires_at is null or e.expires_at>now()) and (e.source<>'purchase' or exists(select 1 from public.orders o where o.id=e.order_id and o.status='paid')) group by e.product_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description',p.description,'modules',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'title',m.title,'lessons',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'body',l.body,'video_key',l.video_key,'materials',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'key',t.object_key) order by t.created_at) from public.lesson_materials t where t.lesson_id=l.id),'[]'::jsonb)) order by l.position,l.id) from public.course_lessons l where l.module_id=m.id and l.published and now()>=e.starts_at+make_interval(days=>coalesce(l.release_days,0))),'[]'::jsonb)) order by m.position,m.id) from public.course_modules m where m.product_id=p.id and m.published),'[]'::jsonb)) order by p.name),'[]'::jsonb) into courses from entitled e join public.products p on p.id=e.product_id;
 return jsonb_build_object('name',s.name,'courses',courses);
end $$;
revoke all on function victor_internal.student_catalog(uuid) from public,anon,authenticated;
grant execute on function victor_internal.student_catalog(uuid) to service_role;
create or replace function public.student_catalog(p_uid uuid) returns jsonb language sql security invoker set search_path='' as $$ select victor_internal.student_catalog(p_uid) $$;
revoke all on function public.student_catalog(uuid) from public,anon,authenticated;
grant execute on function public.student_catalog(uuid) to service_role;
commit;
