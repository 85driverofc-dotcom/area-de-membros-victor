alter table public.victor_quiz_events add column ad_id text, add column adset_id text, add column campaign_id text, add column question_label text;
create index quiz_ad_visit_time on public.victor_quiz_events(created,quiz_id,visit) where step='visit';
create index quiz_orders_visit_idx on public.victor_quiz_orders(quiz_id,visit);

-- Keep the visit's first ad when a commercial order is linked to the quiz.
create function public.link_quiz_ad() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 insert into public.meta_order_source(order_id,ad_id,adset_id,campaign_id)
 select new.order_id,e.ad_id,e.adset_id,e.campaign_id from public.victor_quiz_events e
 where e.quiz_id=new.quiz_id and e.visit=new.visit and e.step='visit' and e.ad_id is not null
 on conflict(order_id) do update set ad_id=excluded.ad_id,adset_id=excluded.adset_id,campaign_id=excluded.campaign_id;
 return new;
end $$;
revoke all on function public.link_quiz_ad() from public,anon,authenticated;
grant execute on function public.link_quiz_ad() to service_role;
grant update(ad_id,adset_id,campaign_id) on public.meta_order_source to service_role;
create trigger quiz_ad_after_order after insert on public.victor_quiz_orders for each row execute function public.link_quiz_ad();

create function public.quiz_checkout_open(qid uuid,vid uuid,checkout_slug text) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 insert into public.victor_quiz_events(quiz_id,visit,step,edition,variant)
 select e.quiz_id,e.visit,'checkout_open',e.edition,e.variant from public.victor_quiz_events e
 where e.quiz_id=qid and e.visit=vid and e.step='checkout'
 and exists(select 1 from public.checkouts where slug=checkout_slug and sales_enabled and status='ready')
 on conflict do nothing;
 return found;
end $$;
revoke all on function public.quiz_checkout_open(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.quiz_checkout_open(uuid,uuid,text) to service_role;

create function public.quiz_ad_journey(start_day date,end_day date,zone_name text)
returns jsonb language sql stable security invoker set search_path='' as $$
 with visits as materialized (
 select e.quiz_id,e.visit,coalesce(e.ad_id,'') ad_id,coalesce(e.adset_id,'') adset_id,coalesce(e.campaign_id,'') campaign_id,q.slug
 from public.victor_quiz_events e join public.victor_quizzes q on q.id=e.quiz_id
 where e.step='visit' and e.created>=start_day::timestamp at time zone zone_name
 and e.created<(end_day+1)::timestamp at time zone zone_name
 ), stages as (
 select v.quiz_id,v.visit,bool_or(e.step like 'next-%') started,bool_or(e.step='complete') completed,
 bool_or(e.step='checkout') clicked,bool_or(e.step='checkout_open') opened
 from visits v join public.victor_quiz_events e using(quiz_id,visit) group by 1,2
 ), video as (
 select v.quiz_id,v.visit,max(w.seconds::numeric/nullif(w.duration,0)) retention,bool_or(w.finished) finished
 from visits v join public.quiz_vsl_views w using(quiz_id,visit) where w.seconds>0 group by 1,2
 ), sales as (
 select v.quiz_id,v.visit,count(*) orders,count(*) filter(where o.payment_method='pix' and o.provider_id is not null) pix,
 count(*) filter(where o.status='paid' and o.paid_at is not null) paid,
 sum(o.amount_cents) filter(where o.status='paid' and o.paid_at is not null) gross
 from visits v join public.victor_quiz_orders x using(quiz_id,visit) join public.orders o on o.id=x.order_id
 where o.checkout_token_hash is not null and o.checkout_id is not null group by 1,2
 ), questions as (
 select v.slug,v.ad_id,v.adset_id,v.campaign_id,e.step,e.question_label label,count(*) seen,count(n.visit) advanced
 from visits v join public.victor_quiz_events e using(quiz_id,visit)
 left join public.victor_quiz_events n on n.quiz_id=e.quiz_id and n.visit=e.visit and n.step='next-'||e.step
 where e.question_label is not null group by 1,2,3,4,5,6
 ), detail as (
 select slug,ad_id,adset_id,campaign_id,jsonb_agg(jsonb_build_object('label',label,'seen',seen,'advanced',advanced) order by seen desc,label) questions
 from questions group by 1,2,3,4
 ), totals as (
 select slug,ad_id,adset_id,campaign_id,count(*) visits,count(*) filter(where started) starts,count(*) filter(where completed) completions,
 count(retention) plays,round(avg(retention)*100,1) retention,count(*) filter(where finished) finishes,
 count(*) filter(where clicked) clicks,count(*) filter(where opened or orders>0) opens,
 coalesce(sum(orders),0) orders,coalesce(sum(pix),0) pix,coalesce(sum(paid),0) paid,coalesce(sum(gross),0) gross
 from visits join stages using(quiz_id,visit) left join video using(quiz_id,visit) left join sales using(quiz_id,visit)
 group by 1,2,3,4
 )
 select coalesce(jsonb_agg(to_jsonb(t) order by t.visits desc),'[]'::jsonb)
 from (select * from totals left join detail using(slug,ad_id,adset_id,campaign_id)) t
$$;
revoke all on function public.quiz_ad_journey(date,date,text) from public,anon,authenticated;
grant execute on function public.quiz_ad_journey(date,date,text) to service_role;

notify pgrst,'reload schema';
