import assert from "node:assert/strict";
import "../season-ledger.js";
import "../farm-insights.js";

const { build, answer } = globalThis.EkinvyaInsights;
const now = "2026-12-29";
const observation = (from, mean, sampleCount = 100, noDataCount = 0) => ({
  from, indices: { NDVI: { mean, sampleCount, noDataCount } }
});
const recent = observation("2026-12-20", 0.51);
const snapshot = {
  now,
  fields: [
    { id: 1, name: "Kuzey", area: "10,0", crop: "Buğday", ndviHistory: [
      { observations: [recent, observation("2026-12-10", 0.39)] },
      { observations: [recent] }
    ] },
    { id: 2, name: "Güney", area: 20, crop: "Ayçiçeği", plantingDate: "2027-01-03",
      ndviHistory: [{ observations: [observation("2026-12-21", 0.61, 200, 160), recent] }] }
  ],
  costs: [
    { fieldId: 1, date: "2026-10-01", amount: 14500 },
    { fieldId: 2, date: "2026-09-01", amount: "3500,00" },
    { parcel_id: "2", date: "2026-07-31", amount: 12000 }
  ],
  operations: [
    { id: 101, fieldId: 1, date: "2026-10-01", type: "Gübreleme", cost: 14500 },
    { id: 102, fieldId: 1, date: "2027-04-01", type: "Biçerdöver / Hasat", qty: 5000, unit: "kg toplam" },
    { id: 103, fieldId: 2, date: "2027-01-03", type: "Ekim", desc: "Ayçiçeği" }
  ],
  seasons: { "1_2026/2027": { yieldKgDa: 400 } },
  tasks: [
    { id: "a", fieldId: "1", date: now, title: "Sulama", done: false },
    { id: "b", fieldId: 2, date: "2026-12-30", title: "Tamamlanan", done: true },
    { id: "c", fieldId: 1, date: "2027-01-04", title: "Kontrol" },
    { id: "d", fieldId: 1, date: "2027-01-05", title: "Daha sonra" }
  ]
};
const before = JSON.stringify(snapshot);
const model = build(snapshot);
assert.equal(JSON.stringify(snapshot), before);
assert.equal(model.seasonId, "2026/2027");
assert.equal(model.previousSeasonId, "2025/2026");
assert.equal(model.total, 18000);
assert.equal(model.previousTotal, 12000);
assert.equal(model.fields[0].perDa, 1450);
assert.equal(model.fields[0].harvestKg, 0);
assert.equal(model.fields[1].planned, true);
assert.deepEqual(model.weekTasks.map(t => t.id), ["a", 103, "c"]);
assert.equal(model.weekEnd, "2027-01-04");
assert.equal(model.fields[0].satellite.delta, 0.12);
assert.equal(model.fields[1].satellite.status, "low");
assert.equal(model.fields[1].satellite.delta, null);

const top = "Bu yıl en çok hangi tarlaya para harcadım?";
const comparison = "Geçen sezona göre maliyetim ne kadar arttı?";
const price = "Buğdayı kaç liradan satarsam masrafımı çıkarırım?";
const satellite = "Hangi tarlamda uydu görüntüsü değişti?";
const tasks = "Bu hafta hangi işlerim var?";
assert.match(answer(top, model), /2026 takvim yılında.*Güney.*15\.500.*2026\/2027.*Kuzey.*14\.500/);
assert.match(answer(comparison, model), /6\.000 ₺ .*%50.*arttı/);
assert.match(answer(price, model), /gerçekleşen toplam hasat kaç kg/);
assert.match(answer(satellite, model), /Kuzey · NDVI \+0,12/);
assert.match(answer(satellite, model), /Güney · Ölçüm kalitesi düşük/);
assert.match(answer(tasks, model), /Sulama.*\n.*Ayçiçeği.*\n.*Kontrol/);
assert.doesNotMatch(answer(tasks, model), /Daha sonra|Tamamlanan/);
assert.match(answer("BU SEZON EN FAZLA MASRAF HANGI PARSELDE", model), /Kuzey/);
assert.match(answer("gecen yila gore giderlerim", model, 2), /azaldı/);
assert.match(answer(comparison, model, 1), /gider kaydı yok/);
assert.match(answer("bugdayi kaca satsam kurtarir", model), /hasat/);
assert.match(answer("Arpa için başa baş fiyatı nedir?", model), /Arpa parseli bulunamadı/);
assert.match(answer("NDVI farki nedir?", model, 1), /Kuzey/);
assert.doesNotMatch(answer("bu hafta neler yapacagim", model, 1), /Güney/);
assert.equal(answer("Nasıl gübre atılır?", model), null);
assert.equal(answer("Bu hafta hava nasıl?", model), null);
assert.equal(answer("Buğday satış fiyatı piyasada kaç lira?", model), null);
assert.match(answer(tasks, build({ now })), /kayıtlı iş yok/);

const harvested = build({ ...snapshot, operations: [
  { fieldId: 1, date: now, type: "Biçerdöver / Hasat", qty: 500, unit: "kg/da" },
  { fieldId: 1, date: now, type: "Destek geliri", income: 500 }
] });
assert.equal(harvested.fields[0].harvestKg, 5000);
assert.match(answer(price, harvested), /2,8 ₺\/kg/);
const saved = build({ ...snapshot, seasons: { "1_2026": { harvestKg: 3000 } } });
assert.match(answer(price, saved), /4,84 ₺\/kg/);
assert.match(answer(price, saved, 2), /Buğday parseli bulunamadı/);
const partial = build({ ...snapshot, seasons: { "1_2026": { harvestKg: 3000 }, "2_2026": { crop: "Buğday" } } });
assert.match(answer(price, partial), /Güney için gerçekleşen toplam hasat/);
const zero = build({ ...snapshot, costs: [
  { fieldId: 1, seasonId: "2025/2026", amount: 0 }, { fieldId: 1, seasonId: "2026/2027", amount: 10 }
] });
assert.doesNotMatch(answer(comparison, zero), /Infinity|NaN|%/);

function satelliteStatus(observations) {
  return build({ now, fields: [{ id: 1, area: 10, ndviHistory: [{ observations }] }] }).fields[0].satellite;
}
assert.equal(satelliteStatus([]).status, "none");
assert.equal(satelliteStatus([recent, recent]).status, "single");
assert.equal(satelliteStatus([recent, observation("2026-12-01", 0.2, 4)]).delta, null);
assert.equal(satelliteStatus([recent, { ...observation("2026-12-15", 0.2), to: "2026-12-25" }]).delta, null);
assert.equal(satelliteStatus([{ from: now, mean: 0.4, sampleCount: 40 }]).status, "low");
assert.equal(satelliteStatus([recent, observation(now, null)]).delta, null);
assert.equal(satelliteStatus([recent, observation(now, 0.51)]).delta, 0);
assert.equal(build({ now: "2026-07-31" }).seasonId, "2025/2026");
assert.equal(build({ now: "2026-08-01" }).seasonId, "2026/2027");
console.log("Bugün ve asistan kontrolleri başarılı (sezon, gider, hasat, NDVI, işler ve beş soru).");
