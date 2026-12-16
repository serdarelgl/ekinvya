import assert from "node:assert/strict";
import "../season-ledger.js";

const model = globalThis.EkinvyaSeasonModel;
assert.ok(model, "Sezon hesaplayıcısı yüklenmeli");

const fixedDate = new Date("2026-12-17T12:00:00+03:00");
assert.equal(model.normalizeSeasonId("2026-2027"), "2026/2027");
assert.equal(model.normalizeSeasonId("2026/27"), "2026/2027", "Eski kısa sezon etiketleri korunmalı");
assert.equal(model.defaultSeasonId(fixedDate), "2026/2027");

const fields = [{ id: 41, name: "Karaevli buğday", area: 56.3, season: "2026/2027", crop: "Buğday" }];
const oldCost = { id: 100, fieldId: 41, date: "2026-11-11", amount: 2000 };
const winterCost = { id: 102, fieldId: 41, date: "2026-05-11", amount: 1800 };
const olderCost = { id: 101, fieldId: 41, date: "2024-11-11", amount: 3000 };
assert.equal(model.recordSeasonId(oldCost, fields, fixedDate), "2026/2027");
assert.equal(model.recordSeasonId(winterCost, fields, fixedDate), "2025/2026", "Ocak–Temmuz kayıtları önceki üretim sezonuna bağlanmalı");
assert.equal(model.recordSeasonId(olderCost, fields, fixedDate), "2024/2025");

const legacySeasonData = {
  "41_2026": { crop: "Buğday", yieldKgDa: 500, pricePerKg: 12, support: 5000, otherRevenue: 1500 }
};
const legacyOptions = model.seasonOptions({
  fieldId: 41, fields, costs: [oldCost], operations: [], seasonData: legacySeasonData, date: fixedDate
});
assert.ok(legacyOptions.includes("2026/2027"), "Eski yıl anahtarı etkin üretim sezonuna bağlanmalı");
assert.ok(!legacyOptions.includes("2026"), "Aynı eski sezon ayrı bir yinelenen sezon olarak görünmemeli");
assert.equal(model.seasonDataFor(41, "2026/2027", legacySeasonData).yieldKgDa, 500);
const fieldWithoutSeason = [{ id: 41, area: 56.3 }];
assert.ok(model.seasonOptions({ fieldId: 41, fields: fieldWithoutSeason, seasonData: legacySeasonData, date: fixedDate }).includes("2026/2027"), "Eski sezon anahtarı sezon etiketiyle gösterilmeli");
const oldSeasonSummary = model.summarize({
  fieldId: 41, seasonId: "2026/2027", fields, costs: [], operations: [], seasonData: legacySeasonData
});
assert.equal(oldSeasonSummary.productIncome, 500 * 56.3 * 12, "Eski sezon verim/fiyat bilgisi eski gelir hesabıyla korunmalı");
assert.equal(oldSeasonSummary.strawIncome, 0);
assert.equal(oldSeasonSummary.supportIncome, 5000);
assert.equal(oldSeasonSummary.otherIncome, 1500, "Eski diğer gelir alanı saman satışı olarak sınıflanmamalı");

const seasonId = "2026/2027";
const seasonData = {
  "41_2026/2027": {
    crop: "Buğday",
    harvestKg: 50000,
    incomeOverrides: { "Ürün satışı": true, "Saman satışı": true, "Destek geliri": true }
  }
};
const costs = [
  { id: 1, fieldId: 41, seasonId, date: "2026-11-11", amount: 100000 },
  { id: 2, fieldId: 41, seasonId, date: "2027-05-10", amount: 85000 }
];
const operations = [
  { id: 10, fieldId: 41, seasonId, type: "Biçerdöver / Hasat", qty: 50000, unit: "kg toplam" },
  { id: 11, fieldId: 41, seasonId, type: "Ürün satışı", income: 600000 },
  { id: 12, fieldId: 41, seasonId, type: "Saman satışı", income: 25000 },
  { id: 13, fieldId: 41, seasonId, type: "Destek geliri", income: 10000 },
  { id: 14, fieldId: 41, seasonId, type: "Diğer gelir", income: 4000 }
];

const summary = model.summarize({ fieldId: 41, seasonId, fields, costs, operations, seasonData });
assert.equal(summary.totalCost, 185000);
assert.equal(summary.productIncome, 600000);
assert.equal(summary.strawIncome, 25000);
assert.equal(summary.supportIncome, 10000);
assert.equal(summary.otherIncome, 4000);
assert.equal(summary.income, 639000);
assert.equal(summary.net, 454000);
assert.equal(summary.harvestKg, 50000);
assert.ok(Math.abs(summary.yieldKgDa - (50000 / 56.3)) < 1e-10);
assert.ok(Math.abs(summary.costPerDa - (185000 / 56.3)) < 1e-10);
assert.equal(summary.breakEvenPrice, 2.92);

const edited = model.summarize({
  fieldId: 41, seasonId, fields, costs: [{ ...costs[0], amount: 200000 }], operations, seasonData
});
assert.equal(edited.totalCost, 200000, "Düzenlenen gider özeti değiştirmeli");
assert.equal(edited.net, 439000);

const withoutProductSale = model.summarize({
  fieldId: 41, seasonId, fields, costs, operations: operations.filter(row => row.id !== 11), seasonData
});
assert.equal(withoutProductSale.productIncome, 0, "Silinen ürün satışı özete yansımamalı");
assert.equal(withoutProductSale.net, -146000);

const noArea = model.summarize({
  fieldId: 42, seasonId, fields: [{ id: 42, area: 0 }], costs: [{ fieldId: 42, seasonId, amount: 900 }],
  operations: [{ fieldId: 42, seasonId, type: "Biçerdöver / Hasat", qty: 10, unit: "kg toplam" }], seasonData: {}
});
assert.equal(noArea.costPerDa, null, "Alan sıfırsa dekara maliyet hesaplanmamalı");
assert.equal(noArea.yieldKgDa, null, "Alan sıfırsa dekara verim hesaplanmamalı");
const areaMissingCost = model.allocateCostCents(123456, [{ id: 42, area: 0 }]);
assert.equal(areaMissingCost[0].cents, 123456, "Alanı olmayan tarlada toplam gider saklanmalı");
assert.equal(areaMissingCost[0].unitAmount, null, "Alanı olmayan tarlada dekara tutar türetilmemeli");
const splitCosts = model.allocateCostCents(10001, [{ id: 1, area: 1 }, { id: 2, area: 2 }]);
assert.equal(splitCosts.reduce((sum, row) => sum + row.cents, 0), 10001, "Toplu dağıtım toplam kuruşu korumalı");
assert.deepEqual(splitCosts.map(row => row.cents), [3334, 6667], "Kuruş yuvarlama alan payına göre dengelenmeli");
assert.throws(() => model.allocateCostCents(100, [{ id: 1, area: 0 }, { id: 2, area: 2 }]), /alanı pozitif/, "Alanı eksik parsel toplu dağıtıma katılmamalı");

const serialized = JSON.parse(JSON.stringify({ fields, costs, operations, seasonData }));
assert.equal(model.summarize({
  fieldId: 41, seasonId, fields: serialized.fields, costs: serialized.costs,
  operations: serialized.operations, seasonData: serialized.seasonData
}).net, 454000, "JSON yerel kayıt biçimi yeniden yüklendiğinde hesap korunmalı");

console.log("Sezon defteri örnek kontrolleri başarılı (eski kayıtlar, çoklu sezon, gelir, hasat, alan=0, düzenleme/silme, JSON tekrar yükleme).");
