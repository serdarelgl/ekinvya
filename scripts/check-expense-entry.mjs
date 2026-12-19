import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import "../season-ledger.js";

// Gerçek form dinleyicilerini çalıştır. Kayıtlar ve bulut bağlantısı bellekte kalır.
const controls = new Map();
function byId(id) {
  if (!controls.has(id)) controls.set(id, {
    value: "",
    handlers: {},
    addEventListener(type, callback) { this.handlers[type] = callback; },
    querySelector() { return byId("dialogPanel"); },
    focus() { document.activeElement = this; },
    reset() {}
  });
  return controls.get(id);
}
const document = {
  getElementById: byId,
  body: { classList: { add() {}, remove() {} } }
};
const fields = [{ id: 1, area: 12.5 }, { id: 2, area: 7.5 }];
let costs = [];
const window = {
  EkinvyaSeasonModel: globalThis.EkinvyaSeasonModel,
  ekinvyaGetSeasonOptions: () => ["2026/2027", "2025/2026"],
  ekinvyaCloud: { isReadyFor: () => true, flush: async () => {} },
  ekinvyaSupabaseClient: { auth: { getUser: async () => ({ data: { user: { id: "test" } } }) } }
};
const source = await readFile(new URL("../farm-costs.js", import.meta.url), "utf8");
runInNewContext(source, {
  document, window, getFields: () => fields, getCosts: () => costs,
  setCosts(rows) { costs = rows; return true; },
  fmt: String, todayStr: () => "2026-12-20", toast() {}
});

const total = byId("farmCostTotalInput");
const unit = byId("farmCostUnitInput");
const submit = () => byId("farmCostForm").handlers.submit({ preventDefault() {} });
function typeAmount(input, text) {
  input.focus();
  input.value = "";
  input.handlers.input();
  assert.equal(total.value, "");
  assert.equal(unit.value, "");
  for (const char of text) {
    const expected = input.value + char;
    input.value = expected;
    input.handlers.input();
    assert.equal(input.value, expected, "Yazılan değer biçimlendirilmeden korunmalı");
    assert.equal(document.activeElement, input);
    assert.equal(byId("farmCostFormAmount").value, expected);
  }
}

window.ekinvyaOpenFarmCostDialog(1);
byId("farmCostFormSeason").value = "2025/2026";
typeAmount(total, "12500.75");
assert.equal(unit.value, "1000.06");
await submit();
assert.equal(costs[0].amount, 12500.75);
assert.equal(costs[0].seasonId, "2025/2026");

window.ekinvyaOpenFarmCostDialog(null, costs[0].id);
assert.equal(total.value, "12500.75");
typeAmount(unit, "850.42");
assert.equal(total.value, "10630.25");
await submit();
assert.equal(costs.length, 1);
assert.equal(costs[0].unitAmount, 850.42);
assert.equal(costs[0].amount, 10630.25);

window.ekinvyaOpenFarmCostDialog(1);
typeAmount(total, "0.05");
typeAmount(unit, "850");
byId("farmCostFormField").value = "ALL";
byId("farmCostFormField").handlers.change();
assert.equal(unit.value, "850");
assert.equal(total.value, "17000.00");
await submit();
assert.equal(costs[1].amount + costs[2].amount, 17000);
console.log("Gider girişi kontrolleri başarılı (toplam, ₺/da, kuruş, düzenleme ve alan dağıtımı).");
