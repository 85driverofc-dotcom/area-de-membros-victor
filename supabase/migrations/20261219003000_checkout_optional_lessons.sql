do $migration$
declare
 original text;
begin
 select pg_get_functiondef(p.oid) into strict original
 from pg_proc p where p.pronamespace='public'::regnamespace and p.proname='reserve_store_order';
 if strpos(original,'if not found or not public.checkout_has_lesson(c.product_id) then')=0 then
   raise exception 'Unexpected reserve_store_order definition';
 end if;
 execute replace(original,'if not found or not public.checkout_has_lesson(c.product_id) then','if not found then');
end $migration$;
