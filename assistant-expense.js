(() => {
  // Yalnızca ekranda gösterilecek taslağı oluşturur. Soru ve kayıt içeriğini saklamaz.
  const fold = value => String(value ?? "").toLocaleLowerCase("tr-TR").normalize("NFD")
    .replace(/\p{Mark}/gu, "").replace(/ı/g, "i").replace(/['’]/g, "").replace(/\s+/g, " ").trim();
  const words = value => fold(value).replace(/[^a-z0-9]+/g, " ").trim();
  const categories = [
    ["Mazot / Yakıt", /\b(?:mazot|motorin|benzin|yakit|akaryakit|dizel)\w*\b/, "Mazot / yakıt"],
    ["Tohum", /\btohum\w*\b/, "Tohum"],
    ["Taban gübresi", /\btaban gubre\w*\b/, "Taban gübresi"],
    ["Üst gübre", /\bust gubre\w*\b/, "Üst gübre"],
    ["Yaprak gübresi", /\byaprak gubre\w*\b/, "Yaprak gübresi"],
    ["Herbisit", /\b(?:herbisit|(?:yabanci )?ot ilac)\w*\b/, "Herbisit"],
    ["Fungisit", /\b(?:fungisit|mantar ilac)\w*\b/, "Fungisit"],
    ["İnsektisit", /\b(?:insektisit|bocek ilac)\w*\b/, "İnsektisit"],
    ["İşçilik", /\b(?:isci|yevmiye|amele)\w*\b/, "İşçilik"],
    ["Sulama", /\bsulama\w*\b/, "Sulama"],
    ["Kira", /\b(?:kira(?:si|ya|yi|lik|sina)?|icar\w*)\b/, "Kira"],
    ["Makine / Hizmet", /\b(?:bicerdover|bicer|makine|surum|traktor kiralama)\w*\b/, "Makine / hizmet"],
    ["Nakliye", /\b(?:nakliye|tasima|navlun)\w*\b/, "Nakliye"]
  ];
  const months = "ocak subat mart nisan mayis haziran temmuz agustos eylul ekim kasim aralik".split(" ");
  const monthDate = new RegExp("\\b(\\d{1,2}) (" + months.join("|") + ")(?: (\\d{4}))?\\b", "g");
  const numericDate = /\b(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})(?!\d)/g;
  const relativeDay = /\b(?:bugun|dun|evvelsi gun|onceki gun|yarin)\b/g;
  const localISO = day => [day.getFullYear(), String(day.getMonth() + 1).padStart(2, "0"), String(day.getDate()).padStart(2, "0")].join("-");

  function readDate(text, now) {
    const today = new Date(now);
    const dates = [];
    function addDate(y, m, d) {
      const day = new Date(y, m - 1, d);
      dates.push(day.getFullYear() === y && day.getMonth() === m - 1 && day.getDate() === d ? localISO(day) : "");
      return " ";
    }
    const rest = text.replace(numericDate, (_, a, b, c) => a.length === 4 ? addDate(+a, +b, +c) : addDate(+c, +b, +a))
      .replace(monthDate, (_, d, m, y) => addDate(y ? +y : today.getFullYear(), months.indexOf(m) + 1, +d))
      .replace(relativeDay, word => {
        const day = new Date(today);
        day.setDate(day.getDate() + (word === "bugun" ? 0 : word === "dun" ? -1 : word === "yarin" ? 1 : -2));
        dates.push(localISO(day));
        return " ";
      });
    const uncertain = /\b(?:gecen|onceki|haftaya|gun once|gun sonra|pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar)\b/.test(rest);
    const date = uncertain || dates.length > 1 || !Number.isFinite(today.getTime()) ? "" : dates[0] ?? localISO(today);
    return { date, rest };
  }

  function readAmount(text) {
    // İki tutar, aralık veya birim fiyat varsa toplamı kullanıcı belirlemeli.
    if (/[€$£]|\b(?:usd|eur|gbp|euro|dolar\w*|sterlin\w*|dekara|donume|(?:dekar|donum|litre|kg) basina|birim fiyat\w*)\b|\/\s*(?:da|kg|lt|litre|dekar)\b/.test(text)) return null;
    const numbers = [...text.matchAll(/[.,]*\d[\d.,]*/g)];
    const money = numbers.filter(match =>
      /(?:₺|\btl|\btry)\s*$/.test(text.slice(0, match.index))
      || /^\s*(?:₺|(?:tl|try|(?:turk )?lira)(?:lik|si|ya|dan|ye|den|yi)?\b)/.test(text.slice(match.index + match[0].length)));
    const candidates = money.length ? money : numbers;
    if (candidates.length !== 1) return null;
    const token = candidates[0];
    const before = text.slice(0, token.index).replace(/(?:₺|\btl|\btry)\s*$/, "");
    const after = text.slice(token.index + token[0].length).trimStart();
    if (/[\d+\-−–—%]\s*$|[a-z]$/.test(before) || /^[%+\-−–—]/.test(after)) return null;
    if (!money.length && (/^(?:kg|lt|litre|da|dekar|ton|adet|cuval|bin|milyon|[a-z]\d)\b/.test(after)
      || /[a-z]/.test(text[token.index + token[0].length] || ""))) return null;
    const raw = !after && token[0].endsWith(".") ? token[0].slice(0, -1) : token[0];
    const grouped = /^[1-9]\d{0,2}(?:\.\d{3})+(?:,\d{1,2})?$/.test(raw);
    if (!grouped && !/^\d+(?:[.,]\d{1,2})?$/.test(raw)) return null;
    const total = Number((grouped ? raw.replaceAll(".", "") : raw).replace(",", "."));
    return total > 0 && Number.isSafeInteger(Math.round(total * 100)) ? total : null;
  }

  function readField(text, fields, selectedId) {
    const phrase = words(text);
    const available = fields.filter(row => row?.id != null && String(row.id) !== "ALL");
    const selected = available.find(row => String(row.id) === String(selectedId));
    const mentions = value => {
      const name = words(value);
      // "Buğdaya", "Yolboyu'na", "Çayırda" gibi çekimli adları da kabul et.
      return name.length > 1 && new RegExp("(?:^| )" + name + "(?:[yn]?[ae]|n?[dt][ae]|[iny]?[iu]|[iu]na|[iu]ne)?(?: |$)").test(phrase);
    };
    const names = available.filter(row => mentions(row.name));
    const crops = available.filter(row => mentions(row.crop));
    if (/\b(?:tum|butun|her iki|iki) (?:tarla|parsel)\w*/.test(phrase)) return "";
    if (new Set(crops.map(row => words(row.crop))).size > 1) return "";
    if (names.length && crops.length && !names.some(row => crops.includes(row))) return "";
    const matches = names.length ? names : crops;
    if (matches.length === 1 && (!selected || matches[0] === selected)) return String(matches[0].id);
    if (matches.length || /\b(?:tarla|parsel)\w*\b/.test(phrase.replace(/\b(?:bu|secili) (?:tarla|parsel)\w*\b/g, ""))) return "";
    return selected ? String(selected.id) : "";
  }

  let sequence = 0;
  function parse(input, fields = [], selectedFieldId = "", now = new Date()) {
    const text = fold(input);
    if (!text || text.length > 3000 || /\?|\b(?:kac|nasil|ne kadar|hangi|nedir|neden|ozet\w*|miyim|miyiz|mi|hesapla|ornek|sil|iptal|harcamadim|odemedim|kaydetme|ekleme)\b/.test(text)) return null;
    const hits = categories.filter(([, pattern]) => pattern.test(text));
    if (/\bilac\w*\b/.test(text) && !hits.some(([cat]) => ["Herbisit", "Fungisit", "İnsektisit"].includes(cat))) hits.push(["İlaç (genel)", null, "İlaç"]);
    const expense = /\b(?:gider|masraf|harcama|odeme|maliyet)\w*\b/.test(text);
    const command = /\b(?:ekle|yaz|isle|kaydet|gir|olustur|kayda al|not al)\b/.test(text);
    const paid = /\b(?:harcadim|harcadik|odedim|odedik|sarf ettim|masraf yaptim)\b/.test(text);
    const purchase = /\b(?:aldim|aldik|verdim|verdik|tuttu|yaptim|yaptik)\b/.test(text);
    const money = /₺|\b(?:tl|try|lira)\w*|\d(?:tl|try|lira)/.test(text);
    const topic = hits.length || /\bgubre\w*\b/.test(text);
    if (!paid && !(command && (expense || (topic && /\d/.test(text)))) && !(purchase && (expense || topic) && money)
        && !(expense && money && topic && /\d/.test(text))) return null;
    const [category, , label] = hits.length === 1 ? hits[0] : ["", null, hits.length ? "" : /\bgubre\w*\b/.test(text) ? "Gübre" : ""];
    const quantity = String(input).match(/\b\d+(?:[.,]\d+)?\s*(?:litre|lt|kg|ton|çuval|adet)\b/iu)?.[0];
    const description = quantity && label ? quantity + " " + label.toLocaleLowerCase("tr-TR") : label;
    const { date, rest } = readDate(text, now);
    return {
      draftId: globalThis.crypto?.randomUUID?.() || "expense-" + Date.now() + "-" + ++sequence,
      fieldId: readField(rest, fields, selectedFieldId),
      category, date, amount: readAmount(rest), description
    };
  }

  globalThis.EkinvyaExpenseDraft = { parse };
})();
