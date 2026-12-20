import { readFile, access } from "node:fs/promises";
import { constants } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const requiredFiles = [
  "index.html",
  "aydinlatma.html",
  "styles.css",
  "app.js",
  "npk-input.js", "deneme.html", "deneme.css", "deneme.js", "farm-insights.js", "assistant-expense.js", "today.js", "today.css",
  "season-ledger.js",
  "farm-costs.js",
  "field-map.js",
  "parcel-detail.js",
  "api/ndvi.js",
  "api/ai-assistant.js",
  "api/satellite-map.js",
  "auth.js",
  "supabase-config.js",
  "cloud-storage.js",
  "vendor/supabase.min.js",
  "supabase/migrations/202611200001_ekinvya_user_data.sql",
  "manifest.webmanifest",
  "service-worker.js",
  "vercel.json",
  "favicon.svg"
];

for (const file of requiredFiles) {
  await access(resolve(root, file), constants.R_OK);
}

const html = await readFile(resolve(root, "index.html"), "utf8");
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
if (duplicates.length) throw new Error(`Yinelenen HTML kimlikleri: ${[...new Set(duplicates)].join(", ")}`);

for (const reference of ["./styles.css", "./season-ledger.js", "./npk-input.js", "./app.js", "./farm-costs.js", "./field-map.js", "./parcel-detail.js", "./auth.js", "./supabase-config.js", "./cloud-storage.js", "./vendor/supabase.min.js", "./manifest.webmanifest", "./favicon.svg"]) {
  if (!html.includes(reference)) throw new Error(`index.html içinde dosya bağlantısı eksik: ${reference}`);
}
if (/<style(?:\s|>)/i.test(html) || /<script>([\s\S]*?)<\/script>/i.test(html)) {
  throw new Error("CSS ve uygulama JavaScript'i ayrı dosyalara çıkarılmalı.");
}

const syntax = spawnSync(process.execPath, ["--check", resolve(root, "app.js")], { encoding: "utf8" });
if (syntax.status !== 0) throw new Error(syntax.stderr || "app.js sözdizimi kontrolü başarısız.");
for (const file of ["today.js", "assistant-expense.js", "farm-insights.js", "deneme.js", "npk-input.js", "auth.js", "supabase-config.js", "cloud-storage.js", "field-map.js", "parcel-detail.js", "season-ledger.js", "farm-costs.js", "api/ndvi.js", "api/ai-assistant.js", "api/satellite-map.js", "service-worker.js", "scripts/serve.mjs", "scripts/check-season-ledger.mjs", "scripts/check-project.mjs"]) {
  const result = spawnSync(process.execPath, ["--check", resolve(root, file)], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || `${file} sözdizimi kontrolü başarısız.`);
}

JSON.parse(await readFile(resolve(root, "vercel.json"), "utf8"));
JSON.parse(await readFile(resolve(root, "manifest.webmanifest"), "utf8"));
JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
for (const id of ["authConfigNotice", "authForm", "authRecoveryForm", "authAccountPanel"]) {
  if (!ids.includes(id)) throw new Error(`Üyelik arayüzü eksik: ${id}`);
}
if (!html.includes('id="authNoticeAck"') || !html.includes('href="./aydinlatma.html"')) {
  throw new Error("Üyelikte aydınlatma metni bağlantısı veya bilgilendirme alanı eksik.");
}
for (const id of ["fieldBoundaryMap", "boundaryFieldSelect", "fieldSoilType", "fieldFarmingType", "fieldPlantingDate", "view-parcelDetail", "parcelDetailMap", "parcelRunNdviButton", "parcelAiForm", "parcelIndexMap", "ndviForm", "ndviResults", "seasonRecordScope", "createNextSeason", "siHarvest", "farmCostFormSeason", "profitProductIncome", "profitStrawIncome", "profitSupportIncome", "profitOtherIncome"]) {
  if (!ids.includes(id)) throw new Error(`Sentinel‑2 parsel arayüzü eksik: ${id}`);
}
if (!html.includes('src="./field-map.js"') || !/src="\.\/parcel-detail\.js(?:\?[^\"]*)?"/.test(html) || !html.includes('id="view-ndvi"')) {
  throw new Error("Harita çizimi veya Sentinel‑2 NDVI ekranı uygulamaya bağlanmamış.");
}
console.log(`Ekinvya proje kontrolü başarılı (${requiredFiles.length} ana dosya, ${ids.length} HTML kimliği).`);
