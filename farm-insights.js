(() => {
  const ledger = globalThis.EkinvyaSeasonModel;
  const number = value => {
    const n = Number(String(value ?? "").trim().replace(",", "."));
    return Number.isFinite(n) ? n : 0;
  };
  const fmt = (n, digits = 2) => n.toLocaleString("tr-TR", { maximumFractionDigits: digits });
  const sum = (rows, key) => rows.reduce((n, row) => n + row[key], 0);
  const normal = text => String(text ?? "").toLocaleLowerCase("tr-TR").replace(/ı/g, "i")
    .normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();
  const rows = data => Array.isArray(data) ? data.filter(Boolean) : [];
  const owner = row => row.fieldId ?? row.parcelId ?? row.parcel_id;
  const same = (a, b) => String(a) === String(b);
  const displayDay = day => day.split("-").reverse().join(".");
  function dayOf(value) {
    const day = String(value ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
    const time = Date.parse(day);
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day ? day : "";
  }
  function localDay(date) {
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  // Referans tahmin fiyatları (₺/kg) - yalnızca henüz hasat girilmemişken yaklaşık başa baş göstergesi için
  const REF_PRICES = {
    bugday: 10.5,
    arpa: 9.0,
    aycicegi: 22.0,
    kanola: 21.0,
    misir: 9.5
  };

  function calcBreakEven(crop, totalCost, otherIncome, perDa, harvestKg) {
    const netCost = Math.max(0, totalCost - otherIncome);
    if (netCost <= 0) return null;

    if (harvestKg > 0) {
      const pricePerKg = Math.ceil((netCost / harvestKg) * 100 - 1e-8) / 100;
      return {
        type: "actual",
        pricePerKg,
        label: `Başa baş: ${fmt(pricePerKg, 2)} ₺/kg`
      };
    }

    const refPrice = REF_PRICES[normal(crop)];
    if (perDa > 0 && refPrice) {
      const minYieldPerDa = Math.ceil(perDa / refPrice);
      return {
        type: "estimate",
        refPrice,
        minYieldPerDa,
        label: `~${fmt(refPrice, 1)} ₺/kg'dan en az ~${fmt(minYieldPerDa, 0)} kg/da`
      };
    }
    return null;
  }

  // satellite-observations.js ile eşitlenmiş NDVI yeterlilik kontrolü
  function satellite(field, today) {
    let history = field.ndviHistory ?? field.ndvi_history;
    if (typeof history === "string") {
      try { history = JSON.parse(history); } catch { history = []; }
    }
    const area = number(field.area);
    const records = [];
    for (const batch of rows(history)) {
      for (const record of rows(batch.observations)) {
        const date = dayOf(record.from), end = dayOf(record.to ?? record.from);
        if (!date || date > today || end < date) continue;
        const ndvi = record.indices?.NDVI;
        const raw = ndvi?.mean ?? record.mean;
        const value = Number(raw);
        const samples = number(ndvi?.sampleCount ?? record.sampleCount);
        const masked = number(ndvi?.noDataCount ?? record.noDataCount);
        const validSamples = Math.max(0, samples - Math.max(0, masked));
        const measured = raw != null && String(raw).trim() && Number.isFinite(value) && Math.abs(value) <= 1;
        const valid = validSamples > 0 ? validSamples : (measured ? 1 : 0);
        const coverage = area > 0 ? Math.min(1, valid / (area * 10)) : null;
        const reliable = Boolean(measured && valid >= 1);
        records.push({ date, end, value: measured ? value : null, valid, coverage, reliable });
      }
    }
    records.sort((a, b) => b.date.localeCompare(a.date) || b.end.localeCompare(a.end));
    const latest = records[0];
    if (!latest) return {
      status: "none", date: "", value: null, delta: null, label: "Uydu ölçümü yok",
      detail: "Parselden bir NDVI analizi başlat."
    };
    const result = { ...latest, delta: null };
    if (!latest.reliable) {
      return { ...result, status: "low", label: "Ölçüm kalitesi düşük",
        detail: displayDay(latest.date) + " · NDVI değeri geçersiz." };
    }
    const previous = records.find(row => row.reliable && row.date < latest.date && row.end <= latest.date);
    const last = displayDay(latest.date) + " · NDVI " + fmt(latest.value, 3);
    if (!previous) return { ...result, status: "single", label: "NDVI " + fmt(latest.value, 2),
      detail: last + ". Karşılaştırma için ikinci bir uygun dönem gerekli." };
    const delta = Number((latest.value - previous.value).toFixed(3));
    return {
      ...result, status: "ok", previousDate: previous.date, previousValue: previous.value, delta,
      label: "NDVI " + fmt(latest.value, 2) + (delta === 0 ? "" : " (" + (delta > 0 ? "+" : "") + fmt(delta, 2) + ")"),
      detail: displayDay(previous.date) + " · NDVI " + fmt(previous.value, 3) + " → " + last
    };
  }

  const isPlanned = op => op.planned === true || ["planned", "planlandi", "planlanan"].includes(normal(op.status));
  const finished = row => row.done === true || ["done", "completed", "tamamlandi", "iptal", "cancelled"].includes(normal(row.status));
  function upcoming(fields, operations, tasks, today) {
    const index = new Map(fields.map(field => [String(field.id), field]));
    const pending = [];
    function add(item, source) {
      const date = dayOf(item.date), title = String(item.title ?? "").trim();
      if (!date || date < today || !title || finished(item)) return;
      const field = index.get(String(item.fieldId));
      if (item.fieldId != null && item.fieldId !== "" && item.fieldId !== "ALL" && !field) return;
      pending.push({ ...item, date, title, fieldName: field?.name || "", source, done: false });
    }
    for (const task of tasks) add(task, "manual");
    for (const op of operations) {
      const date = dayOf(op.date);
      if (date <= today && !isPlanned(op)) continue;
      add({ ...op, fieldId: owner(op), title: [op.type, op.desc].filter(Boolean).join(" · ") }, "operation");
    }
    for (const field of fields) {
      const date = field.plantingDate;
      if (date < today || operations.some(op => same(owner(op), field.id) && dayOf(op.date) === date && op.type === "Ekim")) continue;
      add({ fieldId: field.id, date, title: field.crop ? field.crop + " ekimi" : "Ekim" }, "planting");
    }
    return pending.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "tr"));
  }

  function build({ fields, costs, operations, seasons = {}, tasks, now = new Date() } = {}) {
    const date = typeof now === "string" && dayOf(now) === now ? new Date(now + "T12:00:00") : new Date(now);
    const today = localDay(date), year = date.getFullYear();
    const weekEnd = localDay(new Date(year, date.getMonth(), date.getDate() + 6, 12));
    const seasonId = ledger.defaultSeasonId(date), start = Number(seasonId.slice(0, 4));
    const previousSeasonId = (start - 1) + "/" + start;
    fields = rows(fields);
    operations = rows(operations);
    const dated = record => ({ ...record, seasonId: ledger.recordSeasonId(record, fields, date) });
    const expenses = rows(costs).map(dated);
    const actual = operations.filter(op => dayOf(op.date) <= today
      && !["iptal", "cancelled"].includes(normal(op.status)) && (!isPlanned(op) || op.done === true)).map(dated);
    const parcels = fields.map(field => {
      const details = ledger.seasonDataFor(field.id, seasonId, seasons);
      const parcelCosts = expenses.filter(row => same(owner(row), field.id));
      const parcelOps = actual.filter(row => same(owner(row), field.id));
      const summary = ledger.summarize({
        fieldId: field.id, seasonId, fields: [field], costs: parcelCosts, operations: parcelOps, seasonData: seasons
      });
      const previous = parcelCosts.filter(row => row.seasonId === previousSeasonId);
      const calendar = parcelCosts.filter(row => {
        const day = dayOf(row.date);
        return day.startsWith(year + "-") && day <= today;
      });
      const plantingDate = dayOf(field.plantingDate ?? field.planting_date);
      const planned = plantingDate > today;
      const active = ledger.fieldSeasonId(field);
      const crop = details.crop || (!active || active === seasonId || planned ? field.crop : "") || "";
      const harvested = number(details.harvestKg) > 0 || parcelOps.some(op => op.seasonId === seasonId
        && /hasat/i.test(op.type) && number(op.qty) > 0 && ["kg toplam", "kg/da"].includes(op.unit));
      const harvestKg = harvested && !planned ? summary.harvestKg : 0;
      const otherIncome = summary.strawIncome + summary.supportIncome + summary.otherIncome;
      return {
        id: field.id, name: field.name || "Parsel", crop, area: summary.area, plantingDate, planned,
        cost: summary.totalCost, perDa: summary.costPerDa, costCount: summary.costCount,
        previousCost: previous.reduce((n, row) => n + number(row.amount), 0), previousCostCount: previous.length,
        yearCost: calendar.reduce((n, row) => n + number(row.amount), 0), yearCostCount: calendar.length,
        harvestKg, otherIncome,
        breakEven: calcBreakEven(crop, summary.totalCost, otherIncome, summary.costPerDa, harvestKg),
        satellite: satellite(field, today)
      };
    });
    const pending = upcoming(parcels, operations, rows(tasks), today);
    const area = sum(parcels, "area"), total = sum(parcels, "cost");
    return {
      seasonId, previousSeasonId, today, year, weekEnd, fields: parcels,
      total, previousTotal: sum(parcels, "previousCost"), area,
      costCount: sum(parcels, "costCount"), previousCostCount: sum(parcels, "previousCostCount"),
      perDa: area > 0 && parcels.every(p => p.area > 0) ? total / area : null,
      tasks: pending, weekTasks: pending.filter(task => task.date <= weekEnd)
    };
  }

  function highest(model, calendar) {
    function rank(key, period) {
      const recorded = model.fields.filter(field => field[key + "Count"] > 0);
      if (!recorded.length) return "";
      const peak = Math.max(...recorded.map(field => field[key]));
      const names = recorded.filter(f => Math.abs(f[key] - peak) < 0.005).map(f => f.name);
      return period + " en yüksek kayıtlı gider " + names.join(", ") + " için " +
        (names.length > 1 ? "parsel başına " : "") + fmt(peak) + " ₺.";
    }
    const seasonal = rank("cost", model.seasonId + " sezonunda");
    if (!calendar) return seasonal || model.seasonId + " sezonunda henüz gider kaydı yok.";
    const yearly = rank("yearCost", model.year + " takvim yılında bugüne kadar");
    return (yearly || model.year + " yılı için tarihli gider kaydı yok.") + (seasonal ? " " + seasonal : "");
  }

  function compare(model, scope) {
    const lead = scope.length === 1 ? scope[0].name + " · " : "Tüm parseller · ";
    if (!sum(scope, "previousCostCount") || !sum(scope, "costCount")) {
      const missing = [!sum(scope, "previousCostCount") && model.previousSeasonId,
        !sum(scope, "costCount") && model.seasonId].filter(Boolean);
      return lead + missing.join(" ve ") + " için gider kaydı yok. Karşılaştırma için iki sezonun giderlerini de kaydet.";
    }
    const previous = sum(scope, "previousCost"), current = sum(scope, "cost");
    const delta = Number((current - previous).toFixed(2));
    const values = model.previousSeasonId + " gideri " + fmt(previous) + " ₺, " + model.seasonId + " gideri " + fmt(current) + " ₺.";
    const change = delta === 0 ? "Kayıtlı toplam değişmedi." : "Gider " + fmt(Math.abs(delta)) + " ₺ " +
      (previous > 0 ? "(%" + fmt(Math.abs(delta / previous) * 100) + ") " : "") + (delta > 0 ? "arttı." : "azaldı.");
    return lead + values + " " + change + " Mevcut sezonun bugüne kadar kaydedilen giderleri önceki sezonun tamamıyla karşılaştırıldı.";
  }

  function price(model, scope, crop) {
    const parcels = crop ? scope.filter(f => normal(f.crop).includes(normal(crop))) : scope;
    const lead = model.seasonId + " · ";
    if (!parcels.length) return lead + crop + " parseli bulunamadı. Ürünü ve seçili parseli kontrol et.";
    if (!crop && new Set(parcels.map(f => normal(f.crop))).size > 1) return "Hangi ürün için başabaş fiyatı hesaplayayım? Bir parsel seç.";
    const needs = [];
    const noCost = parcels.filter(f => !f.costCount);
    const noHarvest = parcels.filter(f => !(f.harvestKg > 0));
    if (noCost.length) needs.push(noCost.map(f => f.name).join(", ") + " için sezon giderlerini kaydet.");
    if (noHarvest.length) needs.push(noHarvest.map(f => f.name).join(", ") + " için gerçekleşen toplam hasat kaç kg? Sezon takibine hasat miktarını gir.");
    if (needs.length) return lead + needs.join(" ") + " Bu bilgiler olmadan güvenilir bir ₺/kg hesabı yapılamıyor.";
    const cost = sum(parcels, "cost"), kg = sum(parcels, "harvestKg"), income = sum(parcels, "otherIncome");
    const required = Math.max(0, cost - income);
    const minimum = Math.ceil(required / kg * 100 - 1e-8) / 100;
    return lead + parcels.map(f => f.name).join(", ") + " için toplam gider " + fmt(cost) + " ₺." +
      (income ? " Saman, destek ve diğer gelirlerden " + fmt(income) + " ₺ düşüldü." : "") +
      " Hasadın tamamı satılırsa başabaş fiyatı " + fmt(required) + " ₺ / " + fmt(kg) +
      " kg hesabıyla en az " + fmt(minimum) + " ₺/kg. Yalnızca kayıtlı tutarlar hesaba katıldı.";
  }

  function changes(scope) {
    const ordered = scope.slice().sort((a, b) => Math.abs(b.satellite.delta) - Math.abs(a.satellite.delta));
    const lines = ordered.map(f => f.name + " · " + f.satellite.label + ". " + f.satellite.detail);
    if (ordered.some(f => f.satellite.delta)) {
      lines.push("NDVI farkının nedenini anlamak için değişen alanı tarlada kontrol et.");
    } else if (!ordered.some(f => f.satellite.status === "ok")) {
      lines.push("Karşılaştırma için farklı dönemlerden iki yeterli NDVI ölçümü gerekiyor.");
    }
    return lines.join("\n");
  }

  function answer(question, model, fieldId) {
    const q = normal(question);
    const spending = /harca|masraf|gider|maliyet|para|pahali/.test(q);
    const top = spending && /en (cok|fazla|yuksek|pahali|masrafli|maliyetli|buyuk)|daha (fazla|cok)/.test(q)
      && /tarla|parsel|arazi|hangisi|nereye|nerede/.test(q);
    const comparison = spending && /(gecen|onceki|evvelki) (uretim )?(sezon|yil|sene)|sezonlar? (arasi|kiyas|karsilastir)/.test(q);
    const crop = /bugday|buday/.test(q) ? "Buğday"
      : ["Kanola", "Arpa", "Mısır", "Ayçiçeği"].find(name => q.includes(normal(name)));
    const breakEven = /basa? ?bas|(maliyet|masraf|gider)\w* (cikar|karsila|kurtar)/.test(q)
      || (crop && /sat(ar|ma|sam)|kurtar|kaca mal|kg maliyet|kilo maliyet|zarar etme/.test(q)
        && /kac|ne kadar|masraf|kurtar|gider|maliyet/.test(q));
    const imagery = /uydu|ndvi|bitki ortusu/.test(q) && /degis|fark|arti[s]|artti|azal|dusu|dustu|gerile|yuksel|hangi|karsilastir/.test(q);
    const weekly = /bu hafta|haftalik|onumuzdeki (7|yedi) gun|gelecek (7|yedi) gun/.test(q)
      && /\bis(ler|im|imiz|i| |$)|gorev|takvim|plan|yap(a|i|m)|yapacak|ajanda/.test(q);
    if (!top && !comparison && !breakEven && !imagery && !weekly) return null;
    const selected = fieldId != null && fieldId !== "" && String(fieldId).toLowerCase() !== "all";
    const scope = selected ? model.fields.filter(f => same(f.id, fieldId)) : model.fields;
    if (weekly) {
      const tasks = model.weekTasks.filter(task => !selected || same(task.fieldId, fieldId));
      const period = displayDay(model.today) + " – " + displayDay(model.weekEnd);
      return period + (tasks.length ? " arasında bekleyen işler\n" + tasks.map(task =>
        [displayDay(task.date), task.fieldName, task.title].filter(Boolean).join(" · ")).join("\n")
        : " arasında bekleyen kayıtlı iş yok.");
    }
    if (!model.fields.length) return "Henüz kayıtlı parsel yok. Önce Parsellerim bölümünden bir tarla ekle.";
    if (imagery && /hangi|tum tarla|tum parsel/.test(q)) return changes(model.fields);
    if (top && !comparison) return highest(model, /bu (yil|sene)|takvim yil/.test(q));
    if (!scope.length) return "Seçili parsel bulunamadı. Parsel seçimini kontrol et.";
    if (imagery) return changes(scope);
    if (comparison) return compare(model, scope);
    return price(model, scope, crop);
  }

  globalThis.EkinvyaInsights = { build, answer };
})();
