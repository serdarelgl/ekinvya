(() => {
  const PRESETS=[
   {name:"Özel gübre",n:0,p:0,k:0},{name:"Üre (46-0-0)",n:46,p:0,k:0},
   {name:"Amonyum nitrat (33-0-0)",n:33,p:0,k:0},{name:"CAN (26-0-0)",n:26,p:0,k:0},
   {name:"Amonyum sülfat (21-0-0)",n:21,p:0,k:0},{name:"DAP (18-46-0)",n:18,p:46,k:0},
   {name:"MAP (12-61-0)",n:12,p:61,k:0},{name:"TSP (0-46-0)",n:0,p:46,k:0},
   {name:"15-15-15",n:15,p:15,k:15},{name:"20-20-0",n:20,p:20,k:0},
   {name:"20-20-20",n:20,p:20,k:20},{name:"13-24-12",n:13,p:24,k:12},
   {name:"Potasyum sülfat (0-0-50)",n:0,p:0,k:50},{name:"Potasyum nitrat (13-0-46)",n:13,p:0,k:46}
  ];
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

  globalThis.EkinvyaNpk = { PRESETS, calculate, parseNumber };
})();
