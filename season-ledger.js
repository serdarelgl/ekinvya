(() => {
  const amount = value => {
    const parsed = Number(String(value ?? "").trim().replace(",", "."));
    return Number.isFinite(parsed) ? parsed : 0;
  };

  function normalizeSeasonId(value) {
    const text = String(value ?? "").trim().replace(/[–—-]/g, "/");
    const range = text.match(/^(\d{4})\s*\/\s*(\d{4})$/);
    if (range) return range[1] + "/" + range[2];
    const shortRange = text.match(/^(\d{4})\s*\/\s*(\d{2})$/);
    if (shortRange) {
      const nextYear = Number(shortRange[1]) + 1;
      return String(nextYear).slice(-2) === shortRange[2] ? shortRange[1] + "/" + nextYear : "";
    }
    const year = text.match(/^(\d{4})(?:\s+sezonu)?$/i);
    return year ? year[1] : "";
  }

  function defaultSeasonId(date = new Date()) {
    const year = date.getFullYear(), month = date.getMonth() + 1;
    return month >= 8 ? year + "/" + (year + 1) : (year - 1) + "/" + year;
  }

  function seasonLabel(seasonId) {
    return String(seasonId).includes("/") ? String(seasonId) : String(seasonId) + " sezonu";
  }

  function seasonSortValue(seasonId) {
    const range = String(seasonId).match(/^(\d{4})\/(\d{4})$/);
    return Number(range?.[2] || String(seasonId).match(/^\d{4}/)?.[0] || 0);
  }

  function seasonKey(fieldId, seasonId) {
    return String(fieldId) + "_" + String(seasonId);
  }

  function fieldSeasonId(field) {
    return normalizeSeasonId(field?.season);
  }

  function recordSeasonId(record, fields = [], date = new Date()) {
    const explicit = normalizeSeasonId(record?.seasonId ?? record?.season);
    if (explicit) return explicit;
    const fieldId = record?.fieldId ?? record?.parcelId ?? record?.parcel_id;
    const field = fields.find(row => String(row.id) === String(fieldId));
    const active = fieldSeasonId(field);
    const dateParts = String(record?.date || "").match(/^(\d{4})-(\d{2})/);
    const year = Number(dateParts?.[1]) || 0, month = Number(dateParts?.[2]) || 0;
    if (year && month >= 1 && month <= 12) {
      const startYear = month >= 8 ? year : year - 1;
      return startYear + "/" + (startYear + 1);
    }
    return active || defaultSeasonId(date);
  }

  function seasonDataFor(fieldId, seasonId, seasonData = {}) {
    const key = seasonKey(fieldId, seasonId);
    if (seasonData[key]) return seasonData[key];
    const range = String(seasonId).match(/^(\d{4})\/(\d{4})$/);
    return range ? (seasonData[seasonKey(fieldId, range[1])] || {}) : {};
  }

  function seasonOptions({ fieldId, fields = [], costs = [], operations = [], seasonData = {}, date = new Date() }) {
    const field = fields.find(row => String(row.id) === String(fieldId));
    const ids = new Set([defaultSeasonId(date)]);
    const active = fieldSeasonId(field);
    if (active) ids.add(active);
    const prefix = String(fieldId) + "_";
    Object.keys(seasonData).filter(key => key.startsWith(prefix)).forEach(key => {
      const value = normalizeSeasonId(key.slice(prefix.length));
      const range = active.match(/^(\d{4})\/(\d{4})$/);
      if (value) {
        const legacyRange = /^\d{4}$/.test(value) ? value + "/" + (Number(value) + 1) : value;
        ids.add(range && value === range[1] ? active : legacyRange);
      }
    });
    [...costs, ...operations]
      .filter(row => String(row.fieldId ?? row.parcelId ?? row.parcel_id) === String(fieldId))
      .forEach(row => {
        const value = recordSeasonId(row, fields, date);
        if (value) ids.add(value);
      });
    return [...ids].sort((a, b) => seasonSortValue(b) - seasonSortValue(a) || b.localeCompare(a));
  }

  function allocateCostCents(totalCents, fields = []) {
    const cents = Math.round(Number(totalCents));
    if (!Number.isFinite(cents) || cents < 0 || !fields.length) throw new RangeError("Gider tutarı ve parsel kapsamı geçerli olmalı.");
    const areas = fields.map(field => amount(field.area));
    if (fields.length === 1) {
      return [{ field: fields[0], cents, unitAmount: areas[0] > 0 ? Number((cents / 100 / areas[0]).toFixed(6)) : null }];
    }
    if (areas.some(area => !(area > 0))) throw new RangeError("Toplu dağıtım için tüm parsellerin alanı pozitif olmalı.");
    const totalArea = areas.reduce((sum, area) => sum + area, 0);
    const rows = fields.map((field, index) => {
      const exact = cents * areas[index] / totalArea, base = Math.floor(exact);
      return { field, cents: base, remainder: exact - base };
    });
    let remaining = cents - rows.reduce((sum, row) => sum + row.cents, 0);
    rows.slice().sort((a, b) => b.remainder - a.remainder).slice(0, remaining).forEach(row => { row.cents += 1; });
    return rows.map(row => ({
      field: row.field,
      cents: row.cents,
      unitAmount: Number((row.cents / 100 / amount(row.field.area)).toFixed(6))
    }));
  }

  const incomeTypes = { "Ürün satışı": "product", "Saman satışı": "straw", "Destek geliri": "support", "Diğer gelir": "other" };

  function summarize({ fieldId, seasonId, fields = [], costs = [], operations = [], seasonData = {} }) {
    const field = fields.find(row => String(row.id) === String(fieldId));
    const area = amount(field?.area);
    const data = seasonDataFor(fieldId, seasonId, seasonData);
    const costRows = costs.filter(row =>
      String(row.fieldId ?? row.parcelId ?? row.parcel_id) === String(fieldId)
      && recordSeasonId(row, fields) === String(seasonId)
    );
    const ops = operations.filter(row =>
      String(row.fieldId ?? row.parcelId ?? row.parcel_id) === String(fieldId)
      && recordSeasonId(row, fields) === String(seasonId)
    );
    const totalCost = costRows.reduce((sum, row) => sum + amount(row.amount), 0);
    const incomeFor = (type, legacy) => {
      const overrides = data.incomeOverrides || {};
      if (overrides[type]) return ops.filter(row => row.type === type).reduce((sum, row) => sum + amount(row.income ?? row.cost), 0);
      const explicit = ops.filter(row => row.type === type);
      return explicit.length ? explicit.reduce((sum, row) => sum + amount(row.income ?? row.cost), 0) : legacy;
    };
    const legacyProduct = data.productSales !== undefined
      ? amount(data.productSales)
      : amount(data.yieldKgDa) * area * amount(data.pricePerKg);
    const productIncome = incomeFor("Ürün satışı", legacyProduct);
    const strawIncome = incomeFor("Saman satışı", amount(data.strawSales));
    const supportIncome = incomeFor("Destek geliri", amount(data.supportIncome ?? data.support));
    const otherIncome = incomeFor("Diğer gelir", amount(data.otherIncome ?? data.otherRevenue));
    const harvestRows = ops.filter(row => /hasat/i.test(String(row.type || "")) && amount(row.qty) > 0);
    const operationHarvestKg = harvestRows.reduce((sum, row) => {
      if (row.unit === "kg/da") return sum + amount(row.qty) * area;
      return sum + (row.unit === "kg toplam" ? amount(row.qty) : 0);
    }, 0);
    const harvestKg = operationHarvestKg > 0
      ? operationHarvestKg
      : (data.harvestKg !== undefined ? amount(data.harvestKg) : amount(data.yieldKgDa) * area);
    const income = productIncome + strawIncome + supportIncome + otherIncome;
    return {
      field, area, totalCost, costCount: costRows.length,
      productIncome, strawIncome, supportIncome, otherIncome, income,
      net: income - totalCost, harvestKg,
      yieldKgDa: area > 0 ? harvestKg / area : null,
      costPerDa: area > 0 ? totalCost / area : null,
      breakEvenPrice: harvestKg > 0 ? Math.max(0, (totalCost - strawIncome - supportIncome - otherIncome) / harvestKg) : null,
      hasRecordedIncome: productIncome > 0 || strawIncome > 0 || supportIncome > 0 || otherIncome > 0
    };
  }

  globalThis.EkinvyaSeasonModel = {
    defaultSeasonId, fieldSeasonId, incomeTypes, normalizeSeasonId,
    recordSeasonId, seasonDataFor, seasonKey, seasonLabel,
    seasonOptions, seasonSortValue, summarize, allocateCostCents
  };
})();
