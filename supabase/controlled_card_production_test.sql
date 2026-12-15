begin;
do $$ begin
if not exists(select 1 from public.orders o join public.students s on s.id=o.student_id where o.id='e1a00000-0000-4000-8000-000000000003' and o.status='paid' and o.payment_method='pix' and o.provider_id is not null) then raise exception 'Prior test unavailable'; end if;
end $$;
insert into public.products(id,name,kind,price_cents,active,description,guarantee_days,access_days)
select 'e1a00000-0000-4000-8000-000000000011','Homologação Asaas — Cartão real',kind,1000,false,'Curso interno de homologação de pagamento por cartão.',7,1 from public.products where id='e1a00000-0000-4000-8000-000000000001'
on conflict(id) do nothing;
insert into public.checkouts(id,product_id,name,slug,allow_pix,allow_card,status) values('e1a00000-0000-4000-8000-000000000012','e1a00000-0000-4000-8000-000000000011','Homologação cartão interna','homologacao-cartao-interna-e1a',false,true,'draft') on conflict(id) do nothing;
insert into public.course_modules(id,product_id,title,published,position) values('e1a00000-0000-4000-8000-000000000014','e1a00000-0000-4000-8000-000000000011','Homologação de acesso por cartão',true,0) on conflict(id) do nothing;
insert into public.course_lessons(id,module_id,title,body,published,position) values('e1a00000-0000-4000-8000-000000000015','e1a00000-0000-4000-8000-000000000014','Cartão confirmado: acesso liberado!','Se você está lendo esta aula, o pagamento por cartão e a liberação do curso de teste estão funcionando.',true,0) on conflict(id) do nothing;
insert into public.orders(id,product_id,student_id,checkout_id,amount_cents,status,payment_method,access_days_snapshot)
select 'e1a00000-0000-4000-8000-000000000013','e1a00000-0000-4000-8000-000000000011',student_id,'e1a00000-0000-4000-8000-000000000012',1000,'pending','card',1 from public.orders where id='e1a00000-0000-4000-8000-000000000003' and status='paid'
on conflict(id) do nothing;
commit;
