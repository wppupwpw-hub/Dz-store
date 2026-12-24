-- شغّل هذا الملف كاملًا في Supabase > SQL Editor

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text,
  account_type text not null default 'individual' check (account_type in ('individual','company')),
  commercial_register text,
  role text not null default 'user' check (role in ('user','moderator','admin')),
  created_at timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone, account_type, commercial_register)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), new.raw_user_meta_data->>'phone',
    case when new.raw_user_meta_data->>'account_type' = 'company' then 'company' else 'individual' end,
    new.raw_user_meta_data->>'commercial_register')
  on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('moderator','admin'))
$$;

alter table public.profiles enable row level security;
create policy profiles_read on public.profiles for select using (id = auth.uid() or public.is_staff());
revoke update on public.profiles from anon, authenticated;
grant update (full_name, phone, account_type, commercial_register) on public.profiles to authenticated;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create table public.apps (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  developer_name text not null default '',
  package_name text not null unique check (package_name ~* '^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$'),
  name text not null check (char_length(name) between 2 and 60),
  category text not null,
  origin text not null check (origin in ('dz','works')),
  short_desc text not null check (char_length(short_desc) between 10 and 80),
  full_desc text not null check (char_length(full_desc) between 30 and 1500),
  version text not null default '1.0.0',
  age_rating text not null default 'all',
  privacy_url text not null check (privacy_url ~ '^https://'),
  play_url text check (play_url is null or play_url ~ '^https://'),
  store_url text check (store_url is null or store_url ~ '^https://'),
  web_url text check (web_url is null or web_url ~ '^https://'),
  icon_path text,
  apk_path text,
  apk_size bigint,
  apk_sha256 text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','suspended')),
  reject_reason text,
  reviewed_by uuid references public.profiles(id),
  reviewed_at timestamptz,
  downloads int not null default 0,
  created_at timestamptz not null default now()
);

create function public.apps_set_developer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.developer_name := coalesce((select full_name from public.profiles where id = new.owner_id), '');
  return new;
end $$;
create trigger apps_developer before insert on public.apps
  for each row execute function public.apps_set_developer();

alter table public.apps enable row level security;
create policy apps_read on public.apps for select
  using (status = 'approved' or owner_id = auth.uid() or public.is_staff());
create policy apps_insert on public.apps for insert to authenticated
  with check (owner_id = auth.uid() and status = 'pending' and downloads = 0 and reviewed_by is null);
create policy apps_owner_update on public.apps for update to authenticated
  using (owner_id = auth.uid() and status <> 'suspended')
  with check (owner_id = auth.uid() and status = 'pending' and reviewed_by is null);
create policy apps_staff_update on public.apps for update to authenticated
  using (public.is_staff()) with check (public.is_staff());
create policy apps_owner_delete on public.apps for delete to authenticated using (owner_id = auth.uid());

revoke update on public.apps from anon, authenticated;
grant update (name, category, origin, short_desc, full_desc, version, age_rating, privacy_url,
  play_url, store_url, web_url, icon_path, apk_path, apk_size, apk_sha256,
  status, reject_reason, reviewed_by, reviewed_at) on public.apps to authenticated;

create table public.reviews (
  app_id uuid references public.apps(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  body text not null default '' check (char_length(body) <= 500),
  created_at timestamptz not null default now(),
  primary key (app_id, user_id)
);
alter table public.reviews enable row level security;
create policy reviews_read on public.reviews for select using (true);
create policy reviews_insert on public.reviews for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.apps a where a.id = app_id and a.status = 'approved'));
create policy reviews_update on public.reviews for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reviews_delete on public.reviews for delete to authenticated using (user_id = auth.uid() or public.is_staff());

create view public.app_ratings with (security_invoker = true) as
  select app_id, round(avg(rating), 1) as avg, count(*) as n from public.reviews group by app_id;

create function public.increment_downloads(p_app uuid) returns void
language sql security definer set search_path = public as $$
  update public.apps set downloads = downloads + 1 where id = p_app and status = 'approved'
$$;
grant execute on function public.increment_downloads(uuid) to anon, authenticated;

-- التخزين: الأيقونات عامة، وملفات APK خاصة ولا تُقرأ إلا للتطبيقات المقبولة أو لصاحبها أو للمراجعين
insert into storage.buckets (id, name, public, file_size_limit)
values ('icons','icons',true,2097152), ('apks','apks',false,52428800)
on conflict (id) do nothing;

create policy icons_read on storage.objects for select using (bucket_id = 'icons');
create policy icons_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'icons' and (storage.foldername(name))[1] = auth.uid()::text);
create policy icons_delete on storage.objects for delete to authenticated
  using (bucket_id = 'icons' and (storage.foldername(name))[1] = auth.uid()::text);

create policy apks_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'apks' and (storage.foldername(name))[1] = auth.uid()::text and lower(name) like '%.apk');
create policy apks_delete on storage.objects for delete to authenticated
  using (bucket_id = 'apks' and (storage.foldername(name))[1] = auth.uid()::text);
create policy apks_read on storage.objects for select using (
  bucket_id = 'apks' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.is_staff()
    or exists (select 1 from public.apps a where a.apk_path = name and a.status = 'approved')
  )
);
