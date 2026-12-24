// يُشغَّل وقت البناء على Vercel: يكتب config.js من متغيرات البيئة.
// المتغيرات: SUPABASE_URL و SUPABASE_ANON_KEY (anon public فقط، لا service_role أبدًا)
import { writeFileSync } from "node:fs";

const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error("ناقص: SUPABASE_URL أو SUPABASE_ANON_KEY في Environment Variables");
  process.exit(1);
}
if (!/^https:\/\/.+\.supabase\.co\/?$/.test(SUPABASE_URL)) {
  console.error("SUPABASE_URL غير صحيح، المتوقع: https://xxxx.supabase.co");
  process.exit(1);
}
writeFileSync(
  "config.js",
  `export const SUPABASE_URL = ${JSON.stringify(SUPABASE_URL.replace(/\/$/, ""))};\nexport const SUPABASE_ANON_KEY = ${JSON.stringify(SUPABASE_ANON_KEY)};\n`
);
console.log("config.js written");
