import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import "../assistant-expense.js";
import "../season-ledger.js";

const now = new Date(2026, 11, 20, 0, 15);
const fields = [
  { id: 41, name: "Bıçkı Arkası", crop: "Buğday", area: 50 },
  { id: "A02", name: "Yolboyu", crop: "Ayçiçeği", area: 25 }
];
const parse = (text, selected, rows = fields, day = now) => globalThis.EkinvyaExpenseDraft.parse(text, rows, selected, day);
const example = "Bugün buğday tarlama 3.000 liralık mazot harcadım.";
const draft = parse(example);
assert.equal(draft.amount, 3000);
assert.equal(draft.date, "2026-12-20");
assert.equal(draft.fieldId, "41");
assert.equal(draft.category, "Mazot / Yakıt");
assert.match(draft.description, /mazot/i);
assert.ok(draft.draftId);
assert.notEqual(parse(example).draftId, draft.draftId);
assert.equal(parse("Buğdaya 3.000 TL mazot yaz").fieldId, "41");
assert.equal(parse("BICKI ARKASINA 1.250,50 TL tohum ekle").fieldId, "41");
assert.equal(parse("Yolboyu’na 1.250,50 TL tohum ekle").fieldId, "A02");
assert.equal(parse("Dün aycicegine 1250,5 TL sulama gideri ekle").category, "Sulama");
assert.equal(parse("Dün mazot için ₺1.250,50 ödedim", 41).fieldId, "41");
assert.equal(parse("Bu tarlaya 3.000 TL mazot yaz", 41).fieldId, "41");
assert.equal(parse("Mazota 1.200 TL ödedim").fieldId, "");
assert.equal(parse("Mazota 1.200 TL ödedim", "SİLİNDİ").fieldId, "");
assert.equal(parse(example, "A02").fieldId, "");
assert.equal(parse(example, undefined, [...fields, {id: 88, name: "Tepe", crop: "Buğday"}]).fieldId, "");
assert.equal(parse("Bıçkı arkası ve Yolboyu için 2000 TL mazot ekle").fieldId, "");
assert.equal(parse("Yolboyu buğday tarlama 2000 TL mazot ekle").fieldId, "");
assert.equal(parse("Tanımsız tarlama 500 TL mazot yaz", "41").fieldId, "");
assert.equal(parse("Dün 2.500 TL nakliye ödedim").date, "2026-12-19");
assert.equal(parse("Dün 200 TL işçilik ödedim", 41, fields, new Date(2026, 0, 1, 0, 5)).date, "2025-12-31");
assert.equal(parse("29.02.2024 tarihinde 12,50 TL ilaç aldım").date, "2024-02-29");
assert.equal(parse("2026-12-01 için mazot gideri 100 TL").date, "2026-12-01");
assert.equal(parse("18 Aralık 2026 günü 20 TL nakliye ödedim").date, "2026-12-18");
assert.equal(parse("31.02.2026 tarihinde 12 TL ilaç aldım").date, "");
assert.equal(parse("Dün ve bugün 500 TL mazot harcadım").date, "");
assert.equal(parse("Geçen hafta 400 TL tohum aldım").date, "");
assert.equal(parse("Gider ekle 200 TL").category, "");
assert.equal(parse("Gübreye 200 TL ödedim").category, "");
assert.equal(parse("Taban gübresine 450 TL ödedim").category, "Taban gübresi");
assert.equal(parse("Ayçiçeğine 250 TL ot ilacı ekle").category, "Herbisit");
assert.equal(parse("Mazot ve tohum için 500 TL ödedim").category, "");
assert.equal(parse("25 litre mazot için 1.500,20 ₺ harcadım").amount, 1500.2);
assert.match(parse("25 litre mazot için 1.500,20 ₺ harcadım").description, /25 litre mazot/);
assert.equal(parse("Dün mazot için ₺1.250,50 ödedim").amount, 1250.5);
assert.equal(parse("Dün 1.250.000,50 TL kira ödedim").amount, 1250000.5);
assert.equal(parse("Dün 1250.50 TL kira ödedim").amount, 1250.5);
assert.equal(parse("Dün 1250,50TL kira ödedim").amount, 1250.5);
for (const value of ["0", "-100", "−100", "12.34,50", "3,000.50", "34,234", "1..234", "1e4", "1 2", "20,", "30.", "1.250x", "99999999999999999999"]) {
  assert.equal(parse("Buğdaya " + value + " TL mazot yaz").amount, null, value);
}
assert.equal(parse("Mazota 100 TL, tohuma 500 TL harcadım").amount, null);
assert.equal(parse("Dekara 300 TL mazot harcadım").amount, null);
assert.equal(parse("Mazot için 75 dolar ödedim").amount, null);
assert.equal(parse("Mazot gideri ekle").amount, null);
for (const question of ["", "Yarın yağmur var mı?", "Buğdaya 3000 TL mazot yeter mi", "Maliyet özeti", "Mazota ne kadar harcadım", "Mazota 300 TL harcamadım", "3000 TL mazot ekleme", "Bugün gübre aldım mı?"]) {
  assert.equal(parse(question), null, question);
}

// Aynı form dinleyicilerini bellekte çalıştır. Depolama ve ağ yalnızca taklittir.
const controls = new Map();
function field(id) {
  if (!controls.has(id)) controls.set(id, {
    value: "", hidden: id === "farmCostDialog", handlers: {},
    addEventListener(type, callback) { this.handlers[type] = callback; },
    querySelector() { return field("panel"); },
    focus() { document.activeElement = this; }, reset() {}
  });
  return controls.get(id);
}
const document = { getElementById: field, body: { classList: { add() {}, remove() {} } } };
let costs = [], writes = 0, failCloud = false;
const events = [];
const window = {
  EkinvyaSeasonModel: globalThis.EkinvyaSeasonModel,
  ekinvyaGetSeasonOptions: () => ["2026/2027", "2025/2026"],
  ekinvyaCloud: { isReadyFor: () => true, flush: async () => { if (failCloud) throw Error("test"); } },
  ekinvyaSupabaseClient: { auth: { getUser: async () => ({data: {user: {id: "test"}}}) } },
  dispatchEvent(event) { events.push(event); }
};
const code = await readFile(new URL("../farm-costs.js", import.meta.url), "utf8");
runInNewContext(code, {
  document, window, getFields: () => fields, getCosts: () => costs, toast() {},
  setCosts(next) { writes++; costs = next; return true; },
  fmt: String, todayStr: () => "2026-12-20",
  CustomEvent: class { constructor(type, {detail}) { this.type = type; this.detail = detail; } }
});
const submit = (submitter = field("saveFarmCostButton")) => field("farmCostForm").handlers.submit({preventDefault() {}, submitter});
const open = window.ekinvyaOpenExpenseDraft;
const cancel = () => field("cancelFarmCostForm").handlers.click();
const scope = field("farmCostFormField");
assert.equal(open(draft), true);
assert.equal(scope.value, "41");
assert.equal(field("farmCostFormCategory").value, "Mazot / Yakıt");
assert.equal(field("farmCostFormDescription").value, draft.description);
assert.equal(field("farmCostFormDate").value, "2026-12-20");
assert.equal(field("farmCostTotalInput").value, "3000");
assert.equal(field("farmCostUnitInput").value, "60.00");
await submit(null);
cancel();
assert.equal(writes, 0);
assert.equal(events.length, 0);

const unknown = parse("Dün mazota 1.250,50 TL harcadım");
field("farmCostFieldFilter").value = "41";
assert.equal(open(unknown), true);
assert.equal(scope.value, "");
assert.doesNotMatch(scope.innerHTML, /value="ALL"/);
await submit();
assert.equal(writes, 0);
scope.value = "A02";
scope.handlers.change();
assert.equal(field("farmCostUnitInput").value, "50.02");
field("farmCostFormDescription").value = "Mazot düzeltmesi";
failCloud = true;
await submit();
assert.equal(events.length, 0);
assert.equal(costs.length, 0);
assert.equal(field("farmCostDialog").hidden, false);
assert.equal(scope.value, "A02");
assert.equal(field("farmCostFormCategory").value, "Mazot / Yakıt");
failCloud = false;
await Promise.all([submit(), submit()]);
await submit();
assert.equal(costs.length, 1);
assert.equal(costs[0].fieldId, "A02");
assert.equal(costs[0].amount, 1250.5);
assert.equal(costs[0].date, "2026-12-19");
assert.equal(costs[0].desc, "Mazot düzeltmesi");
assert.equal(events.length, 1);
assert.equal(events[0].type, "ekinvya:expense-draft-saved");
assert.equal(events[0].detail.draftId, unknown.draftId);
assert.equal(events[0].detail.costId, costs[0].id);
assert.equal(events[0].detail.description, "Mazot düzeltmesi");
assert.equal(open({...unknown}), false);
assert.equal(open(parse("Buğday tarlama 01.01.2025 tarihinde tohum için 300 TL ödedim")), true);
assert.equal(field("farmCostFormSeason").value, "2024/2025");
cancel();
assert.equal(window.ekinvyaOpenFarmCostDialog(), true);
assert.match(scope.innerHTML, /value="ALL"/);
console.log("Gider taslağı kontrolleri geçti. Ayrıştırma, parsel seçimi, önizleme, iptal, hata sonrası tekrar ve çift kaydetme sınandı.");
