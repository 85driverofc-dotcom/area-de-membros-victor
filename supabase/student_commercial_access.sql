CREATE OR REPLACE FUNCTION victor_internal.student_catalog(p_uid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.students%rowtype; em text; courses jsonb;
begin
 if p_uid is null or exists(select 1 from public.admin_users where user_id=p_uid) then return null; end if;
 select lower(trim(email)) into em from auth.users where id=p_uid and email_confirmed_at is not null;
 if em is null then return null; end if;
 select * into s from public.students where lower(trim(email))=em and (user_id is null or user_id=p_uid) for update;
 if not found or exists(select 1 from public.students where user_id=p_uid and id<>s.id) then return null; end if;
 if not exists(select 1 from public.enrollments e where e.student_id=s.id and e.status='active' and e.starts_at<=now() and (e.expires_at is null or e.expires_at>now()) and (e.source<>'purchase' or exists(select 1 from public.orders o where o.id=e.order_id and o.status='paid'))) then return jsonb_build_object('name',s.name,'email',em,'phone',s.phone,'courses','[]'::jsonb); end if;
 update public.students set user_id=p_uid where id=s.id and user_id is null;
 with entitled as (
 select e.product_id,min(e.starts_at) starts_at,case when bool_or(e.expires_at is null) then null else max(e.expires_at) end expires_at from public.enrollments e where e.student_id=s.id and e.status='active' and e.starts_at<=now() and (e.expires_at is null or e.expires_at>now()) and (e.source<>'purchase' or exists(select 1 from public.orders o where o.id=e.order_id and o.status='paid')) and e.product_id not in ('e1a00000-0000-4000-8000-000000000001','e1a00000-0000-4000-8000-000000000011') group by e.product_id
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'expiresAt',e.expires_at,'description',p.description,'modules',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'title',m.title,'lessons',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'title',l.title,'body',l.body,'video_key',l.video_key,'materials',coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'title',t.title,'key',t.object_key) order by t.created_at) from public.lesson_materials t where t.lesson_id=l.id),'[]'::jsonb)) order by l.position,l.id) from public.course_lessons l where l.module_id=m.id and l.published and now()>=e.starts_at+make_interval(days=>coalesce(l.release_days,0))),'[]'::jsonb)) order by m.position,m.id) from public.course_modules m where m.product_id=p.id and m.published),'[]'::jsonb)) order by p.name),'[]'::jsonb) into courses from entitled e join public.products p on p.id=e.product_id;
 return jsonb_build_object('name',s.name,'email',em,'phone',s.phone,'courses',courses);
end $function$
;
