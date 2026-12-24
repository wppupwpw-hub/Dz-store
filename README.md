# دزاير ستور – دليل التشغيل

مشروع ثابت (HTML + JS) يتصل مباشرة بـ Supabase. رموز التحقق تُرسل عبر Brevo بوصفه SMTP لـ Supabase Auth، ولا حاجة لخادم خاص.

## 1) قاعدة البيانات والتخزين
1. افتح Supabase > SQL Editor، والصق محتوى `supabase/schema.sql` كاملًا ثم Run.
2. يُنشئ الجداول والصلاحيات (RLS) ومخزنين: `icons` (عام) و`apks` (خاص).

## 2) إرسال رموز التحقق عبر Brevo
1. في Brevo: SMTP & API > SMTP. انسخ **SMTP login** وأنشئ **SMTP key** (ليست كلمة مرور الحساب).
2. في Brevo: Senders, Domains & Dedicated IPs > Senders، وأضف بريد الإرسال وفعّله. يفضّل توثيق النطاق (SPF/DKIM) كي لا تذهب الرسائل للبريد العشوائي.
3. في Supabase: Authentication > Emails > SMTP Settings، فعّل Custom SMTP:
   - Host: `smtp-relay.brevo.com` ، Port: `587`
   - Username: SMTP login ، Password: SMTP key
   - Sender email: بريدك الموثّق في Brevo
4. Authentication > Emails > Templates: في قوالب **Confirm signup** و**Reset Password** ضع في المحتوى:
   `<h2>رمز التحقق</h2><p style="font-size:24px"><b>{{ .Token }}</b></p>`
5. Authentication > Sign In / Providers > Email: فعّل Email وفعّل **Confirm email**، واجعل الحد الأدنى لطول كلمة السر 8، وطول الرمز 6 وصلاحيته 600 ثانية.
   التسجيل بالبريد وكلمة السر (مع تأكيدها)، ثم رمز يصل إلى البريد لتأكيد الحساب. الهاتف اختياري. «نسيت كلمة السر» ترسل رمزًا لتعيين كلمة جديدة.

## 3) ربط الواجهة
عدّل `config.js` بـ Project URL وanon public key من Project Settings > API.

## 4) تشغيل تجريبي محلي
الملفات تستخدم ES Modules فلا تعمل بالنقر المزدوج. من مجلد المشروع:
`npx serve .`  ثم افتح العنوان الظاهر. أضفه في Authentication > URL Configuration.

## 5) النشر
ارفع المجلد كما هو إلى Cloudflare Pages أو Netlify أو Vercel (موقع ثابت، دون أمر بناء). ثم ضع الرابط النهائي في Authentication > URL Configuration > Site URL.

## 6) إنشاء أول مدير
سجّل حسابًا من الموقع، ثم في SQL Editor:
`update public.profiles set role = 'admin' where id = (select id from auth.users where email = 'بريدك@example.com');`
وللمراجعين استخدم `role = 'moderator'`. سيظهر زر «مراجعة الطلبات» في لوحتهم.

## 7) ترقية قاعدة البيانات للمخطط (ملف 002)
بعد تشغيل `schema.sql`، شغّل `supabase/002_plan_alignment.sql` في SQL Editor. يضيف:
- `app_versions`: إصدارات التطبيق مع حالة الفحص ونتيجته وبصمة الشهادة. المنشور في `apps` يُنسخ من الإصدار عند القبول فقط، ولا يستطيع المطور كتابة مسار APK مباشرة.
- `app_assets` ومخزن `screenshots` (حتى 6 لقطات لكل تطبيق).
- `reports` (بلاغات)، `moderation_actions` (سجل تدقيق للمراجعين فقط)، `downloads` (بصمة جهاز مجهولة، تنزيل واحد يوميًا لكل جهاز في الإحصاء).
- دوال القرار `review_app` و`resolve_report` و`requeue_scan`. تأكيد بلاغ يوقف التطبيق فورًا. كل قرار يُسجَّل.
- صلاحيات المراجع لا تعمل إلا بعد المصادقة الثنائية (TOTP). تأكد أن MFA مفعّل في Supabase: Authentication > Sign In / Providers > Multi-Factor (TOTP). عند أول دخول للمراجع إلى «مراجعة الطلبات» يُطلب منه مسح رمز QR.

## 8) عامل الفحص الآلي (مجلد worker)
يلتقط كل إصدار جديد ويتحقق من: مطابقة packageName، وزيادة versionCode، وصحة التوقيع (apksigner)، وتثبيت شهادة التوقيع (أي تحديث بشهادة مختلفة يُحظر)، وفحص ClamAV، وVirusTotal اختياريًا، والأذونات الحساسة (رسائل، خدمات الوصول، تراكب الشاشة...). ويعيد فحص المنشور كل 7 أيام ويوقف التطبيق تلقائيًا عند اكتشاف تهديد.
1. انسخ `worker/.env.example` إلى `.env` وضع `SUPABASE_SERVICE_ROLE_KEY` (من Project Settings > API). هذا المفتاح سري ويبقى على خادم العامل فقط.
2. شغّله على أي VPS أو منصة تدعم Docker:
   `cd worker && docker build -t dz-scan . && docker run -d --restart=always --env-file .env dz-scan`
3. اختبار الدوال المحلية: `cd worker && node --test`
4. إن ظهرت حالة «تعذر الفحص» (مثلًا تعطل ClamAV) يضغط المراجع «إعادة الفحص» من لوحة المراجعة.
لا يمكن قبول إصدار فيه APK قبل أن تكون نتيجته «سليم» أو «تحذيرات» (والمراجع يرى التحذيرات قبل القرار). الإصدار «المحظور» يُرفض أو يُعاد فحصه.

## ما أُنجز من المخطط وما بقي
أُنجز: الحسابات برمز التحقق، الرفع، الفحص الآلي، المراجعة البشرية، التنزيل المباشر مع SHA-256 وبصمة الشهادة، التقييمات، البلاغات، لقطات الشاشة، الإصدارات، سجل التدقيق، إحصاء التنزيلات، 2FA للمراجعين.
لم يُنجز بعد: رمز التحقق عبر SMS للهاتف (البريد فقط)، رفع صورة السجل التجاري وشارة «موثّق»، الصفحات القانونية بالعربية والفرنسية، تحديد معدل الطلبات وWAF وCDN، النسخ الاحتياطي المجدول، البحث المتقدم (Meilisearch)، واستئناف التنزيل.

## حدود يجب معرفتها
- الباقة المجانية في Supabase تسمح بملفات حتى 50 م.ب ومساحة وحركة بيانات محدودة. التنزيلات الكثيرة لملفات APK تستهلك الحركة بسرعة.
- حد Brevo المجاني نحو 300 رسالة يوميًا.
- الفحص الآلي لا يغني عن المراجعة البشرية: ClamAV لا يكشف كل البرمجيات الخبيثة الخاصة بأندرويد. افحص التحذيرات والأذونات قبل القبول.
- الدفع الإلكتروني غير مشمول.

## النشر على Vercel
1. ارفع المشروع إلى GitHub (الملف `.vercelignore` يستبعد worker وsupabase).
2. Vercel > Add New > Project، واختر Framework Preset: Other. ملف `vercel.json` يضبط أمر البناء (`node build-config.mjs`) والمخرجات.
3. Environment Variables: `SUPABASE_URL` و`SUPABASE_ANON_KEY` (anon public فقط).
4. Deploy، ثم ضع رابط الموقع في Supabase: Authentication > URL Configuration (Site URL وRedirect URLs).
عامل الفحص (`worker/`) لا يعمل على Vercel، شغّله على VPS أو Docker.

## مستودعان منفصلان (موصى به)
- مستودع الموقع: كل شيء عدا `worker/` ← يُربط بـ Vercel. (لا يوجد فيه Dockerfile.)
- مستودع العامل: محتوى `worker/` في جذر المستودع ← يُربط بمنصة Docker (Render: نوع **Background Worker**).
على خادم 512 م.ب ضع `CLAM_ENABLED=false`، وإلا انهار العامل بنفاد الذاكرة. فعّل ClamAV فقط في خطة فيها 2 غ.ب RAM أو أكثر.

## ترتيب ملفات قاعدة البيانات
شغّل في SQL Editor بالترتيب، وتخطَّ ما شغّلته سابقًا:
`schema.sql` ثم `002_plan_alignment.sql` ثم `003_user_accounts.sql` ثم `004_delete_account.sql` ثم `005_fix_delete.sql` (كلها داخل `supabase/`).
