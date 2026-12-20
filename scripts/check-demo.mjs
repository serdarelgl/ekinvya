import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Script } from "node:vm";
import "../npk-input.js";

const [html, js, css] = await Promise.all(["deneme.html", "deneme.js", "deneme.css"].map(file =>
  readFile(new URL("../" + file, import.meta.url), "utf8")
));
new Script(js, { filename: "deneme.js" });
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
assert.equal(ids.length, new Set(ids).size, "Deneme sayfasında yinelenen kimlik");
for (const [, id] of js.matchAll(/byId\("([^"]+)"\)/g)) {
  assert.ok(ids.includes(id), "Eksik HTML alanı " + id);
}
for (const section of ["npk", "tarla", "rehber"]) {
  assert.ok(ids.includes(section) && html.includes('href="#' + section + '"'));
}
for (const path of ["/?giris=1", "/?uyelik=1"]) assert.ok(html.includes('href="' + path + '"'));
for (const id of [46, 49, 57]) {
  assert.ok(html.includes("https://arastirma.tarimorman.gov.tr/ttae/Sayfalar/Detay.aspx?SayfaId=" + id + '"'));
}

// Keep this page independent from the authenticated application.
assert.deepEqual([...html.matchAll(/<script\b[^>]*\bsrc="([^"?]+)/gi)].map(m => m[1]),
  ["./npk-input.js", "./deneme.js"]);
assert.match(html, /connect-src 'none'/);
assert.doesNotMatch(html + js + css, /\b(?:localStorage|sessionStorage|indexedDB|supabase|fetch|XMLHttpRequest|WebSocket|sendBeacon|serviceWorker)\b|document\.cookie|@import/i);
assert.ok(js.includes("globalThis.EkinvyaNpk"));
const { PRESETS, calculate } = globalThis.EkinvyaNpk;
const preset = name => PRESETS.find(item => item.name === name);
assert.equal(PRESETS[0].name, "Özel gübre");
const rows = [{ ...preset("15-15-15"), q: "200" }, { ...preset("Üre (46-0-0)"), q: "100" }];
const { data } = calculate("20", rows);
const decimal = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });
assert.deepEqual([data.total, data.N, data.P, data.K].map(decimal.format), ["300", "3,8", "1,5", "1,5"]);
assert.equal(calculate("0", rows).data, undefined);
assert.equal(calculate("20", [...rows, { ...rows[0], k: "101" }]).errors[0].index, 2);
console.log("Deneme sayfası bağlantı, yalıtım ve ortak NPK kontrolleri geçti.");
