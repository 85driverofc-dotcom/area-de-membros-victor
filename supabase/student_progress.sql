create table public.student_lesson_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.course_lessons(id) on delete cascade,
  media_key text,
  seconds integer not null default 0 check (seconds between 0 and 604800),
  duration integer not null default 0 check (duration between seconds and 604800),
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id,lesson_id)
);
alter table public.student_lesson_progress enable row level security;
revoke all on public.student_lesson_progress from public,anon,authenticated,service_role;
grant select,insert,update on public.student_lesson_progress to service_role;

-- The Worker derives the UID from the verified session. Recheck course access before saving.
create function public.record_lesson_progress(p_uid uuid,p_lesson uuid,p_media text,p_seconds integer,p_duration integer,p_done boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 if current_user <> 'service_role' then raise exception 'service required'; end if;
 if not exists(
  select 1 from jsonb_array_elements(public.student_catalog(p_uid)->'courses') c
  cross join lateral jsonb_array_elements(c->'modules') m
  cross join lateral jsonb_array_elements(m->'lessons') l
  where l->>'id'=p_lesson::text and l->>'video_key' is not distinct from p_media
   and (p_media is not null or nullif(trim(l->>'body'),'') is not null or jsonb_array_length(l->'materials')>0)
 ) then return false; end if;
 insert into public.student_lesson_progress as t(user_id,lesson_id,media_key,seconds,duration,completed)
 values(p_uid,p_lesson,p_media,p_seconds,p_duration,coalesce(p_done,false))
 on conflict (user_id,lesson_id) do update set
   seconds=excluded.seconds,duration=excluded.duration,media_key=excluded.media_key,updated_at=clock_timestamp(),
   completed=coalesce(p_done,case when t.media_key is not distinct from p_media then t.completed else false end);
 return true;
end $$;
revoke all on function public.record_lesson_progress(uuid,uuid,text,integer,integer,boolean) from public,anon,authenticated;
grant execute on function public.record_lesson_progress(uuid,uuid,text,integer,integer,boolean) to service_role;
notify pgrst,'reload schema';
