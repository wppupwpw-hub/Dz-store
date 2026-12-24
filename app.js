import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

// إن لم يُضبط config.js أو تعذّر تحميل مكتبة Supabase تبقى الواجهة تعمل وتعرض رسالة واضحة بدل أن تتعطل كل الأزرار
const SETUP_MSG = "لم يُربط المشروع بـ Supabase بعد. عدّل ملف config.js.";
const OFF = () => ({ data: [], error: { message: SETUP_MSG } });
const chain = () => new Proxy(function () {}, { get: (_, k) => (k === "then" ? (f) => f(OFF()) : chain()), apply: () => chain() });
let sb, SETUP = false;
try {
  if (/YOUR-PROJECT|YOUR-ANON/.test(SUPABASE_URL + SUPABASE_ANON_KEY)) throw 0;
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm");
  sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
} catch {
  SETUP = true;
  sb = {
    from: chain, rpc: chain,
    storage: { from: () => ({ getPublicUrl: () => ({ data: { publicUrl: "" } }), createSignedUrl: chain, upload: chain, remove: chain }) },
    auth: new Proxy({ getSession: async () => ({ data: { session: null } }), onAuthStateChange() {}, signOut: async () => ({}) },
      { get: (t, k) => (k in t ? t[k] : async () => ({ data: null, error: { message: SETUP_MSG } })) }),
  };
}
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const CATS = ["النقل والتوصيل", "المال والبنوك", "الاتصالات", "التسوق والإعلانات", "الخدمات الحكومية", "التعليم", "الألعاب", "أخرى"];
const COLORS = ["#1E2933", "#16342B", "#2A2B36", "#25303F", "#33291F", "#1F2F2F"];
const LABEL = { pending: "قيد المراجعة", approved: "منشور", rejected: "مرفوض", suspended: "موقوف" };
const st = { tab: "apps", cat: "الكل", origin: "all", q: "", apps: [], ratings: {}, user: null, profile: null };
const dlg = $("#dlg");

const val = (id) => ($("#" + id)?.value || "").trim();
const field = (id, label, type = "text", extra = "") => `<label>${label}<input id="${id}" type="${type}" ${extra}></label>`;
const mb = (n) => (n / 1048576).toFixed(1) + " م.ب";
const https = (u) => /^https:\/\//.test(u);
let tt;
function toast(t) { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => e.classList.remove("on"), 2800); }
function show(h) { $("#dbody").innerHTML = h; if (!dlg.open) dlg.showModal(); }
/* ---------- صفحة الحساب (صفحة حقيقية داخل التطبيق وليست نافذة منبثقة) ---------- */
let onPage = false;
function setPage(on) {
  if (on === onPage) return;
  onPage = on;
  document.body.classList.toggle("onpage", on);
  $("#page").hidden = !on;
  if (on) { if (dlg.open) dlg.close(); markTab("acc"); history.pushState({ pg: 1 }, ""); }
  else { markTab(st.tab); if (history.state?.pg) history.back(); }
  scrollTo(0, 0);
}
function page(h) { $("#pbody").innerHTML = h; setPage(true); scrollTo(0, 0); }
window.addEventListener("popstate", () => { if (onPage) { onPage = false; document.body.classList.remove("onpage"); $("#page").hidden = true; markTab(st.tab); } });
const isStaff = () => ["moderator", "admin"].includes(st.profile?.role);

/* ---------- الكتالوج ---------- */
const iconUrl = (p) => sb.storage.from("icons").getPublicUrl(p).data.publicUrl;
const CI = {
  "النقل والتوصيل": ["#1E2933", '<path d="M2.5 6.5h11.5v10H2.5z"/><path d="M14 10h4.2l3.3 3.4v3.1H14"/><circle cx="7" cy="17.8" r="2"/><circle cx="17.5" cy="17.8" r="2"/>'],
  "المال والبنوك": ["#16342B", '<path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h11.5v3"/><path d="M3.5 7.5V17A2.5 2.5 0 0 0 6 19.5h13a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H6a2.5 2.5 0 0 1-2.5-.5z"/><circle cx="16" cy="13.8" r="1.2"/>'],
  "الاتصالات": ["#25303F", '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>'],
  "التسوق والإعلانات": ["#3A2A22", '<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/>'],
  "الخدمات الحكومية": ["#2A2B36", '<path d="M3 9.5 12 4l9 5.5"/><path d="M5 10.5v7.5M9.7 10.5v7.5M14.3 10.5v7.5M19 10.5v7.5M3 20.5h18"/>'],
  "التعليم": ["#1F2F2F", '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5v13"/>'],
  "الألعاب": ["#2B2540", '<path class="gp" d="M7.5 3.8h9a5.5 5.5 0 0 1 5.4 4.6l1 6.6a3.7 3.7 0 0 1-6.3 3.1L14.6 15.8H9.4l-2 1.9A3.7 3.7 0 0 1 1.1 14.6l1-6.2a5.5 5.5 0 0 1 5.4-4.6z"/><path class="gk" d="M8 6.6v5.2M5.4 9.2h5.2"/><circle class="gd" cx="15.8" cy="8.4" r="1.4"/><circle class="gd" cx="18.6" cy="11.2" r="1.4"/>'],
  "أخرى": ["#2B3036", '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>'],
};
const ci = (c) => CI[c] || CI["أخرى"];
const svg = (c) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ci(c)[1]}</svg>`;
function icon(a) {
  return `<span class="ic">${a.icon_path ? `<img src="${esc(iconUrl(a.icon_path))}" alt="">` : svg(a.category)}</span>`;
}
async function loadApps() {
  if (!st.apps.length) $("#grid").innerHTML = '<div class="sk"></div>'.repeat(6);
  const { data, error } = await sb.from("apps").select("*").eq("status", "approved").order("created_at", { ascending: false }).limit(500);
  if (error) { toast(SETUP ? SETUP_MSG : "تعذر تحميل التطبيقات"); $("#grid").innerHTML = `<div class="empty">${SETUP ? SETUP_MSG : "تعذر تحميل التطبيقات"}</div>`; return; }
  st.apps = data;
  const r = await sb.from("app_ratings").select("*");
  st.ratings = Object.fromEntries((r.data || []).map((x) => [x.app_id, x]));
  render();
}
function filtered() {
  const q = st.q.toLowerCase();
  return st.apps.filter((a) =>
    (st.tab === "games" ? a.category === "الألعاب" : a.category !== "الألعاب") &&
    (st.cat === "الكل" || a.category === st.cat) &&
    (st.origin === "all" || a.origin === st.origin) &&
    (!q || (a.name + a.short_desc + a.category).toLowerCase().includes(q)));
}
function card(a) {
  const rt = st.ratings[a.id];
  return `<button class="card" data-id="${a.id}">${icon(a)}<span><h3>${esc(a.name)}</h3><p>${esc(a.short_desc)}</p><span class="meta"><span class="tag${a.origin === "dz" ? " dz" : ""}">${a.origin === "dz" ? "جزائري" : "يعمل في الجزائر"}</span><span>${esc(a.category)}</span>${rt ? `<span class="rate"><i>★</i> ${Number(rt.avg).toFixed(1)}</span>` : ""}${a.apk_path ? `<span class="br"></span><span class="verified">APK متاح</span>` : ""}</span></span><span class="go">عرض</span></button>`;
}
function render() {
  const cats = ["الكل", ...new Set(st.apps.filter((a) => a.category !== "الألعاب").map((a) => a.category))];
  $("#afil").innerHTML = st.cat !== "الكل" ? `<button class="afil" data-cat="الكل" aria-label="إلغاء الفئة">${esc(st.cat)} <b>×</b></button>` : "";
  $("#chips").innerHTML = cats.map((c) => `<button class="chip" aria-pressed="${c === st.cat}" data-cat="${esc(c)}">${c === "الكل" ? "" : svg(c)}${esc(c)}</button>`).join("");
  const r = filtered();
  const games = st.tab === "games";
  $("#count").textContent = r.length ? r.length + (games ? " لعبة" : " تطبيق") : "";
  $("#q").placeholder = games ? "ابحث عن لعبة..." : "ابحث عن تطبيق...";
  $("#q").setAttribute("aria-label", games ? "ابحث عن لعبة" : "ابحث عن تطبيق");
  $("#grid").innerHTML = r.length ? r.map(card).join("")
    : games && !st.q ? noGames() : `<div class="empty">لا توجد نتائج. جرّب كلمة أخرى.</div>`;
}
/* شاشة الألعاب الفارغة: زر النشر للمطور فقط، دون تكرار أزرار موجودة في الصفحة */
function noGames() {
  const dev = st.user && st.profile?.account_type !== "user";
  return `<div class="empty card-empty"><span class="big">${svg("الألعاب")}</span><h3>لا توجد ألعاب بعد</h3><p>${dev ? "كن أول من ينشر لعبة جزائرية." : "ستظهر الألعاب هنا فور نشرها."}</p>${dev ? `<button class="btn main" data-act="publish-game"><span>انشر لعبتك</span></button>` : ""}</div>`;
}
const link = (u, l, s) => u ? `<a class="btn" href="${esc(u)}" target="_blank" rel="noopener noreferrer"><span>${l}</span><small>${s}</small></a>` : "";
function detail(id) {
  const a = st.apps.find((x) => x.id === id); if (!a) return;
  show(`<div class="dh">${icon(a)}<div><h2>${esc(a.name)}</h2><div class="meta"><span class="tag${a.origin === "dz" ? " dz" : ""}">${a.origin === "dz" ? "جزائري" : "يعمل في الجزائر"}</span><span>${esc(a.developer_name)}</span><span>الإصدار ${esc(a.version)}</span></div></div></div>
  <div class="db"><p>${esc(a.short_desc)}</p><div id="shots" class="shots"></div><p>${esc(a.full_desc)}</p><div class="acts">
  ${a.apk_path ? `<button class="btn main" data-dl="${a.id}"><span>تنزيل APK مباشرة</span><small>${mb(a.apk_size || 0)}</small></button>` : ""}
  ${link(a.play_url, "Google Play", "أندرويد")}${link(a.store_url, "App Store", "آيفون")}${link(a.web_url, "الموقع الرسمي", "المطور")}${link(a.privacy_url, "سياسة الخصوصية", "")}</div>
  ${a.apk_sha256 ? `<div class="note">SHA-256: <code>${esc(a.apk_sha256)}</code></div>` : ""}${a.cert_sha256 ? `<div class="note">بصمة شهادة التوقيع: <code>${esc(a.cert_sha256)}</code></div>` : ""}
  <button class="link" data-report="${a.id}">الإبلاغ عن مشكلة</button><h3>التقييمات</h3><div id="rv">جارٍ التحميل...</div></div>`);
  loadReviews(id); loadShots(id);
}
async function download(id) {
  const a = st.apps.find((x) => x.id === id);
  const { data, error } = await sb.storage.from("apks").createSignedUrl(a.apk_path, 120, { download: `${a.package_name}-${a.version}.apk` });
  if (error) return toast("تعذر إنشاء رابط التنزيل");
  deviceHash().then((h) => sb.rpc("record_download", { p_app: id, p_device: h }));
  location.href = data.signedUrl;
}
async function loadReviews(id) {
  const { data } = await sb.from("reviews").select("rating,body").eq("app_id", id).order("created_at", { ascending: false }).limit(20);
  const list = (data || []).map((r) => `<div class="note">${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}<br>${esc(r.body)}</div>`).join("") || `<div class="note">لا توجد تقييمات بعد.</div>`;
  const form = st.user ? `<div class="f" style="margin-top:10px"><label>تقييمك<select id="rt">${[5, 4, 3, 2, 1].map((n) => `<option>${n}</option>`).join("")}</select></label><label>تعليق<textarea id="rb" rows="2" maxlength="500"></textarea></label><button class="btn main" data-rate="${id}"><span>إرسال التقييم</span></button></div>` : `<div class="note">سجّل الدخول لتقييم التطبيق.</div>`;
  const box = $("#rv"); if (box) box.innerHTML = list + form;
}
async function rate(id) {
  const { error } = await sb.from("reviews").upsert({ app_id: id, user_id: st.user.id, rating: +val("rt"), body: val("rb") }, { onConflict: "app_id,user_id" });
  toast(!error ? "تم حفظ تقييمك" : error.code === "42501" ? "لا يمكن تقييم تطبيق لم يُقبل بعد." : error.code === "23503" ? "ملفك الشخصي غير موجود." : "تعذر حفظ التقييم: " + error.message);
  if (!error) { await loadApps(); loadReviews(id); }
}

/* ---------- الحسابات (رمز تحقق عبر البريد) ---------- */
async function refresh() {
  const { data: { session } } = await sb.auth.getSession();
  st.user = session?.user || null; st.profile = null;
  if (st.user) st.profile = (await sb.from("profiles").select("*").eq("id", st.user.id).maybeSingle()).data;
  $("#acct").textContent = st.user ? (st.profile?.full_name || "حسابي") : "إنشاء حساب";
  $("#login").hidden = !!st.user;
  
  
}
/* حقل بنص إرشادي داخلي، مع عنوان مخفي لقارئات الشاشة */
const afield = (id, label, type = "text", extra = "") => `<label><span class="sr">${label}</span><input id="${id}" type="${type}" placeholder="${label}" ${extra}></label>`;
const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const pwfield = (id, label, extra) => `<div class="pw">${afield(id, label, "password", `dir="ltr" ${extra}`)}<button type="button" class="eye" data-eye="${id}" aria-label="إظهار كلمة السر" aria-pressed="false">${EYE}</button></div>`;
function authView(mode) {
  const su = mode === "signup", fg = mode === "forgot";
  const tab = (m, l) => `<button data-act="go-${m}" aria-pressed="${mode === m}">${l}</button>`;
  page(`<div class="db auth${su ? " su" : ""}">
  <div class="ahead"><img src="icon.svg" alt="" width="72" height="72"><h2>${fg ? "استعادة كلمة السر" : "دزاير ستور"}</h2>${fg ? "<p>سنرسل رمزًا إلى بريدك.</p>" : ""}</div>
  ${fg ? "" : `<div class="seg2" role="group" aria-label="الدخول أو إنشاء حساب">${tab("login", "تسجيل الدخول")}${tab("signup", "إنشاء حساب")}</div>`}
  <div class="f">
  ${su ? `<label><span class="sr">نوع الحساب</span><select id="at"><option value="user" selected>مستخدم</option><option value="individual">مطور فرد أو شركة</option></select></label><label><span class="sr" id="fnt">الاسم الكامل</span><input id="fn" type="text" autocomplete="name" placeholder="الاسم الكامل"></label>${afield("ph", "الهاتف (اختياري)", "tel", 'dir="ltr" autocomplete="tel"')}<label id="rcl" hidden><span class="sr">السجل التجاري</span><input id="rc" type="text" inputmode="numeric" placeholder="السجل التجاري (للشركات فقط)"></label>` : ""}
  ${afield("em", "البريد الإلكتروني", "email", 'dir="ltr" autocomplete="email"')}
  ${fg ? "" : pwfield("pw", su ? "كلمة السر (8 أحرف)" : "كلمة السر", `autocomplete="${su ? "new-password" : "current-password"}"${su ? ' minlength="8"' : ""}`)}
  ${su ? pwfield("pw2", "تأكيد كلمة السر", 'autocomplete="new-password"') : ""}
  <div class="err" id="er"></div>
  <div class="arow"><button class="btn main" data-act="do-${mode}"><span>${su ? "إنشاء الحساب" : fg ? "إرسال الرمز" : "دخول"}</span></button>
  ${su ? "" : `<button class="link forgot" data-act="go-${fg ? "login" : "forgot"}"><span>${fg ? "رجوع للدخول" : "نسيت كلمة السر؟"}</span></button>`}</div></div></div>`);
}
const MIN_PW = 8;
function pwError(allowEmpty) {
  const p = $("#pw")?.value || "", p2 = $("#pw2")?.value || "";
  if (p.length < MIN_PW) return `كلمة السر ${MIN_PW} أحرف على الأقل.`;
  if (p !== p2) return "كلمتا السر غير متطابقتين.";
  return "";
}
function codeView(email, type) {
  const rec = type === "recovery";
  page(`<div class="db"><h2>${rec ? "كلمة سر جديدة" : "أكّد بريدك"}</h2><p>أرسلنا رمزًا إلى ${esc(email)}. تحقق من البريد العشوائي إن لم يصل.</p><div class="f">${field("cd", "رمز التحقق", "text", 'inputmode="numeric" maxlength="10" dir="ltr" autocomplete="one-time-code"')}
  ${rec ? field("pw", "كلمة السر الجديدة", "password", 'dir="ltr" autocomplete="new-password"') + field("pw2", "تأكيد كلمة السر", "password", 'dir="ltr" autocomplete="new-password"') : ""}
  <div class="err" id="er"></div><button class="btn main" data-act="verify" data-email="${esc(email)}" data-type="${type}"><span>${rec ? "حفظ ودخول" : "تأكيد"}</span></button></div></div>`);
}
async function doSignup() {
  const er = $("#er"), email = val("em"), m = { full_name: val("fn"), phone: val("ph") || null, account_type: val("at"), commercial_register: null };
  if (m.account_type === "individual" && val("rc")) m.account_type = "company";
  if (m.account_type === "company") m.commercial_register = val("rc") || null;
  if (m.full_name.length < 3) return (er.textContent = "أدخل الاسم الكامل.");
  if (m.phone && m.phone.replace(/\D/g, "").length < 9) return (er.textContent = "الهاتف غير صحيح (9 أرقام على الأقل) أو اتركه فارغًا.");
  if (m.account_type === "company" && !m.commercial_register) return (er.textContent = "السجل التجاري مطلوب للشركات.");
  if (!/^\S+@\S+\.\S+$/.test(email)) return (er.textContent = "أدخل بريدًا صحيحًا.");
  const pe = pwError(); if (pe) return (er.textContent = pe);
  er.textContent = "جارٍ الإنشاء...";
  const { data, error } = await sb.auth.signUp({ email, password: $("#pw").value, options: { data: m } });
  if (error) return (er.textContent = /registered|exists/i.test(error.message) ? "هذا البريد مسجل بالفعل. سجّل الدخول." : "تعذر إنشاء الحساب: " + error.message);
  if (data.user && data.user.identities?.length === 0) return (er.textContent = "هذا البريد مسجل بالفعل. سجّل الدخول.");
  if (data.session) { await refresh(); toast("تم إنشاء الحساب"); return dashboard(); }
  codeView(email, "signup");
}
async function doLogin() {
  const er = $("#er"), email = val("em"), password = $("#pw").value;
  if (!/^\S+@\S+\.\S+$/.test(email) || !password) return (er.textContent = "أدخل البريد وكلمة السر.");
  er.textContent = "جارٍ الدخول...";
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) {
    if (/not confirmed/i.test(error.message)) { await sb.auth.resend({ type: "signup", email }); return codeView(email, "signup"); }
    return (er.textContent = SETUP ? SETUP_MSG : "البريد أو كلمة السر غير صحيحة.");
  }
  await refresh(); toast("تم تسجيل الدخول"); dashboard();
}
async function doForgot() {
  const er = $("#er"), email = val("em");
  if (!/^\S+@\S+\.\S+$/.test(email)) return (er.textContent = "أدخل بريدًا صحيحًا.");
  const { error } = await sb.auth.resetPasswordForEmail(email);
  if (error) return (er.textContent = "تعذر إرسال الرمز: " + error.message);
  codeView(email, "recovery");
}
async function verify(email, type) {
  if (type === "recovery") { const pe = pwError(); if (pe) return ($("#er").textContent = pe); }
  const { error } = await sb.auth.verifyOtp({ email, token: val("cd"), type });
  if (error) return ($("#er").textContent = "الرمز غير صحيح أو منتهي.");
  if (type === "recovery") {
    const u = await sb.auth.updateUser({ password: $("#pw").value });
    if (u.error) return ($("#er").textContent = "تعذر حفظ كلمة السر: " + u.error.message);
  }
  await refresh(); toast(type === "recovery" ? "تم تغيير كلمة السر" : "تم تأكيد الحساب"); dashboard();
}

/* ---------- لوحة المطور ---------- */
const SCAN = { none: "بدون ملف APK", queued: "بانتظار الفحص", scanning: "جارٍ الفحص", clean: "الفحص سليم", warning: "فحص بتحذيرات", blocked: "محظور آليًا", failed: "تعذر الفحص" };
const REASONS = { malware: "برمجية خبيثة", impersonation: "انتحال هوية أو علامة", illegal: "محتوى مخالف للقانون", other: "سبب آخر" };
const sha256hex = async (data) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))].map((b) => b.toString(16).padStart(2, "0")).join("");
async function deviceHash() {
  let id;
  try { id = localStorage.getItem("dz_dev"); if (!id) { id = crypto.randomUUID(); localStorage.setItem("dz_dev", id); } } catch { id = crypto.randomUUID(); }
  return sha256hex(new TextEncoder().encode(id));
}
async function checkApk(f) {
  if (!/\.apk$/i.test(f.name) || f.size > 52428800) return "ملف APK فقط وبحد أقصى 50 م.ب.";
  const h = new Uint8Array(await f.slice(0, 4).arrayBuffer());
  return h[0] !== 0x50 || h[1] !== 0x4b ? "الملف ليس APK صالحًا." : "";
}
async function dashboard() {
  if (!st.user) return authView("signup");
  const dev = st.profile?.account_type !== "user"; /* المستخدم العادي لا ينشر تطبيقات */
  const { data } = !dev ? { data: [] } : await sb.from("apps").select("id,name,version,status,reject_reason,downloads,app_versions(version,status,scan_status,scan_report,reject_reason,created_at)").eq("owner_id", st.user.id).order("created_at", { ascending: false });
  const row = (a) => {
    const v = [...(a.app_versions || [])].sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
    const pend = v && v.status === "pending";
    const issues = pend ? (v.scan_report?.checks || []).filter((c) => c.level !== "ok").map((c) => `<br>• ${esc(c.detail)}`).join("") : "";
    return `<div class="note"><b>${esc(a.name)}</b> ${esc(a.version)} <span class="verified">${LABEL[a.status]}</span> · ${a.downloads} تنزيل
    ${pend ? `<br>الإصدار ${esc(v.version)} قيد المراجعة (${SCAN[v.scan_status]})${issues}` : ""}
    ${v && v.status === "rejected" && v.reject_reason ? `<br>رُفض الإصدار ${esc(v.version)}: ${esc(v.reject_reason)}` : ""}
    ${a.reject_reason && a.status !== "approved" ? `<br>السبب: ${esc(a.reject_reason)}` : ""}
    <br>${a.status !== "suspended" && !pend ? `<button class="link" data-newver="${a.id}">رفع إصدار جديد</button> · ` : ""}<button class="link" data-del="${a.id}">حذف</button></div>`;
  };
  const name = st.profile?.full_name || "حسابي";
  const role = isStaff() ? "فريق المراجعة" : dev ? "حساب مطور" : "حساب مستخدم";
  const can = (d, t) => `<li><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>${t}</li>`;
  page(`<div class="db acc">
  <div class="prof"><span class="av">${esc([...name.trim()][0] || "د")}</span><h2>${esc(name)}</h2><p dir="ltr">${esc(st.user.email)}</p><span class="verified">${role}</span></div>
  ${dev || isStaff() ? `<div class="acts">${dev ? `<button class="btn main" data-act="upload"><span>رفع تطبيق جديد</span></button>` : ""}${isStaff() ? `<button class="btn" data-act="queue"><span>مراجعة الطلبات</span></button>` : ""}</div>` : ""}
  ${dev ? `<h3>تطبيقاتي</h3>${(data || []).map(row).join("") || `<div class="note">لم ترفع أي تطبيق بعد.</div>`}` : `<h3>ماذا يمكنك أن تفعل</h3><ul class="can">${can("M12 4v11M7 11l5 5 5-5M5 20h14", "تنزيل التطبيقات")}${can("m12 4 2.4 5 5.6.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.6-.8z", "تقييم التطبيقات")}${can("M6 21V4h11l-2 4 2 4H6", "الإبلاغ عن المخالفات")}</ul>`}
  <div class="acts out"><button class="btn" data-act="logout"><span>تسجيل الخروج</span></button>
  <button class="link" data-act="delacct-view">حذف حسابي نهائيًا</button></div></div>`);
}
function delAccountView() {
  page(`<div class="db"><h2>حذف الحساب</h2><p>سيُحذف حسابك نهائيًا مع تقييماتك وبلاغاتك، وكذلك كل تطبيقاتك وملفاتها وإصداراتها إن كنت ناشرًا. لا يمكن التراجع عن ذلك.</p>
  <div class="f"><label>اكتب كلمة «حذف» للتأكيد<input id="cf" type="text" autocomplete="off"></label><div class="err" id="er"></div>
  <button class="btn main" data-act="delacct" style="background:#b3261e"><span>حذف حسابي نهائيًا</span></button>
  <button class="btn" data-act="dash"><span>إلغاء</span></button></div></div>`);
}
/* ---------- الحذف ---------- */
async function removeFiles(bucket, paths) {
  paths = paths.filter(Boolean);
  if (!paths.length) return;
  const { error } = await sb.storage.from(bucket).remove(paths);
  if (error) throw error;
}
/* يقرأ مسارات الملفات قبل الحذف، ويتوقف إن فشلت أي قراءة */
async function filePaths(appCol, appVal, ownerCol) {
  const res = await Promise.all([
    sb.from("apps").select("icon_path").eq(appCol, appVal),
    sb.from("app_versions").select("apk_path").eq(ownerCol, appVal),
    sb.from("app_assets").select("path").eq(ownerCol, appVal),
  ]);
  const bad = res.find((r) => r.error);
  if (bad) throw bad.error;
  const [a, v, p] = res.map((r) => r.data || []);
  return [["icons", a.map((x) => x.icon_path)], ["apks", v.map((x) => x.apk_path)], ["screenshots", p.map((x) => x.path)]];
}
let deleting = false;
async function deleteAccount() {
  const er = $("#er");
  if (deleting) return;
  if (val("cf") !== "حذف") return (er.textContent = "اكتب كلمة «حذف» كما هي للتأكيد.");
  if (isStaff()) return (er.textContent = "حسابات المراجعين والمدير لا تُحذف من هنا. اطلب من المدير تحويل الحساب إلى مستخدم أولًا.");
  deleting = true;
  er.textContent = "جارٍ الحذف...";
  try {
    /* الملفات أولًا: قد يرفض Supabase حذف مستخدم ما زال يملك ملفات */
    for (const [b, p] of await filePaths("owner_id", st.user.id, "uploaded_by")) await removeFiles(b, p);
    const { error } = await sb.rpc("delete_my_account");
    if (error) throw error;
  } catch (e) {
    console.error(e);
    er.textContent = "تعذر حذف الحساب. تحقق من الاتصال وحاول مرة أخرى.";
    return;
  } finally {
    deleting = false;
  }
  await sb.auth.signOut();
  await refresh(); await loadApps(); setPage(false); toast("تم حذف حسابك");
}
function uploadView() {
  page(`<div class="db"><h2>رفع تطبيق</h2><div class="f">${field("an", "اسم التطبيق")}
  <div class="row2">${field("pk", "معرف الحزمة", "text", 'dir="ltr" placeholder="com.example.app"')}${field("av", "رقم الإصدار", "text", 'dir="ltr" value="1.0.0"')}</div>
  <div class="row2"><label>الفئة<select id="ac">${CATS.map((c) => `<option>${c}</option>`).join("")}</select></label><label>الأصل<select id="ao"><option value="dz">تطبيق جزائري</option><option value="works">يعمل في الجزائر</option></select></label></div>
  <label>وصف قصير (حتى 80 حرفًا)<input id="ad" maxlength="80"></label><label>الوصف الكامل<textarea id="af" rows="4" maxlength="1500"></textarea></label>
  ${field("gp", "رابط Google Play (اختياري)", "url", 'dir="ltr" placeholder="https://"')}${field("ap", "رابط App Store (اختياري)", "url", 'dir="ltr" placeholder="https://"')}${field("wb", "الموقع الرسمي (اختياري)", "url", 'dir="ltr" placeholder="https://"')}${field("pv", "رابط سياسة الخصوصية (مطلوب)", "url", 'dir="ltr" placeholder="https://"')}
  <label>أيقونة PNG أو JPG (حتى 2 م.ب)<input id="ai" type="file" accept="image/png,image/jpeg"></label>
  <label>لقطات شاشة (حتى 6، PNG أو JPG، كل واحدة حتى 2 م.ب)<input id="as" type="file" accept="image/png,image/jpeg" multiple></label>
  <label>ملف APK (اختياري، حتى 50 م.ب). يُفحص آليًا ثم يراجعه مراجع<input id="ak" type="file" accept=".apk"></label>
  <label>التصنيف العمري<select id="ag"><option value="all">للجميع</option><option value="12+">+12</option><option value="18+">+18</option></select></label>
  <label style="display:flex;gap:8px;align-items:center"><input id="tc" type="checkbox" style="width:auto">أقرّ بأنني مالك التطبيق وأنه خالٍ من البرمجيات الخبيثة</label>
  <div class="err" id="er"></div><button class="btn main" data-act="submit"><span>إرسال للمراجعة</span></button></div></div>`);
}
async function submitApp() {
  const er = $("#er"), ik = $("#ai").files[0], ak = $("#ak").files[0], shots = [...$("#as").files], pk = val("pk");
  if (val("an").length < 2 || !/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/i.test(pk) || val("ad").length < 10 || val("af").length < 30)
    return (er.textContent = "أكمل الاسم ومعرف الحزمة (com.name.app) والوصف القصير (10 أحرف) والكامل (30 حرفًا).");
  if (!https(val("pv"))) return (er.textContent = "رابط الخصوصية يجب أن يبدأ بـ https://");
  for (const k of ["gp", "ap", "wb"]) if (val(k) && !https(val(k))) return (er.textContent = "كل الروابط يجب أن تبدأ بـ https://");
  if (!val("gp") && !val("ap") && !val("wb") && !ak) return (er.textContent = "أضف رابط تنزيل أو ملف APK.");
  if (!$("#tc").checked) return (er.textContent = "يجب تأكيد الإقرار.");
  const okImg = (f) => f.size <= 2097152 && /^image\/(png|jpeg)$/.test(f.type);
  if (ik && !okImg(ik)) return (er.textContent = "الأيقونة PNG أو JPG بحد أقصى 2 م.ب.");
  if (shots.length > 6 || !shots.every(okImg)) return (er.textContent = "لقطات الشاشة: حتى 6 صور PNG أو JPG، كل واحدة حتى 2 م.ب.");
  if (ak) { const m = await checkApk(ak); if (m) return (er.textContent = m); }
  er.textContent = "جارٍ الرفع، لا تغلق الصفحة...";
  const uid = st.user.id, ts = Date.now(), done = [];
  let appId = null;
  try {
    let icon_path = null, apk_path = null, apk_size = null, apk_sha256 = null;
    if (ik) {
      icon_path = `${uid}/${ts}-icon.${ik.type === "image/png" ? "png" : "jpg"}`;
      const r = await sb.storage.from("icons").upload(icon_path, ik, { contentType: ik.type });
      if (r.error) throw r.error; done.push(["icons", icon_path]);
    }
    if (ak) {
      apk_sha256 = await sha256hex(await ak.arrayBuffer());
      apk_path = `${uid}/${ts}-${pk}.apk`; apk_size = ak.size;
      const r = await sb.storage.from("apks").upload(apk_path, ak, { contentType: "application/vnd.android.package-archive" });
      if (r.error) throw r.error; done.push(["apks", apk_path]);
    }
    const ins = await sb.from("apps").insert({
      package_name: pk, name: val("an"), category: val("ac"), origin: val("ao"), short_desc: val("ad"), full_desc: val("af"),
      version: val("av") || "1.0.0", age_rating: val("ag"), privacy_url: val("pv"),
      play_url: val("gp") || null, store_url: val("ap") || null, web_url: val("wb") || null, icon_path,
    }).select("id").single();
    if (ins.error) throw ins.error;
    appId = ins.data.id;
    const vr = await sb.from("app_versions").insert({ app_id: appId, version: val("av") || "1.0.0", apk_path, apk_size, apk_sha256, scan_status: apk_path ? "queued" : "none" });
    if (vr.error) throw vr.error;
    const rows = [];
    for (const [i, f] of shots.entries()) {
      const p = `${uid}/${ts}-s${i}.${f.type === "image/png" ? "png" : "jpg"}`;
      const r = await sb.storage.from("screenshots").upload(p, f, { contentType: f.type });
      if (r.error) throw r.error; done.push(["screenshots", p]); rows.push({ app_id: appId, path: p, position: i });
    }
    if (rows.length) { const r = await sb.from("app_assets").insert(rows); if (r.error) throw r.error; }
    toast("تم الإرسال. سيُفحص الملف آليًا ثم يراجعه مراجع"); dashboard();
  } catch (e) {
    for (const [b, p] of done) await sb.storage.from(b).remove([p]);
    if (appId) await sb.from("apps").delete().eq("id", appId);
    er.textContent = e.code === "23505" ? "معرف الحزمة مستخدم مسبقًا." : "تعذر الرفع: " + (e.message || "خطأ غير معروف");
  }
}
function newVersionView(id) {
  page(`<div class="db"><h2>رفع إصدار جديد</h2><p>يجب أن يحمل الملف معرف الحزمة نفسه وشهادة التوقيع نفسها ورقم versionCode أكبر من المنشور.</p><div class="f">
  ${field("nv", "رقم الإصدار", "text", 'dir="ltr" placeholder="1.1.0"')}<label>ملاحظات الإصدار<textarea id="nn" rows="3" maxlength="1000"></textarea></label>
  <label>ملف APK (حتى 50 م.ب)<input id="nk" type="file" accept=".apk"></label><div class="err" id="er"></div>
  <button class="btn main" data-act="submitver" data-app="${esc(id)}"><span>إرسال للفحص والمراجعة</span></button>
  <button class="btn" data-act="dash"><span>رجوع</span></button></div></div>`);
}
async function submitVersion(appId) {
  const er = $("#er"), f = $("#nk").files[0], version = val("nv");
  if (!version || !f) return (er.textContent = "أدخل رقم الإصدار واختر ملف APK.");
  const m = await checkApk(f); if (m) return (er.textContent = m);
  const { data: app } = await sb.from("apps").select("package_name").eq("id", appId).maybeSingle();
  if (!app) return (er.textContent = "التطبيق غير موجود.");
  er.textContent = "جارٍ الرفع، لا تغلق الصفحة...";
  const path = `${st.user.id}/${Date.now()}-${app.package_name}.apk`;
  const up = await sb.storage.from("apks").upload(path, f, { contentType: "application/vnd.android.package-archive" });
  if (up.error) return (er.textContent = "تعذر الرفع: " + up.error.message);
  const { error } = await sb.from("app_versions").insert({ app_id: appId, version, release_notes: val("nn"), apk_path: path, apk_size: f.size, apk_sha256: await sha256hex(await f.arrayBuffer()), scan_status: "queued" });
  if (error) { await sb.storage.from("apks").remove([path]); return (er.textContent = error.code === "23505" ? "لديك إصدار قيد المراجعة بالفعل." : "تعذر الحفظ: " + error.message); }
  toast("تم الإرسال. سيُفحص الملف آليًا ثم يراجعه مراجع"); dashboard();
}
async function removeApp(id) {
  if (deleting || !confirm("حذف التطبيق نهائيًا؟")) return;
  deleting = true;
  try {
    const files = await filePaths("id", id, "app_id");
    /* السجل أولًا: إن فشل حذفه تبقى الملفات سليمة */
    const { data, error } = await sb.from("apps").delete().eq("id", id).select("id");
    if (error || !data?.length) throw error || new Error("not deleted");
    for (const [b, p] of files) await removeFiles(b, p).catch(console.error);
    toast("تم الحذف");
    await loadApps(); dashboard();
  } catch (e) {
    console.error(e);
    toast("تعذر الحذف");
  } finally {
    deleting = false;
  }
}

/* ---------- الإبلاغ (للمستخدمين المسجلين) ---------- */
function reportView(id) {
  if (!st.user) return toast("سجّل الدخول للإبلاغ عن مشكلة");
  show(`<div class="db"><h2>الإبلاغ عن مشكلة</h2><div class="f"><label>نوع المشكلة<select id="rr">${Object.entries(REASONS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
  <label>تفاصيل (اختياري)<textarea id="rd" rows="3" maxlength="500"></textarea></label><div class="err" id="er"></div>
  <button class="btn main" data-act="sendreport" data-app="${esc(id)}"><span>إرسال البلاغ</span></button></div></div>`);
}
async function sendReport(id) {
  const { error } = await sb.from("reports").insert({ app_id: id, reason: val("rr"), details: val("rd") });
  if (error) return ($("#er").textContent = error.code === "23505" ? "لديك بلاغ مفتوح عن هذا التطبيق بالفعل." : "تعذر إرسال البلاغ.");
  dlg.close(); toast("وصلنا بلاغك وسيراجعه فريقنا");
}

/* ---------- المراجعة (للمراجعين والمدير، بمصادقة ثنائية) ---------- */
async function ensureMfa() {
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === "aal2") return true;
  const { data: f } = await sb.auth.mfa.listFactors();
  const factor = f?.totp?.[0];
  if (factor) {
    page(`<div class="db"><h2>المصادقة الثنائية</h2><p>أدخل الرمز الظاهر في تطبيق المصادقة.</p><div class="f">${field("mc", "الرمز", "text", 'inputmode="numeric" maxlength="6" dir="ltr" autocomplete="one-time-code"')}<div class="err" id="er"></div><button class="btn main" data-act="mfa" data-factor="${esc(factor.id)}"><span>تأكيد</span></button></div></div>`);
    return false;
  }
  const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "dz-" + Date.now() });
  if (error) { toast("تعذر تفعيل المصادقة الثنائية: " + error.message); return false; }
  page(`<div class="db"><h2>تفعيل المصادقة الثنائية</h2><p>مطلوبة لصلاحيات المراجعة. امسح الرمز بتطبيق مصادقة (Google Authenticator أو غيره)، ثم أدخل الرمز.</p>
  <img src="${esc(data.totp.qr_code)}" alt="QR" style="display:block;margin:12px auto;width:180px;height:180px;background:#fff;padding:6px;border-radius:8px"><p>أو أدخل المفتاح يدويًا: <code dir="ltr" style="display:block;overflow-wrap:anywhere;margin-top:6px">${esc(data.totp.secret)}</code></p>
  <button type="button" class="btn alt" style="display:flex;margin:0 auto 14px" data-act="copykey" data-key="${esc(data.totp.secret)}"><span>نسخ المفتاح</span></button>
  <div class="f">${field("mc", "الرمز", "text", 'inputmode="numeric" maxlength="6" dir="ltr"')}<div class="err" id="er"></div><button class="btn main" data-act="mfa" data-factor="${esc(data.id)}"><span>تفعيل</span></button></div></div>`);
  return false;
}
async function mfaVerify(factorId) {
  const ch = await sb.auth.mfa.challenge({ factorId });
  if (ch.error) return ($("#er").textContent = "تعذر بدء التحقق.");
  const { error } = await sb.auth.mfa.verify({ factorId, challengeId: ch.data.id, code: val("mc") });
  if (error) return ($("#er").textContent = "الرمز غير صحيح.");
  await refresh(); queue();
}
function qItem({ app: a, v }) {
  const chk = (v?.scan_report?.checks || []).filter((c) => c.level !== "ok").map((c) => `<li>${esc(c.detail)}</li>`).join("");
  const canOk = !v || !v.apk_path || ["clean", "warning"].includes(v.scan_status);
  const dp = (v?.dangerous_permissions || []).map(esc).join("، ");
  return `<div class="note"><b>${esc(a.name)}</b> · <code>${esc(a.package_name)}</code><br>${esc(a.developer_name)} · ${esc(a.category)} · ${v ? "إصدار " + esc(v.version) : "تعديل بيانات"}<br>${esc(a.short_desc)}<br><a href="${esc(a.privacy_url)}" target="_blank" rel="noopener noreferrer">سياسة الخصوصية</a>
  ${v?.release_notes ? `<br>ملاحظات الإصدار: ${esc(v.release_notes)}` : ""}
  ${v?.apk_path ? `<br>الفحص الآلي: <b>${SCAN[v.scan_status]}</b>${chk ? `<ul>${chk}</ul>` : ""}${dp ? `<br>أذونات حساسة: <code>${dp}</code>` : ""}<br>SHA-256: <code>${esc(v.apk_sha256 || "")}</code><br>الشهادة: <code>${esc(v.cert_sha256 || "لم تُستخرج بعد")}</code><br><button class="link" data-test="${esc(v.apk_path)}">تنزيل APK للفحص</button>${["failed", "blocked"].includes(v.scan_status) ? ` · <button class="link" data-requeue="${v.id}">إعادة الفحص</button>` : ""}` : ""}
  <div class="f" style="margin-top:8px"><input id="rs-${a.id}" placeholder="سبب الرفض (إن رفضت)"><div class="row2"><button class="btn main" data-ok="${a.id}" ${canOk ? "" : "disabled"}>قبول</button><button class="btn" data-no="${a.id}">رفض</button></div></div></div>`;
}
async function queue() {
  if (!isStaff()) return toast("للمراجعين فقط");
  if (!(await ensureMfa())) return;
  const [vers, apps, reps] = await Promise.all([
    sb.from("app_versions").select("*, apps(*)").eq("status", "pending").order("created_at"),
    sb.from("apps").select("*").eq("status", "pending").order("created_at"),
    sb.from("reports").select("*, apps(name,package_name)").eq("status", "open").order("created_at"),
  ]);
  const items = new Map();
  for (const v of vers.data || []) items.set(v.app_id, { app: v.apps, v });
  for (const a of apps.data || []) if (!items.has(a.id)) items.set(a.id, { app: a, v: null });
  const repHtml = (reps.data || []).map((r) => `<div class="note"><b>${esc(r.apps?.name)}</b> · ${esc(REASONS[r.reason])}<br>${esc(r.details)}
  <div class="f" style="margin-top:8px"><input id="rpn-${r.id}" placeholder="ملاحظة (اختياري)"><div class="row2"><button class="btn main" data-rpok="${r.id}">تأكيد وإيقاف التطبيق</button><button class="btn" data-rpno="${r.id}">تجاهل</button></div></div></div>`).join("");
  page(`<div class="db"><h2>طلبات المراجعة</h2>${[...items.values()].map(qItem).join("") || `<div class="note">لا توجد طلبات معلقة.</div>`}
  <h3>البلاغات المفتوحة</h3>${repHtml || `<div class="note">لا توجد بلاغات.</div>`}
  <button class="btn" data-act="dash" style="margin-top:10px"><span>رجوع</span></button></div>`);
}
const RPC_ERR = { "scan not passed": "لا يمكن القبول قبل نجاح الفحص الآلي", "reason required": "اكتب السبب", forbidden: "تحتاج مصادقة ثنائية صالحة" };
const rpcMsg = (e) => RPC_ERR[Object.keys(RPC_ERR).find((k) => e.message?.includes(k))] || "تعذر التنفيذ";
async function decide(id, approve) {
  const reason = approve ? null : val("rs-" + id);
  if (!approve && !reason) return toast("اكتب سبب الرفض");
  const { error } = await sb.rpc("review_app", { p_app: id, p_approve: approve, p_reason: reason });
  if (error) return toast(rpcMsg(error));
  toast(approve ? "تم النشر" : "تم الرفض"); await loadApps(); queue();
}
async function resolveReport(id, confirm_) {
  const { error } = await sb.rpc("resolve_report", { p_report: id, p_confirm: confirm_, p_note: val("rpn-" + id) || null });
  if (error) return toast(rpcMsg(error));
  toast(confirm_ ? "أُوقف التطبيق" : "تم تجاهل البلاغ"); await loadApps(); queue();
}
async function requeue(id) {
  const { error } = await sb.rpc("requeue_scan", { p_version: id });
  toast(error ? rpcMsg(error) : "أُعيد إلى طابور الفحص"); if (!error) queue();
}
async function testDownload(path) {
  const { data, error } = await sb.storage.from("apks").createSignedUrl(path, 120);
  if (error) return toast("تعذر إنشاء الرابط");
  location.href = data.signedUrl;
}
async function loadShots(id) {
  const { data } = await sb.from("app_assets").select("path").eq("app_id", id).order("position");
  const box = $("#shots");
  if (box && data?.length) box.innerHTML = data.map((s) => `<img src="${esc(sb.storage.from("screenshots").getPublicUrl(s.path).data.publicUrl)}" alt="لقطة شاشة" loading="lazy">`).join("");
}

/* ---------- الأحداث ---------- */
const markTab = (name) => document.querySelectorAll("nav.tabs button").forEach((b) => b.dataset.tab === name ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
/* عند إغلاق نافذة التطبيق يبقى التمييز على الصفحة الحالية (الحساب أو التبويب) */
dlg.addEventListener("close", () => markTab(onPage ? "acc" : st.tab));
/* الضغط على الخلفية المعتمة يغلق النافذة */
dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
document.addEventListener("click", (e) => {
  const t = e.target.closest("button,[data-id]"); if (!t) return;
  const d = t.dataset;
  if (d.id) detail(d.id);
  else if (d.cat) { st.cat = d.cat; $("#sug").hidden = true; render(); }
  else if (d.origin) { st.origin = d.origin; document.querySelectorAll(".seg button").forEach((b) => b.setAttribute("aria-pressed", b === t)); render(); }
  else if (d.tab) {
    if (d.tab === "acc") return st.user ? dashboard() : authView("signup");
    st.tab = d.tab; st.cat = "الكل";
    setPage(false); markTab(d.tab);
    render(); scrollTo(0, 0);
  }
  else if (d.dl) download(d.dl);
  else if (d.rate) rate(d.rate);
  else if (d.del) removeApp(d.del);
  else if (d.ok) decide(d.ok, true);
  else if (d.no) decide(d.no, false);
  else if (d.test) testDownload(d.test);
  else if (d.newver) newVersionView(d.newver);
  else if (d.report) reportView(d.report);
  else if (d.requeue) requeue(d.requeue);
  else if (d.rpok) resolveReport(d.rpok, true);
  else if (d.rpno) resolveReport(d.rpno, false);
  else if (d.x !== undefined) dlg.close();
  else if (d.back !== undefined) setPage(false);
  else if (d.eye) {
    const i = $("#" + d.eye), on = i.type === "password";
    i.type = on ? "text" : "password"; t.setAttribute("aria-pressed", on); t.setAttribute("aria-label", on ? "إخفاء كلمة السر" : "إظهار كلمة السر");
  }
  else if (d.act === "submitver") submitVersion(d.app);
  else if (d.act === "sendreport") sendReport(d.app);
  else if (d.act === "mfa") mfaVerify(d.factor);
  else if (d.act === "copykey") navigator.clipboard.writeText(d.key).then(() => toast("تم نسخ المفتاح"), () => toast("تعذر النسخ"));
  else if (d.act === "do-signup") doSignup();
  else if (d.act === "do-login") doLogin();
  else if (d.act === "do-forgot") doForgot();
  else if (d.act === "verify") verify(d.email, d.type);
  else if (d.act === "go-login") authView("login");
  else if (d.act === "go-signup") authView("signup");
  else if (d.act === "go-forgot") authView("forgot");
  else if (d.act === "upload") uploadView();
  else if (d.act === "publish-game") { uploadView(); $("#ac").value = "الألعاب"; }
  else if (d.act === "delacct-view") delAccountView();
  else if (d.act === "delacct") deleteAccount();
  else if (d.act === "submit") submitApp();
  else if (d.act === "queue") queue();
  else if (d.act === "dash") dashboard();
  else if (d.act === "logout") sb.auth.signOut().then(async () => { await refresh(); setPage(false); toast("تم تسجيل الخروج"); });
  else if (t.id === "acct") st.user ? dashboard() : authView("signup");
  else if (t.id === "login") authView("login");
  else if (t.id === "go") { st.q = $("#q").value; sug.hidden = true; render(); }
});
/* الفئات تظهر كاقتراحات عند الضغط على البحث، وتختفي عند الكتابة */
const sug = $("#sug");
const openSug = () => { sug.hidden = st.tab === "games" || !!$("#q").value.trim(); };
$("#q").addEventListener("focus", openSug);
$("#q").addEventListener("click", openSug);
$("#q").addEventListener("input", (e) => { st.q = e.target.value; sug.hidden = !!e.target.value.trim() || st.tab === "games"; render(); });
/* نوع الحساب: الفرد يُسأل عن اسمه الكامل، والشركة عن اسمها وسجلها التجاري */
document.addEventListener("change", (e) => {
  if (e.target.id !== "at") return;
  const dev = e.target.value !== "user";
  $("#fn").placeholder = dev ? "الاسم الكامل أو اسم الشركة" : "الاسم الكامل";
  $("#fnt").textContent = $("#fn").placeholder;
  $("#rcl").hidden = !dev;
  if (!dev) $("#rc").value = "";
});
$("#q").addEventListener("keydown", (e) => { if (e.key === "Escape") sug.hidden = true; });
document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".sbox")) sug.hidden = true; });
dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

sb.auth.onAuthStateChange(() => setTimeout(refresh, 0));
await refresh();
await loadApps();
