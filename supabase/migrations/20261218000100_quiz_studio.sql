create table public.victor_quizzes(
 id uuid primary key default gen_random_uuid(), slug text unique not null check(slug ~ '^[a-z0-9-]{3,80}$'),
 draft jsonb not null, live jsonb, rev integer not null default 1, updated timestamptz default now()
);
create table public.victor_quiz_events(
 quiz_id uuid references public.victor_quizzes(id), visit uuid not null, step text not null,
 created timestamptz default now(),primary key(quiz_id,visit,step)
);
create table public.victor_quiz_orders(
 order_id uuid primary key references public.orders(id) on delete cascade,
 quiz_id uuid not null, visit uuid not null,step text default 'checkout' check(step='checkout') not null,
 foreign key(quiz_id,visit,step) references public.victor_quiz_events(quiz_id,visit,step)
);
alter table public.victor_quizzes enable row level security;
alter table public.victor_quiz_events enable row level security;
alter table public.victor_quiz_orders enable row level security;
revoke all on public.victor_quizzes, public.victor_quiz_events, public.victor_quiz_orders from public,anon,authenticated;
grant select,insert,update on public.victor_quizzes to service_role;
grant select,insert on public.victor_quiz_events,public.victor_quiz_orders to service_role;
create function public.victor_quiz_list() returns jsonb language sql stable security invoker set search_path='' as $$
select coalesce(jsonb_agg(t order by updated desc),'[]'::jsonb) from (
 select q.id,q.slug,q.rev,q.draft,q.updated,q.live is not null as published,q.live is distinct from q.draft as changed,
 (select jsonb_object_agg(step,n) from (select step,count(*) n from public.victor_quiz_events where quiz_id=q.id group by step) e) as stats,
 (select jsonb_build_object('sales',count(*),'gross',coalesce(sum(o.amount_cents),0)) from public.victor_quiz_orders x join public.orders o on o.id=x.order_id where x.quiz_id=q.id and o.status='paid') as paid
 from public.victor_quizzes q
)t
$$;
revoke all on function public.victor_quiz_list() from public,anon,authenticated;
grant execute on function public.victor_quiz_list() to service_role;
