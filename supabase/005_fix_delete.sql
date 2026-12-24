-- شغّل هذا الملف في Supabase > SQL Editor (بعد 004)
-- مراجع سابق صار مستخدمًا عاديًا: كان العمود reviewed_by يمنع حذف حسابه
alter table public.apps drop constraint if exists apps_reviewed_by_fkey;
alter table public.apps add constraint apps_reviewed_by_fkey
  foreign key (reviewed_by) references public.profiles(id) on delete set null;
