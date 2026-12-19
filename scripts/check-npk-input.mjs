import assert from "node:assert/strict";
import "../npk-input.js";

const { calculate, parseNumber } = globalThis.EkinvyaNpk;
const fertilizer = { name: "15-15-15", n: "15", p: "15", k: "15", q: "50" };
const run = (patch = {}, area = "10") => calculate(area, [{ ...fertilizer, ...patch }]);
for (const input of ["1.250,50", "1250,50", "1250.50", " 1250,5 "]) {
  assert.equal(parseNumber(input), 1250.5);
  const { data } = run({ q: input });
  assert.equal(data.total, 1250.5);
  assert.equal(data.N.toFixed(2), "18.76");
}
assert.equal(parseNumber("1.250"), 1250);
assert.equal(parseNumber("0.125"), 0.125);
assert.equal(parseNumber("1.234.567,89"), 1234567.89);
assert.equal(parseNumber("10,5"), 10.5);
assert.equal(parseNumber("10.5"), 10.5);
for (const invalid of ["", " ", "1.25,50", "1,2,3", "1..2", "20kg", "1e3", "NaN", "Infinity"]) {
  assert.ok(Number.isNaN(parseNumber(invalid)), invalid);
  assert.equal(run({ q: invalid }).data, undefined);
}
for (const key of ["n", "p", "k"]) {
  for (const value of ["150", "100,01", "-1", "abc", ""]) {
    const invalid = run({ [key]: value });
    assert.equal(invalid.data, undefined);
    assert.equal(invalid.errors[0].key, key);
  }
  assert.deepEqual(run({ [key]: "100" }).errors, []);
}
for (const area of ["0", "-10", "", "0,001"]) assert.equal(run({}, area).errors[0].key, "area");
assert.equal(run({ q: "-50" }).errors[0].key, "q");
assert.equal(calculate(5, []).data, undefined);
const { data } = run();
assert.deepEqual([data.N, data.P, data.K], [0.75, 0.75, 0.75]);
const both = calculate("10", [fertilizer, fertilizer]).data;
assert.equal(both.N, 1.5);
assert.equal(both.total, 100);
assert.equal(calculate(10, [fertilizer, { ...fertilizer, n: "150" }]).errors[0].index, 1);
console.log("NPK biçim, oran, alan ve çoklu gübre testleri geçti.");
