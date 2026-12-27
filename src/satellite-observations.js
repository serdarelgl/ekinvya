// Labels and keys use the same UTC dates as the Sentinel-2 request.
const dateFormat = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC"
});

function dateParts(day) {
  const date = new Date(day);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== day) return null;
  return Object.fromEntries(dateFormat.formatToParts(date).map(({ type, value }) => [type, value]));
}

function period(from, to) {
  const start = dateParts(from), end = dateParts(to);
  if (!start || !end || from > to) return null;
  const tick = start.day + " " + start.month;
  let label;
  if (from === to) label = tick + " " + start.year;
  else if (start.year !== end.year) label = tick + " " + start.year + " – " + end.day + " " + end.month + " " + end.year;
  else if (start.month !== end.month) label = tick + " – " + end.day + " " + end.month + " " + end.year;
  else label = start.day + "–" + end.day + " " + end.month + " " + end.year;
  return { label, tick };
}

function numeric(value) {
  if (typeof value === "string" && value.trim()) value = Number(value.trim().replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

function distributionParts(distribution, n) {
  if (!distribution || !n) return null;
  const counts = [distribution.dense, distribution.developing, distribution.low].map(numeric);
  if (!counts.every(count => Number.isSafeInteger(count) && count >= 0)) return null;
  const total = counts[0] + counts[1] + counts[2];
  return total > 0 ? counts.map(count => count / total) : null;
}

export function makeSeries(records, index, area) {
  const decares = numeric(area);
  return records.map(record => {
    const from = String(record.from || "").slice(0, 10);
    const to = String(record.to || from).slice(0, 10);
    const dates = period(from, to);
    const { label, tick } = dates ?? { label: "Tarih belirsiz", tick: "—" };
    const stats = record.indices?.[index];
    const legacy = index === "NDVI" ? record : null;
    const mean = numeric(stats?.mean ?? legacy?.mean);
    const avg = mean != null && Math.abs(mean) <= (index === "SAVI" ? 1.5 : 1) ? mean : null;
    const samples = numeric(stats?.sampleCount ?? legacy?.sampleCount);
    const masked = numeric(stats?.noDataCount ?? legacy?.noDataCount ?? 0);
    const validSamples = Number.isSafeInteger(samples) && Number.isSafeInteger(masked) && masked >= 0
      ? Math.max(0, samples - masked)
      : (Number.isSafeInteger(samples) && samples > 0 ? samples : 0);
    const n = validSamples > 0 ? validSamples : (avg != null ? 1 : 0);

    // Kapsam hesabı (dekar başına yaklaşık piksel oranı)
    const coverage = decares > 0 ? Math.min(1, n / (decares * 10)) : null;
    const measured = decares > 0 ? Math.min(decares, n / 10) : null;

    // İnce/küçük parseller ve kış ayları için esnetilmiş yeterlilik kontrolü:
    // Geçerli tarih, ortalama değer ve en az 1 piksel varsa dönem kullanılabilir kabul edilir.
    const ok = dates != null && avg != null && n >= 1;
    const parts = ok && index === "NDVI" ? distributionParts(record.distribution, n) : null;
    return { key: from + "|" + to, from, to, label, tick, avg, n, coverage, ok, parts, measured };
  });
}

// Newest first. Do not compare duplicate or overlapping windows from repeated queries.
export function previousUsable(series, position) {
  const selected = series[position];
  if (!selected) return -1;
  return series.findIndex((row, i) => i > position && row.ok && row.from < selected.from && row.to <= selected.from);
}
