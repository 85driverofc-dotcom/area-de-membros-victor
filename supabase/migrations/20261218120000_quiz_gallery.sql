alter table public.victor_quizzes add column archived boolean not null default false;
create index quiz_visit_time on public.victor_quiz_events(quiz_id,created) where step='visit';
create function public.quiz_gallery(lo timestamptz,hi timestamptz) returns jsonb language sql stable security invoker set search_path='' as $$
with v as (select quiz_id,visit from public.victor_quiz_events where step='visit' and created>=lo and created<hi),
p as (select x.quiz_id,count(*) sales,count(distinct x.visit) buyers,sum(o.amount_cents) gross from public.victor_quiz_orders x join public.orders o on o.id=x.order_id join v using(quiz_id,visit) where o.status='paid' group by 1)
select coalesce(jsonb_agg(t order by updated desc),'[]'::jsonb) from (
select q.id,q.slug,q.rev,q.draft,q.updated,q.live is not null published,q.live is distinct from q.draft changed,q.live->'alt' is not null ab,
(select count(*) from public.quiz_contacts c where c.quiz_id=q.id and c.created>=lo and c.created<hi) leads,
jsonb_build_object('visit',(select count(*) from v where quiz_id=q.id),'complete',(select count(*) from public.victor_quiz_events e join v using(quiz_id,visit) where e.quiz_id=q.id and e.step='complete')) stats,
jsonb_build_object('sales',coalesce(p.sales,0),'buyers',coalesce(p.buyers,0),'gross',coalesce(p.gross,0)) paid
from public.victor_quizzes q left join p on q.id=p.quiz_id where not q.archived)t
$$;
revoke all on function public.quiz_gallery(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.quiz_gallery(timestamptz,timestamptz) to service_role;
create function public.quiz_window(qid uuid,lo timestamptz,hi timestamptz) returns jsonb language sql stable security invoker set search_path='' as $$
with events as (select * from public.victor_quiz_events where quiz_id=qid and visit in (select visit from public.victor_quiz_events where quiz_id=qid and step='visit' and created>=lo and created<hi)),
sales as (select x.visit,count(*) sales,sum(o.amount_cents) gross from public.victor_quiz_orders x join public.orders o on x.order_id=o.id where x.quiz_id=qid and o.status='paid' group by x.visit),
sessions as (select e.visit,e.variant,e.edition,coalesce(e.campaign,'Direto') campaign,
 exists(select 1 from events f where f.visit=e.visit and f.step='complete') done,
 coalesce(s.sales,0) sales,coalesce(s.gross,0) gross from events e left join sales s using(visit) where e.step='visit'),
steps as (select e.edition,e.variant,e.step,count(*) views,count(f.visit) advanced,
 count(*) filter(where f.visit is null and e.created<now()-interval '30 minutes') dropped,
 round(avg(f.duration_ms)/1000.0,1) seconds
 from events e left join events f on e.visit=f.visit and f.step='next-'||e.step
 where length(e.step)=36 group by 1,2,3),
choices as (select edition,variant,substr(step,6) as step,a.label,count(*) n from events cross join lateral jsonb_array_elements_text(answers) as a(label) where step like 'next-%' group by 1,2,3,4),
segments as (select edition,variant,campaign,count(*) visits,count(*) filter(where done) completed,sum(sales) sales,sum(gross) gross from sessions group by 1,2,3)
select jsonb_build_object('steps',(select jsonb_agg(steps) from steps),'choices',(select jsonb_agg(choices) from choices),'segments',(select jsonb_agg(segments) from segments))
$$;
revoke all on function public.quiz_window(uuid,timestamptz,timestamptz) from public, anon, authenticated;
grant execute on function public.quiz_window(uuid,timestamptz,timestamptz) to service_role;
