alter table public.victor_quizzes add constraint archived_quiz_is_private check(not archived or live is null);
create function public.quiz_admin_gallery(op text, qid uuid default null, revision int default null, first_day date default '1970-01-01',last_day date default '9998-12-31',skip_rows int default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 lo timestamptz := first_day::timestamp at time zone 'America/Fortaleza';
 hi timestamptz := (last_day+1)::timestamp at time zone 'America/Fortaleza';
begin
 if not exists(select 1 from public.admin_users where user_id=auth.uid()) then raise exception 'Acesso restrito' using errcode='42501'; end if;
 if lo>=hi then raise exception 'Período inválido'; end if;
 if op='gallery' then return public.quiz_gallery(lo,hi); end if;
 if op='insights' then return public.quiz_window(qid,lo,hi); end if;
 if op='contacts' then return (select coalesce(jsonb_agg(t),'[]'::jsonb) from (select id,name,email,phone,created,handled,consent from public.quiz_contacts where quiz_id=qid and created>=lo and created<hi order by created desc,id limit 100 offset greatest(skip_rows,0)) t); end if;
 if op='archive' then
 update public.victor_quizzes set archived=true,rev=rev+1 where id=qid and rev=revision and live is null and not archived;
 if not found then raise exception 'Atualize a lista antes de excluir'; end if;
 return '{"ok":true}'::jsonb;
 end if;
 raise exception 'Operação desconhecida';
end $$;
revoke all on function public.quiz_admin_gallery(text,uuid,int,date,date,int) from public,anon;
grant execute on function public.quiz_admin_gallery(text,uuid,int,date,date,int) to authenticated;
