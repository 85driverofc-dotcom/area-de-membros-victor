alter table public.victor_quiz_events
 add column variant text default 'A',
 add column campaign text,
 add column duration_ms integer,
 add column answers jsonb,
 add column edition text;
create table public.quiz_contacts(
 id uuid primary key default gen_random_uuid(), quiz_id uuid not null references public.victor_quizzes(id),
 visit uuid not null, name text not null, email text, phone text,
 consent text not null, created timestamptz default now(), handled boolean default false,
 unique(quiz_id,visit)
);
alter table public.quiz_contacts enable row level security;
revoke all on public.quiz_contacts from public, anon, authenticated;
grant select,insert,update,delete on public.quiz_contacts to service_role;
create index quiz_contact_time on public.quiz_contacts(quiz_id,created desc);
create function public.quiz_insights(qid uuid) returns jsonb language sql stable security invoker set search_path='' as $$
with events as (select * from public.victor_quiz_events where quiz_id=qid),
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
revoke all on function public.quiz_insights(uuid) from public, anon, authenticated;
grant execute on function public.quiz_insights(uuid) to service_role;
