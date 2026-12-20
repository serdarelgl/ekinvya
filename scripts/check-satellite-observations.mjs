import assert from "node:assert/strict";
import { makeSeries, previousUsable } from "../src/satellite-observations.js";

const record = {
  from: "2026-12-05T00:00:00.000Z", to: "2026-12-15T00:00:00.000Z",
  indices: {
    NDVI: { mean: 0.51, sampleCount: 125, noDataCount: 45 },
    NDWI: { mean: -0.38, sampleCount: 100, noDataCount: 40 },
    SAVI: { mean: 1.1, sampleCount: 70 }
  },
  distribution: { dense: 48, developing: 24, low: 8, sampleCount: 125 }
};
const before = JSON.stringify(record);
const row = (r, area = 10, index = "NDVI") => makeSeries([r], index, area)[0];
assert.deepEqual(row(record), {
  key: "2026-12-05|2026-12-15", from: "2026-12-05", to: "2026-12-15",
  label: "5–15 Ara 2026", tick: "5 Ara", avg: 0.51, n: 80, coverage: 0.8,
  ok: true, parts: [0.6, 0.3, 0.1], measured: 8
});
assert.equal(row(record, "5,25").measured, 5.25);
assert.equal(row(record, 5).coverage, 1);
assert.equal(row(record, 0).ok, false);
assert.equal(row(record, 0).coverage, null);
assert.equal(row(record, 0).measured, null);
assert.equal(row(record, 17).parts, null);
assert.equal(row(record, 17).ok, false);
assert.equal(row(record, 16).ok, true);
assert.equal(row({ ...record, distribution: null }).parts, null);
assert.equal(row({ ...record, distribution: { dense: 45, developing: 20, low: 10 } }).parts, null);
assert.equal(row({ ...record, distribution: { dense: 60, developing: 25, low: -5 } }).parts, null);
assert.equal(row(record, 10, "NDWI").n, 60);
assert.equal(row(record, 10, "NDWI").avg, -0.38);
assert.equal(row(record, 10, "NDWI").parts, null);
assert.equal(row(record, 10, "SAVI").avg, 1.1);
assert.equal(row(record, 10, "BSI").avg, null);
assert.equal(JSON.stringify(record), before);

const legacy = { from: "2026-12-05", mean: 0, sampleCount: 20 };
assert.equal(row(legacy, 4).ok, true);
assert.equal(row(legacy).label, "5 Ara 2026");
assert.equal(row(legacy).key, "2026-12-05|2026-12-05");
assert.equal(row({ ...legacy, to: "2027-01-02" }).label, "5 Ara 2026 – 2 Oca 2027");
assert.equal(row({ ...legacy, from: "2026-11-28", to: "2026-12-05" }).label, "28 Kas – 5 Ara 2026");
assert.equal(row({ ...legacy, noDataCount: 1 }, 2).ok, false);
assert.equal(row({ ...legacy, noDataCount: 30 }, 2).n, 0);
assert.equal(row({ ...legacy, from: "2026-02-31" }, 2).ok, false);
for (const mean of [null, undefined, "", NaN, Infinity, 1.1, -1.01]) {
  assert.equal(row({ ...legacy, mean }, 2).avg, null);
}
const periods = makeSeries([
  record, record,
  { ...record, from: "2026-12-02", to: "2026-12-12" },
  { ...legacy, from: "2026-11-25" },
  { ...record, from: "2026-11-25", to: "2026-12-05" },
  { ...record, from: "2026-11-15", to: "2026-11-25" }
], "NDVI", 10);
assert.equal(periods.length, 6);
assert.equal(previousUsable(periods, 0), 4);
assert.equal(previousUsable(periods, 2), 5);
assert.equal(previousUsable(periods, 3), 5);
assert.equal(previousUsable(periods, 5), -1);
assert.equal(previousUsable([], 0), -1);
console.log("Uydu dönemleri, geçerli piksel kapsamı, alan dağılımı ve dönem karşılaştırmaları doğrulandı.");
