-- شغّل هذا الملف في Supabase > SQL Editor
-- يضيف نوع حساب "user" (مستخدم عادي) لا يستطيع نشر التطبيقات

alter table public.profiles drop constraint if exists profiles_account_type_check;
alter table public.profiles add constraint profiles_account_type_check
  check (account_type in ('user','individual','company'));

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone, account_type, commercial_register)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), new.raw_user_meta_data->>'phone',
    case new.raw_user_meta_data->>'account_type'
      when 'company' then 'company'
      when 'user' then 'user'
      else 'individual' end,
    new.raw_user_meta_data->>'commercial_register')
  on conflict do nothing;
  return new;
end $$;

-- منع المستخدم من تغيير نوع حسابه بنفسه (حتى لا يتحول إلى ناشر)
revoke update on public.profiles from anon, authenticated;
grant update (full_name, phone, commercial_register) on public.profiles to authenticated;

-- النشر مسموح لغير المستخدمين العاديين فقط
drop policy if exists apps_insert on public.apps;
create policy apps_insert on public.apps for insert to authenticated
  with check (
    owner_id = auth.uid() and status = 'pending' and downloads = 0 and reviewed_by is null
    and exists (select 1 from public.profiles p where p.id = auth.uid() and p.account_type <> 'user')
  );

-- لتحويل حساب موجود إلى مستخدم عادي:
-- update public.profiles set account_type = 'user' where id = (select id from auth.users where email = 'example@mail.com');
