-- شغّل هذا الملف في Supabase > SQL Editor
-- يتيح للمستخدم حذف حسابه بنفسه (يُحذف معه ملفه الشخصي وتطبيقاته وتقييماته وبلاغاته تلقائيًا)

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  -- حسابات المراجعين والمدير لا تُحذف ذاتيًا حتى لا يبقى النظام بلا مدير
  if exists (select 1 from public.profiles where id = auth.uid() and role in ('moderator','admin')) then
    raise exception 'staff accounts cannot self-delete';
  end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
