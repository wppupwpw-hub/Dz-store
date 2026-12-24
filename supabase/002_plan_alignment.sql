-- 002: مواءمة قاعدة البيانات مع المخطط (إصدارات، لقطات، بلاغات، سجل تدقيق، تنزيلات، 2FA للمراجعين)
-- شغّله في SQL Editor بعد schema.sql. لا يحذف أي بيانات موجودة.

-- 1) صلاحيات المراجعين لا تعمل إلا بعد المصادقة الثنائية (TOTP، مستوى aal2)
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
     and exists (select 1 from public.profiles where id = auth.uid() and role in ('moderator','admin'))
$$;

-- 2) أعمدة جديدة في apps: الإصدار المنشور وبصمة الشهادة المثبّتة
alter table public.apps
  add column if not exists version_code int,
  add column if not exists cert_sha256 text,
  add column if not exists current_version_id uuid;

-- المطور لا يكتب مسار APK أو بصمته مباشرة؛ تنتقل من جدول الإصدارات عند قبول المراجع فقط
revoke update (apk_path, apk_size, apk_sha256, version) on public.apps from authenticated;
-- تعديلات المراجعين تمر عبر الدوال أدناه (لتُسجَّل في سجل التدقيق)
drop policy if exists apps_staff_update on public.apps;

-- 3) الإصدارات
create table public.app_versions (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  uploaded_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  version text not null check (char_length(version) between 1 and 30),
  version_code int,
  release_notes text not null default '' check (char_length(release_notes) <= 1000),
  apk_path text,
  apk_size bigint,
  apk_sha256 text,
  cert_sha256 text,
  permissions text[] not null default '{}',
  dangerous_permissions text[] not null default '{}',
  scan_status text not null default 'queued' check (scan_status in ('none','queued','scanning','clean','warning','blocked','failed')),
  scan_started_at timestamptz,
  last_rescan_at timestamptz,
  scan_report jsonb,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  reject_reason text,
  created_at timestamptz not null default now()
);
create unique index app_versions_one_pending on public.app_versions(app_id) where status = 'pending';
create index app_versions_scan_queue on public.app_versions(scan_status) where scan_status in ('queued','scanning');

alter table public.app_versions enable row level security;
create policy versions_read on public.app_versions for select
  using (public.is_staff() or exists (select 1 from public.apps a where a.id = app_id and a.owner_id = auth.uid()));
create policy versions_insert on public.app_versions for insert to authenticated
  with check (
    uploaded_by = auth.uid()
    and exists (select 1 from public.apps a where a.id = app_id and a.owner_id = auth.uid() and a.status <> 'suspended')
    and status = 'pending' and scan_report is null and cert_sha256 is null
    and permissions = '{}' and dangerous_permissions = '{}'
    and ((apk_path is null and scan_status = 'none')
      or (apk_path is not null and scan_status = 'queued' and apk_path like auth.uid()::text || '/%'))
  );
-- لا تعديل مباشر: العامل (service_role) والدوال فقط

-- 4) لقطات الشاشة
create table public.app_assets (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  kind text not null default 'screenshot' check (kind = 'screenshot'),
  path text not null,
  position int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.app_assets enable row level security;
create policy assets_read on public.app_assets for select
  using (exists (select 1 from public.apps a where a.id = app_id and (a.status = 'approved' or a.owner_id = auth.uid() or public.is_staff())));
create policy assets_insert on public.app_assets for insert to authenticated
  with check (exists (select 1 from public.apps a where a.id = app_id and a.owner_id = auth.uid())
    and path like auth.uid()::text || '/%');
create policy assets_delete on public.app_assets for delete to authenticated
  using (exists (select 1 from public.apps a where a.id = app_id and a.owner_id = auth.uid()));

create function public.assets_limit() returns trigger language plpgsql as $$
begin
  if (select count(*) from public.app_assets where app_id = new.app_id) >= 6 then
    raise exception 'max 6 screenshots';
  end if;
  return new;
end $$;
create trigger assets_limit before insert on public.app_assets
  for each row execute function public.assets_limit();

insert into storage.buckets (id, name, public, file_size_limit)
values ('screenshots','screenshots',true,2097152) on conflict (id) do nothing;
create policy shots_read on storage.objects for select using (bucket_id = 'screenshots');
create policy shots_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);
create policy shots_delete on storage.objects for delete to authenticated
  using (bucket_id = 'screenshots' and (storage.foldername(name))[1] = auth.uid()::text);

-- 5) البلاغات
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  app_id uuid not null references public.apps(id) on delete cascade,
  reporter_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  reason text not null check (reason in ('malware','impersonation','illegal','other')),
  details text not null default '' check (char_length(details) <= 500),
  status text not null default 'open' check (status in ('open','confirmed','dismissed')),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index reports_one_open on public.reports(app_id, reporter_id) where status = 'open';
alter table public.reports enable row level security;
create policy reports_read on public.reports for select using (reporter_id = auth.uid() or public.is_staff());
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = auth.uid() and status = 'open' and resolved_by is null
    and exists (select 1 from public.apps a where a.id = app_id and a.status = 'approved'));

-- 6) سجل التدقيق (قراءة للمراجعين فقط، والكتابة من الدوال فقط)
create table public.moderation_actions (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  app_id uuid references public.apps(id) on delete set null,
  version_id uuid references public.app_versions(id) on delete set null,
  action text not null,
  reason text,
  created_at timestamptz not null default now()
);
alter table public.moderation_actions enable row level security;
create policy audit_read on public.moderation_actions for select using (public.is_staff());

-- 7) التنزيلات (بصمة جهاز مجهولة، تنزيل واحد لكل جهاز يوميًا في الإحصاء)
create table public.downloads (
  id bigint generated always as identity primary key,
  app_id uuid not null references public.apps(id) on delete cascade,
  version_id uuid references public.app_versions(id) on delete set null,
  device_hash text not null check (device_hash ~ '^[0-9a-f]{64}$'),
  day date not null default current_date,
  created_at timestamptz not null default now(),
  unique (app_id, device_hash, day)
);
alter table public.downloads enable row level security;
create policy downloads_read on public.downloads for select
  using (public.is_staff() or exists (select 1 from public.apps a where a.id = app_id and a.owner_id = auth.uid()));

create function public.record_download(p_app uuid, p_device text) returns void
language plpgsql security definer set search_path = public as $$
declare vid uuid; n int;
begin
  select current_version_id into vid from public.apps where id = p_app and status = 'approved';
  if not found then return; end if;
  insert into public.downloads (app_id, version_id, device_hash) values (p_app, vid, p_device)
    on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then update public.apps set downloads = downloads + 1 where id = p_app; end if;
end $$;
grant execute on function public.record_download(uuid, text) to anon, authenticated;
drop function if exists public.increment_downloads(uuid);

-- 8) قرار المراجعة (قبول/رفض الطلب الجديد أو الإصدار الجديد) مع سجل تدقيق
create function public.review_app(p_app uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  a public.apps; v public.app_versions;
  r text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into a from public.apps where id = p_app for update;
  if not found then raise exception 'app not found'; end if;
  if a.status = 'suspended' then raise exception 'app suspended'; end if;
  select * into v from public.app_versions where app_id = p_app and status = 'pending' for update;
  if v.id is null and a.status <> 'pending' then raise exception 'nothing to review'; end if;

  if p_approve then
    if v.id is not null and v.apk_path is not null and v.scan_status not in ('clean','warning') then
      raise exception 'scan not passed';
    end if;
    if v.id is not null then
      update public.app_versions set status = 'approved' where id = v.id;
      update public.apps set version = v.version, version_code = coalesce(v.version_code, version_code),
        apk_path = v.apk_path, apk_size = v.apk_size, apk_sha256 = v.apk_sha256,
        cert_sha256 = coalesce(cert_sha256, v.cert_sha256), current_version_id = v.id
      where id = a.id;
    end if;
    update public.apps set status = 'approved', reject_reason = null, reviewed_by = auth.uid(), reviewed_at = now()
      where id = a.id;
  else
    if r is null then raise exception 'reason required'; end if;
    if v.id is not null then
      update public.app_versions set status = 'rejected', reject_reason = r where id = v.id;
    end if;
    if a.status = 'pending' then
      update public.apps set status = 'rejected', reject_reason = r, reviewed_by = auth.uid(), reviewed_at = now()
        where id = a.id;
    end if;
  end if;
  insert into public.moderation_actions (actor_id, app_id, version_id, action, reason)
    values (auth.uid(), a.id, v.id, case when p_approve then 'approve' else 'reject' end, r);
end $$;
grant execute on function public.review_app(uuid, boolean, text) to authenticated;

-- 9) حسم البلاغ: التأكيد يوقف التطبيق فورًا
create function public.resolve_report(p_report uuid, p_confirm boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare rp public.reports;
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into rp from public.reports where id = p_report and status = 'open' for update;
  if not found then raise exception 'report not open'; end if;
  update public.reports set status = case when p_confirm then 'confirmed' else 'dismissed' end,
    resolved_by = auth.uid(), resolved_at = now() where id = rp.id;
  if p_confirm then
    update public.apps set status = 'suspended', reject_reason = 'أُوقف بعد بلاغ مؤكد' where id = rp.app_id;
  end if;
  insert into public.moderation_actions (actor_id, app_id, action, reason)
    values (auth.uid(), rp.app_id, case when p_confirm then 'report_confirmed_suspend' else 'report_dismissed' end,
      nullif(trim(coalesce(p_note, '')), ''));
end $$;
grant execute on function public.resolve_report(uuid, boolean, text) to authenticated;

-- 10) إعادة طلب الفحص بعد فشل العامل (مثلًا انقطاع ClamAV)
create function public.requeue_scan(p_version uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden' using errcode = '42501'; end if;
  update public.app_versions set scan_status = 'queued', scan_started_at = null
    where id = p_version and status = 'pending' and apk_path is not null and scan_status in ('failed','blocked');
  insert into public.moderation_actions (actor_id, version_id, action) values (auth.uid(), p_version, 'requeue_scan');
end $$;
grant execute on function public.requeue_scan(uuid) to authenticated;
