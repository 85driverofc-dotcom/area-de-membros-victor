create table public.quiz_vsl_views(
 quiz_id uuid not null references public.victor_quizzes(id) on delete cascade,
 visit uuid not null, stage uuid not null, seconds integer not null, duration integer not null,
 shown boolean not null, finished boolean not null, updated timestamptz default now(),
 primary key(quiz_id,visit,stage)
);
alter table public.quiz_vsl_views enable row level security;
revoke all on public.quiz_vsl_views from public,anon,authenticated;
grant select,insert,update on public.quiz_vsl_views to service_role;
create function public.quiz_vsl_tick(qid uuid,sid uuid,vid uuid,watched int,total int,visible_cta boolean,done boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if total not between 1 and 86400 or watched not between 0 and total then return false; end if;
 if not exists(
 select 1 from public.victor_quiz_events e join public.victor_quizzes q on q.id=e.quiz_id
 cross join lateral jsonb_array_elements((case when e.variant='B' then q.live->'alt' else q.live end)->'steps') s
 where e.quiz_id=qid and e.visit=vid and e.step='visit' and e.edition=q.live->>'edition'
 and s->>'id'=sid::text and s->>'type'='offer' and s->'blocks' @> '[{"kind":"video","vsl":true}]'::jsonb
 ) then return false; end if;
 insert into public.quiz_vsl_views as v(quiz_id,visit,stage,seconds,duration,shown,finished)
 values(qid,vid,sid,watched,total,visible_cta,done and watched=total)
 on conflict(quiz_id,visit,stage) do update set seconds=greatest(v.seconds,excluded.seconds),
 shown=v.shown or excluded.shown,finished=v.finished or excluded.finished,updated=now();
 return true;
end $$;
revoke all on function public.quiz_vsl_tick(uuid,uuid,uuid,int,int,boolean,boolean) from public,anon,authenticated;
grant execute on function public.quiz_vsl_tick(uuid,uuid,uuid,int,int,boolean,boolean) to service_role;

create function public.quiz_vsl_report(qid uuid,first_day date default '1970-01-01',last_day date default '9998-12-31')
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select 1 from public.admin_users where user_id=auth.uid()) then raise exception 'Acesso restrito' using errcode='42501'; end if;
 return (with sessions as (
 select v.*,e.edition,e.variant,
 exists(select 1 from public.victor_quiz_events f where f.quiz_id=qid and f.visit=v.visit and f.step='checkout') clicked,
 exists(select 1 from public.victor_quiz_orders x join public.orders o on o.id=x.order_id where x.quiz_id=qid and x.visit=v.visit and o.status='paid') bought
 from public.quiz_vsl_views v join public.victor_quiz_events e using(quiz_id,visit)
 where v.quiz_id=qid and e.step='visit' and e.created>=first_day::timestamp at time zone 'America/Fortaleza'
 and e.created<(last_day+1)::timestamp at time zone 'America/Fortaleza'
 ), grouped as (
 select edition,variant,stage,seconds,count(*) n,count(*) filter(where shown) offers,
 count(*) filter(where clicked) clicks,count(*) filter(where bought) buyers,count(*) filter(where finished) ends,
 max(duration) duration from sessions group by 1,2,3,4
 ), stats as (
 select edition,variant,stage,max(duration) duration,sum(n) starts,sum(offers) offers,sum(clicks) clicks,sum(buyers) buyers,sum(ends) ends,
 round(sum(seconds*n)/sum(n)) average,jsonb_object_agg(seconds,n) histogram from grouped group by 1,2,3
 ) select coalesce(jsonb_agg(stats),'[]'::jsonb) from stats);
end $$;
revoke all on function public.quiz_vsl_report(uuid,date,date) from public,anon;
grant execute on function public.quiz_vsl_report(uuid,date,date) to authenticated;
