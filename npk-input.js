(() => {
  // Accept the whole input. A Turkish thousands group has exactly three digits.
  function parseNumber(input) {
    if (typeof input === "number") return Number.isFinite(input) ? input : NaN;
    const raw = String(input ?? "").trim();
    let normalized;
    if (/^[+-]?[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/.test(raw)) {
      normalized = raw.replaceAll(".", "").replace(",", ".");
    } else if (/^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(raw)) {
      normalized = raw.replace(",", ".");
    } else {
      return NaN;
    }
    const value = Number(normalized);
    return Number.isFinite(value) ? value : NaN;
  }

  function calculate(areaText, inputs) {
    const area = parseNumber(areaText);
    const errors = [];
    const rows = [];
    if (!(area >= 0.01)) errors.push({ key: "area", message: "Arazi alanını en az 0,01 da olarak girin." });
    if (!inputs.length) errors.push({ message: "Hesaplama için bir gübre satırı ekleyin." });
    const nutrients = { n: "N", p: "P₂O₅", k: "K₂O" };
    let total = 0, N = 0, P = 0, K = 0;
    inputs.forEach((input, index) => {
      const q = parseNumber(input.q);
      const rates = {};
      if (!(q >= 0)) errors.push({ index, key: "q", message: "Toplam kg için sıfır veya pozitif bir sayı girin. Örnek 1.250,50" });
      for (const [key, label] of Object.entries(nutrients)) {
        const value = parseNumber(input[key]);
        if (!(value >= 0 && value <= 100)) {
          errors.push({ index, key, message: label + " oranını %0 ile %100 arasında girin." });
        }
        rates[key] = value;
      }
      if (errors.length) return;
      const per = q / area;
      const n = per * (rates.n / 100), p = per * (rates.p / 100), k = per * (rates.k / 100);
      total += q;
      N += n;
      P += p;
      K += k;
      rows.push({ name: input.name, q, per, n, p, k });
    });
    if (!errors.length && ![total, total / area, N, P, K].every(Number.isFinite)) {
      errors.push({ message: "Girilen miktar hesaplama için çok büyük." });
    }
    return errors.length ? { errors } : { errors, data: { area, rows, N, P, K, total } };
  }

  globalThis.EkinvyaNpk = { calculate, parseNumber };
})();
