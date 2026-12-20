(() => {
  const $ = id => document.getElementById(id);
  const fetchAiWithTimeout = async (url, options) => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 25_000);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      let result;
      try { result = await response.json(); }
      catch (error) {
        if (controller.signal.aborted) throw error;
        result = {};
      }
      return { response, result };
    }
    catch (error) {
      if (error?.name === "AbortError") throw new Error("AI yanıtı 25 saniyede alınamadı. Yeniden deneyin.");
      throw error;
    } finally { window.clearTimeout(timer); }
  };
  const weatherCache = new Map();
  const aiMessages = [];
  let selectedIndex = "NDVI";
  let selectedObservationKey = "";
  let selectedPhoto = null;
  let rasterUrl = "";
  let rasterRequestKey = "";
  const indexLabels = {
    NDVI: { title: "Canlılık · NDVI", short: "NDVI", resolution: "10 m", min: -0.2, max: 0.9, colors: ["#8b5331", "#e2c268", "#aec76c", "#27844c"], text: "Yeşil bitki örtüsü ve parsel içi gelişim farklılıklarına duyarlı bir göstergedir." },
    NDWI: { title: "Su göstergesi · NDWI", short: "NDWI", resolution: "10 m", min: -0.8, max: 0.6, colors: ["#9c7343", "#d7cf8f", "#77bbc2", "#1e68a3"], text: "Yeşil ve yakın kızılötesi yansımalarından türetilen su göstergesidir; toprak nemi ölçümü değildir." },
    NDRE: { title: "Klorofil duyarlı gösterge · NDRE", short: "NDRE", resolution: "20 m kaynak bant", min: -0.2, max: 0.7, colors: ["#81563e", "#dbbc6c", "#94be73", "#217446"], text: "Klorofile duyarlı bir göstergedir; bitkinin azot miktarını doğrudan ölçmez. B05/B8A kaynak bantları 20 m'dir; 10 m analiz ızgarasına yeniden örneklenir." },
    SAVI: { title: "Toprak ayarlı bitki göstergesi · SAVI", short: "SAVI", resolution: "10 m", min: -0.2, max: 1.2, colors: ["#8b5331", "#e2c268", "#aec76c", "#27844c"], text: "Bitki örtüsünün seyrek olduğu alanlarda toprağın etkisini azaltmayı amaçlayan göstergedir." },
    BSI: { title: "Çıplak toprak göstergesi · BSI", short: "BSI", resolution: "20 m kaynak bant", min: -0.5, max: 0.5, colors: ["#2c8272", "#c2cc97", "#b88b54", "#8b4d30"], text: "Toprak ve bitki yansımalarını karşılaştırır. B11 kaynak bandı 20 m'dir; 10 m analiz ızgarasına yeniden örneklenir." }
  };
  const fmt = (value, digits = 1) => Number.isFinite(Number(value)) ? Number(value).toLocaleString("tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: digits }) : "—";
  const cropIcon = crop => ({ "Buğday": "🌾", "Arpa": "🌿", "Kanola": "🌼", "Ayçiçeği": "🌻", "Mısır": "🌽" })[crop] || "🌱";
  const getFields = () => window.ekinvyaGetFields?.() || [];
  const selectedField = () => getFields().find(field => String(field.id) === String(window.ekinvyaSelectedParcelId))
    || (String(window.ekinvyaSelectedParcelData?.id) === String(window.ekinvyaSelectedParcelId) ? window.ekinvyaSelectedParcelData : null);
  const localDate = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const dateLabel = value => value ? new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium" }).format(new Date(String(value).slice(0, 10) + "T12:00:00")) : "—";

  function geometryCenter(geometry) {
    const polygons = geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.type === "MultiPolygon" ? geometry.coordinates : [];
    const points = polygons.flatMap(polygon => polygon?.[0] || []).filter(point => Array.isArray(point) && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])));
    return points.length ? { lat: points.reduce((sum, point) => sum + Number(point[1]), 0) / points.length, lng: points.reduce((sum, point) => sum + Number(point[0]), 0) / points.length } : null;
  }
  function parcelCenter(field) { return field?.center && Number.isFinite(Number(field.center.lat)) && Number.isFinite(Number(field.center.lng)) ? field.center : geometryCenter(field?.geometry); }
  function satelliteRecords(field) {
    const records = (field?.ndviHistory || []).flatMap(batch => (batch.observations || []).map(observation => ({ ...observation, source: batch.source || "Sentinel-2 L2A" })));
    const unique = new Map();
    records.forEach(record => unique.set(String(record.from) + "|" + String(record.to), record));
    return [...unique.values()].sort((a, b) => String(b.from).localeCompare(String(a.from)));
  }
  function activeObservation(field) {
    const records = satelliteRecords(field);
    return records.find(record => String(record.from) + "|" + String(record.to) === selectedObservationKey) || records[0] || null;
  }
  function setText(id, value) { const node = $(id); if (node) node.textContent = value; }
  function setParcelTab(tab) {
    document.querySelectorAll("[data-parcel-tab]").forEach(button => {
      const active = button.dataset.parcelTab === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll("[data-parcel-panel]").forEach(panel => { panel.hidden = tab !== "all" && panel.dataset.parcelPanel !== tab; });
    if (tab !== "all") document.querySelector('[data-parcel-panel="' + tab + '"]')?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function renderParcelDetail() {
    const field = selectedField();
    if (!field) return;
    const center = parcelCenter(field);
    const observation = activeObservation(field);
    const records = satelliteRecords(field);
    const crop = field.crop || "Ürün seçilmedi";
    $("parcelDetailCropIcon").textContent = cropIcon(field.crop);
    setText("parcelDetailName", field.name || "Parsel");
    setText("parcelDetailMeta", [field.location, field.ada && "Ada " + field.ada, field.parsel && "Parsel " + field.parsel, field.soilType, field.farmingType, field.season].filter(Boolean).join(" · ") || "Parsel bilgisi eklenmedi");
    setText("parcelLocationStatus", center ? "Konum kayıtlı" : "Konum bekleniyor");
    setText("parcelKpiArea", fmt(field.area, 2) + " da");
    setText("parcelKpiAreaMeta", fmt(Number(field.area) / 10, 2) + " ha");
    setText("parcelKpiCrop", cropIcon(field.crop) + " " + crop);
    setText("parcelKpiPlanting", field.plantingDate ? "Ekim " + dateLabel(field.plantingDate) : "Ekim tarihi yok");
    setText("parcelKpiNdvi", observation?.indices?.NDVI?.mean !== undefined ? fmt(observation.indices.NDVI.mean, 3) : observation?.mean !== undefined ? fmt(observation.mean, 3) : "—");
    setText("parcelKpiNdviDate", observation ? "Gerçek ölçüm · " + dateLabel(observation.from) : "Gerçek analiz bekleniyor");
    const weather = weatherCache.get(String(field.id));
    setText("parcelKpiWeather", weather ? fmt(weather.data.current.wind_speed_10m, 0) + " km/sa" : "—");
    setText("parcelKpiSpray", weather ? weather.spray.label : "Parsel konumuna göre");
    setText("parcelDetailCoordinates", center ? center.lat.toFixed(5) + "° N, " + center.lng.toFixed(5) + "° E · " + (field.location || "Parsel merkezi") : "Bu parsele koordinat ekle veya sınırını çiz.");
    $("parcelBoundaryEditButton").disabled = !field;
    $("parcelEditButton").disabled = !field;
    $("parcelRunNdviButton").disabled = !field.geometry;
    renderHistory(field, records);
    renderSelectedIndex(field, observation);
    renderAdvice(field, observation);
    renderWeather(weather);
    renderAiPrompts(field);
  }

  function renderHistory(field, records) {
    const list = $("parcelNdviHistory");
    list.replaceChildren();
    if (!records.length) {
      const empty = document.createElement("div");
      empty.className = "parcel-history-empty";
      empty.textContent = "Henüz gerçek Sentinel-2 ölçümü kaydedilmedi. Bulut ve geçiş sıklığına bağlı olarak bazı dönemlerde ölçüm bulunmayabilir.";
      list.append(empty);
      return;
    }
    records.slice(0, 24).forEach(record => {
      const button = document.createElement("button");
      const key = String(record.from) + "|" + String(record.to);
      button.type = "button";
      button.className = "parcel-history-card";
      button.dataset.historyKey = key;
      button.setAttribute("aria-pressed", String(key === (selectedObservationKey || String(records[0].from) + "|" + String(records[0].to))));
      const date = document.createElement("strong");
      date.textContent = dateLabel(record.from);
      const value = document.createElement("span");
      value.textContent = record.indices?.NDVI?.mean !== undefined ? "NDVI " + fmt(record.indices.NDVI.mean, 3) : "NDVI " + fmt(record.mean, 3);
      const sample = document.createElement("small");
      sample.textContent = (record.sampleCount || 0).toLocaleString("tr-TR") + " geçerli piksel";
      button.append(date, value, sample);
      list.append(button);
    });
  }

  function renderSelectedIndex(field, observation) {
    const descriptor = indexLabels[selectedIndex];
    const measurement = observation?.indices?.[selectedIndex] || (selectedIndex === "NDVI" && observation ? { mean: observation.mean, min: observation.min, max: observation.max, sampleCount: observation.sampleCount } : null);
    document.querySelectorAll("[data-parcel-index]").forEach(button => {
      const active = button.dataset.parcelIndex === selectedIndex;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    setText("parcelIndexShort", descriptor.short);
    setText("parcelIndexValue", measurement ? fmt(measurement.mean, 3) : "—");
    setText("parcelIndexDate", observation ? dateLabel(observation.from) + " – " + dateLabel(observation.to) : "Gerçek ölçüm yok");
    setText("parcelIndexLabel", measurement ? descriptor.title + " · ortalama" : descriptor.title + " için ölçüm yok");
    setText("parcelIndexDescription", measurement
      ? descriptor.text + " Bulut dışı " + Number(measurement.sampleCount || 0).toLocaleString("tr-TR") + " piksel kullanıldı. Kaynak bant çözünürlüğü: " + descriptor.resolution + "."
      : "Bu indeks için Sentinel-2 ölçümü bulunmuyor. Yeni ölçüm başlatıp bulutsuz geçiş olup olmadığını kontrol et.");
    const legend = $("parcelIndexLegend");
    legend.replaceChildren();
    if (observation) {
      const scale = document.createElement("div");
      scale.className = "parcel-index-color-scale";
      scale.style.background = "linear-gradient(90deg," + descriptor.colors.join(",") + ")";
      const labels = document.createElement("div");
      labels.className = "parcel-index-color-labels";
      const low = document.createElement("span");
      low.textContent = fmt(descriptor.min, 2);
      const name = document.createElement("strong");
      name.textContent = descriptor.short + " · renk ölçeği";
      const high = document.createElement("span");
      high.textContent = fmt(descriptor.max, 2);
      labels.append(low, name, high);
      legend.append(scale, labels);
    }
    const distribution = observation?.distribution;
    const box = $("parcelDistribution");
    box.hidden = selectedIndex !== "NDVI" || !distribution || !Number(distribution.sampleCount);
    if (!box.hidden) renderDistribution(field, distribution);
    if (measurement && field.geometry && observation) loadIndexMap(field, observation, selectedIndex);
    else {
      if (rasterUrl) { URL.revokeObjectURL(rasterUrl); rasterUrl = ""; }
      window.ekinvyaFieldMap?.setDetailIndexRaster("parcelIndexMap", null, null);
      setText("parcelIndexMapStatus", "İndeks haritası için gerçek gözlem ve parsel sınırı gerekir.");
    }
  }

  function renderDistribution(field, distribution) {
    const total = Number(distribution.sampleCount) || 0;
    const rows = [
      { key: "low", label: "Zayıf / seyrek", color: "low" },
      { key: "developing", label: "Gelişen", color: "medium" },
      { key: "dense", label: "Gür", color: "high" }
    ];
    $("parcelDistributionBar").replaceChildren();
    $("parcelDistributionLegend").replaceChildren();
    rows.forEach(row => {
      const count = Math.max(0, Number(distribution[row.key]) || 0);
      const ratio = Math.max(0, Math.min(100, count / total * 100));
      const segment = document.createElement("span");
      segment.className = "parcel-dist-" + row.color;
      segment.style.width = ratio + "%";
      segment.setAttribute("aria-label", row.label + " %" + fmt(ratio, 1));
      $("parcelDistributionBar").append(segment);
      const label = document.createElement("span");
      label.className = "parcel-distribution-item";
      const color = document.createElement("i");
      color.className = "parcel-dist-swatch " + row.color;
      const text = document.createElement("span");
      text.textContent = row.label + " · %" + fmt(ratio, 1) + " · " + fmt(Number(field.area) * ratio / 100, 2) + " da";
      label.append(color, text);
      $("parcelDistributionLegend").append(label);
    });
  }

  function renderAdvice(field, observation) {
    const text = $("parcelAdviceText");
    if (!observation) {
      text.textContent = "Bu parsel için gerçek uydu ölçümü yok. Görsel veri olmadan bitki gelişimi hakkında yorum yapılmaz.";
      return;
    }
    const measured = observation.indices?.NDVI?.mean ?? observation.mean;
    text.textContent = "Sentinel-2 L2A bulutsuz ölçümünde " + dateLabel(observation.from) + " dönemi NDVI ortalaması " + fmt(measured, 3) + " olarak kaydedildi. Bu tek değer gelişim evresi, gübre ihtiyacı veya hastalık teşhisi değildir; ekim tarihi, çeşit, tarla gözlemi ve sonraki ölçümlerle birlikte değerlendir. " + (field.crop ? "Kayıtlı ürün: " + field.crop + "." : "Ürün bilgisi eklenmemiş.");
  }

  function renderWeather(entry) {
    const report = $("parcelWeatherReport");
    report.replaceChildren();
    if (!entry) {
      const empty = document.createElement("span");
      empty.textContent = "Saha hava tahmini yükleniyor…";
      report.append(empty);
      return;
    }
    const { data, spray, center } = entry;
    const current = data.current;
    const metrics = [
      ["Sıcaklık", fmt(current.temperature_2m, 0) + " °C"],
      ["Hissedilen", fmt(current.apparent_temperature, 0) + " °C"],
      ["Nem", "%" + fmt(current.relative_humidity_2m, 0)],
      ["Rüzgâr", fmt(current.wind_speed_10m, 0) + " km/sa · " + fmt(current.wind_gusts_10m, 0) + " hamle"],
      ["Yağış", fmt(current.precipitation, 1) + " mm"],
      ["UV", fmt(current.uv_index, 1)]
    ];
    const currentCard = document.createElement("div");
    currentCard.className = "parcel-weather-current";
    const heading = document.createElement("div");
    heading.className = "parcel-weather-spray " + (spray.ok ? "is-good" : "is-caution");
    heading.textContent = spray.label;
    const meta = document.createElement("small");
    meta.textContent = "Hava eşiği ön değerlendirmesi · Open-Meteo · " + String(current.time || "").replace("T", " ") + " · " + center.lat.toFixed(3) + ", " + center.lng.toFixed(3);
    const grid = document.createElement("div");
    grid.className = "parcel-weather-metrics";
    metrics.forEach(([label, value]) => {
      const item = document.createElement("div");
      const caption = document.createElement("span");
      caption.textContent = label;
      const strong = document.createElement("strong");
      strong.textContent = value;
      item.append(caption, strong);
      grid.append(item);
    });
    currentCard.append(heading, meta, grid);
    report.append(currentCard);
    const headingDays = document.createElement("h3");
    headingDays.className = "parcel-weather-forecast-title";
    headingDays.textContent = "5 günlük tahmin";
    report.append(headingDays);
    const days = document.createElement("div");
    days.className = "parcel-weather-days";
    data.daily.time.slice(0, 5).forEach((day, index) => {
      const card = document.createElement("article");
      card.className = "parcel-weather-day";
      const date = document.createElement("strong");
      date.textContent = index === 0 ? "Bugün" : dateLabel(day);
      const temps = document.createElement("span");
      temps.textContent = fmt(data.daily.temperature_2m_min[index], 0) + "° / " + fmt(data.daily.temperature_2m_max[index], 0) + "°";
      const rain = document.createElement("small");
      rain.textContent = "Yağış %" + fmt(data.daily.precipitation_probability_max[index], 0) + " · " + fmt(data.daily.precipitation_sum[index], 1) + " mm";
      const wind = document.createElement("small");
      wind.textContent = "Rüzgâr " + fmt(data.daily.wind_speed_10m_max[index], 0) + " km/sa";
      card.append(date, temps, rain, wind);
      days.append(card);
    });
    report.append(days);
    const note = document.createElement("p");
    note.className = "map-footnote";
    note.textContent = "Bu, sınırlı hava eşiği ön değerlendirmesidir; ürün etiketi, rüzgâr sürüklenmesi, sıcaklık/nem, ekipman ve yerel koşullar kontrol edilmeden ilaçlama kararı verme.";
    report.append(note);
    setText("parcelWeatherStatus", "Parsel merkezi · Open-Meteo tahmini · " + center.lat.toFixed(4) + ", " + center.lng.toFixed(4));
    setText("parcelKpiWeather", fmt(current.wind_speed_10m, 0) + " km/sa");
    setText("parcelKpiSpray", spray.label);
    const windy = $("parcelWeatherWindyLink");
    windy.href = "https://www.windy.com/?" + center.lat.toFixed(4) + "," + center.lng.toFixed(4) + ",11";
  }

  async function loadParcelWeather(field) {
    const center = parcelCenter(field);
    if (!center) {
      setText("parcelWeatherStatus", "Hava tahmini için parsel konumu veya sınırı ekle.");
      $("parcelWeatherReport").textContent = "Konum verisi olmayan parsel için yerel hava tahmini alınamaz.";
      return;
    }
    const cached = weatherCache.get(String(field.id));
    if (cached && Date.now() - cached.fetchedAt < 30 * 60_000
      && Math.abs(cached.center.lat - center.lat) < 0.00001
      && Math.abs(cached.center.lng - center.lng) < 0.00001) { renderWeather(cached); return; }
    setText("parcelWeatherStatus", "Open-Meteo’dan parsel merkezine göre tahmin alınıyor…");
    const params = new URLSearchParams({
      latitude: String(center.lat), longitude: String(center.lng),
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,uv_index",
      hourly: "precipitation_probability,wind_speed_10m,temperature_2m",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max",
      timezone: "auto", forecast_days: "5", wind_speed_unit: "kmh", precipitation_unit: "mm"
    });
    try {
      const response = await fetch("https://api.open-meteo.com/v1/forecast?" + params);
      if (!response.ok) throw new Error("Hava tahmini alınamadı.");
      const data = await response.json();
      if (!data.current || !data.hourly || !data.daily) throw new Error("Parsel hava tahmini eksik veri döndürdü.");
      let start = data.hourly.time.findIndex(time => time >= data.current.time);
      if (start < 0) start = 0;
      const nextHours = data.hourly.time.slice(start, start + 3).map((_, index) => start + index);
      const maxWind = Math.max(Number(data.current.wind_speed_10m) || 0, ...nextHours.map(index => Number(data.hourly.wind_speed_10m[index]) || 0));
      const maxRain = Math.max(0, ...nextHours.map(index => Number(data.hourly.precipitation_probability[index]) || 0));
      const ok = maxWind < 18 && maxRain < 30;
      const entry = { data, center, fetchedAt: Date.now(), spray: { ok, maxWind, maxRain, label: ok ? "İlaçlamaya uygun · ön değerlendirme" : "İlaçlamaya uygun değil · hava riski" } };
      weatherCache.set(String(field.id), entry);
      if (String(selectedField()?.id) === String(field.id)) renderWeather(entry);
    } catch (error) {
      if (String(selectedField()?.id) === String(field.id)) {
        setText("parcelWeatherStatus", error.message || "Parsel hava tahmini alınamadı.");
        $("parcelWeatherReport").textContent = "Tahmin servisi geçici olarak yanıt vermedi. İnternet bağlantısını kontrol edip yeniden deneyebilirsin.";
      }
    }
  }

  function geometryBounds(geometry) {
    const polygons = geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.type === "MultiPolygon" ? geometry.coordinates : [];
    const points = polygons.flat(2).filter(point => Array.isArray(point) && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])));
    if (!points.length) return null;
    const lngs = points.map(point => Number(point[0]));
    const lats = points.map(point => Number(point[1]));
    return [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]];
  }

  async function loadIndexMap(field, observation, index) {
    const bounds = geometryBounds(field.geometry);
    if (!bounds) return;
    window.ekinvyaFieldMap?.renderDetailMap("parcelIndexMap", field);
    const from = String(observation.from || "").slice(0, 10);
    const to = String(observation.to || "").slice(0, 10);
    const requestKey = String(field.id) + "|" + from + "|" + to + "|" + index;
    if (rasterRequestKey === requestKey && rasterUrl) return;
    rasterRequestKey = requestKey;
    if (rasterUrl) { URL.revokeObjectURL(rasterUrl); rasterUrl = ""; }
    window.ekinvyaFieldMap?.setDetailIndexRaster("parcelIndexMap", null, null);
    setText("parcelIndexMapStatus", "Sentinel-2 " + index + " gerçek indeks görüntüsü hazırlanıyor…");
    try {
      const client = window.ekinvyaSupabaseClient;
      if (!client) throw new Error("Ekinvya oturum bağlantısı bulunamadı.");
      const { data: { session } } = await client.auth.getSession();
      if (!session?.access_token) throw new Error("Uydu katmanı için yeniden giriş yap.");
      const response = await fetch("/api/satellite-map", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + session.access_token },
        body: JSON.stringify({ geometry: field.geometry, index, from, to })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Sentinel-2 görüntüsü alınamadı.");
      if (rasterRequestKey !== requestKey || selectedIndex !== index) return;
      const bytes = Uint8Array.from(atob(result.image), character => character.charCodeAt(0));
      const nextUrl = URL.createObjectURL(new Blob([bytes], { type: result.mimeType || "image/png" }));
      if (rasterUrl) URL.revokeObjectURL(rasterUrl);
      rasterUrl = nextUrl;
      window.ekinvyaFieldMap?.renderDetailMap("parcelIndexMap", field);
      window.ekinvyaFieldMap?.setDetailIndexRaster("parcelIndexMap", rasterUrl, bounds);
      setText("parcelIndexMapStatus", "Sentinel-2 L2A · " + index + " · " + dateLabel(from) + "–" + dateLabel(to) + " dönemi · Esri altlık üzerine gerçek indeks rasteri.");
    } catch (error) {
      if (rasterRequestKey !== requestKey) return;
      rasterRequestKey = "";
      window.ekinvyaFieldMap?.setDetailIndexRaster("parcelIndexMap", null, null);
      setText("parcelIndexMapStatus", error.message || "Gerçek indeks rasteri yüklenemedi.");
    }
  }

  function renderAiPrompts(field) {
    const host = $("parcelAiPrompts");
    host.replaceChildren();
    const prompts = [
      "Parselimin NDVI canlılık skorunu ve bitki gelişim durumunu analiz et.",
      "Bu parsel ve toprak yapısı için gübreleme ve bakım takvimi öner; analiz yoksa önce hangi bilgi gerektiğini sor.",
      "Parsel hava raporundaki koşulları ve olası saha risklerini değerlendir; ilaç dozu veya karışımı önerme."
    ];
    prompts.forEach(prompt => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "parcel-ai-prompt";
      button.dataset.parcelPrompt = prompt;
      button.textContent = prompt;
      host.append(button);
    });
    setText("parcelAiContextLabel", (field.name || "Seçili parsel") + " için parsel özeti, son gerçek Sentinel-2 ölçümü ve varsa hava verisi");
  }

  function parcelAiContext(field) {
    const observation = activeObservation(field);
    const weather = weatherCache.get(String(field.id));
    return {
      parcel: {
        name: String(field.name || "").slice(0, 80), areaDa: Number(field.area) || null,
        crop: field.crop || null, soilType: field.soilType || null, farmingType: field.farmingType || null,
        plantingDate: field.plantingDate || null, season: field.season || null, locationDescription: field.location || null,
        notes: String(field.notes || "").slice(0, 180)
      },
      recentSatelliteMeasurement: observation ? {
        source: observation.source || "Sentinel-2 L2A", from: observation.from, to: observation.to,
        indices: observation.indices || { NDVI: { mean: observation.mean, min: observation.min, max: observation.max, sampleCount: observation.sampleCount } },
        ndviAreaDistribution: observation.distribution || null
      } : null,
      weather: weather ? {
        source: "Open-Meteo", observedAt: weather.data.current.time,
        temperatureC: weather.data.current.temperature_2m, windKmh: weather.data.current.wind_speed_10m,
        windGustKmh: weather.data.current.wind_gusts_10m, precipitationMm: weather.data.current.precipitation,
        shortTermSprayWeatherCheck: weather.spray.label, nextThreeHoursMaxRainProbability: weather.spray.maxRain
      } : null
    };
  }

  function appendAiMessage(role, content, pending = false) {
    const article = document.createElement("article");
    article.className = "parcel-ai-message " + role + (pending ? " pending" : "");
    const label = document.createElement("strong");
    label.textContent = role === "user" ? "Sen" : "Gemini";
    const body = document.createElement("p");
    body.textContent = content;
    article.append(label, body);
    $("parcelAiAnswer").append(article);
    article.scrollIntoView({ block: "nearest" });
    return article;
  }

  async function prepareParcelPhoto(file) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("JPEG, PNG veya WebP bitki fotoğrafı seç.");
    if (file.size > 12000000) throw new Error("Fotoğraf 12 MB’tan küçük olmalı.");
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.78));
    if (!blob || blob.size > 1000000) throw new Error("Fotoğraf küçültülemedi; daha küçük bir görsel seç.");
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
      reader.onerror = () => reject(new Error("Fotoğraf okunamadı."));
      reader.readAsDataURL(blob);
    });
    if (selectedPhoto?.preview) URL.revokeObjectURL(selectedPhoto.preview);
    selectedPhoto = { mimeType: "image/jpeg", data, name: file.name, preview: URL.createObjectURL(blob) };
    $("parcelAiImageThumb").src = selectedPhoto.preview;
    $("parcelAiImageName").textContent = file.name + " · Gemini’ye gönderilecek";
    $("parcelAiImagePreview").hidden = false;
    $("parcelAiImageStatus").textContent = "Fotoğraf mesaja eklendi";
  }

  function clearParcelPhoto() {
    if (selectedPhoto?.preview) URL.revokeObjectURL(selectedPhoto.preview);
    selectedPhoto = null;
    $("parcelAiImageInput").value = "";
    $("parcelAiImageThumb").removeAttribute("src");
    $("parcelAiImageName").textContent = "";
    $("parcelAiImagePreview").hidden = true;
    $("parcelAiImageStatus").textContent = "İsteğe bağlı JPEG / PNG / WebP";
  }

  $("parcelAiPrompts").addEventListener("click", event => {
    const button = event.target.closest("[data-parcel-prompt]");
    if (!button) return;
    $("parcelAiPrompt").value = button.dataset.parcelPrompt;
    $("parcelAiPrompt").focus();
  });
  $("parcelAiImageInput").addEventListener("change", async event => {
    try { await prepareParcelPhoto(event.target.files?.[0]); }
    catch (error) { clearParcelPhoto(); $("parcelAiImageStatus").textContent = error.message; }
  });
  $("parcelAiImageRemove").addEventListener("click", clearParcelPhoto);
  $("parcelAiForm").addEventListener("submit", async event => {
    event.preventDefault();
    const field = selectedField();
    const prompt = $("parcelAiPrompt").value.trim();
    if (!field || !prompt) return;
    if (!selectedPhoto && window.ekinvyaDay?.ask(prompt, field.id, true)) { $("parcelAiPrompt").value = ""; return; }
    const button = $("parcelAiSendButton");
    button.disabled = true;
    appendAiMessage("user", prompt);
    const pending = appendAiMessage("assistant", "Gemini yanıt hazırlıyor…", true);
    try {
      const client = window.ekinvyaSupabaseClient;
      if (!client) throw new Error("Ekinvya oturum bağlantısı bulunamadı.");
      const { data: { session }, error } = await client.auth.getSession();
      if (error || !session?.access_token) throw new Error("Oturum süresi dolmuş. Yeniden giriş yap.");
      const message = { role: "user", content: prompt };
      const { response, result } = await fetchAiWithTimeout("/api/ai-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + session.access_token },
        body: JSON.stringify({ messages: [...aiMessages.slice(-6), message], context: parcelAiContext(field), image: selectedPhoto ? { mimeType: selectedPhoto.mimeType, data: selectedPhoto.data } : null })
      });
      if (!response.ok) throw new Error(result.error || "Gemini yanıtı alınamadı.");
      const answer = String(result.answer || "").trim();
      if (!answer) throw new Error("Gemini boş yanıt verdi.");
      const modelName = `Gemini ${String(result.model || "flash").replace(/^gemini-/i, "").replace(/-/g, " ").split(/\s+/).filter(Boolean).map(part => part[0].toUpperCase() + part.slice(1)).join(" ")}`;
      setText("parcelAiModelBadge", modelName);
      pending.remove();
      appendAiMessage("assistant", answer);
      aiMessages.push(message, { role: "assistant", content: answer });
      $("parcelAiPrompt").value = "";
      clearParcelPhoto();
    } catch (error) {
      pending.remove();
      appendAiMessage("assistant", error.message || "Gemini yanıtı alınamadı.");
    } finally { button.disabled = false; }
  });

  async function runSatelliteAnalysis() {
    const field = selectedField();
    if (!field?.geometry) return;
    const button = $("parcelRunNdviButton");
    button.disabled = true;
    const original = button.textContent;
    button.textContent = "Uydu verisi aranıyor…";
    setText("parcelNdviStatus", "Copernicus Sentinel-2 L2A’da son 6 ayın 10 günlük bulutsuz dönemleri analiz ediliyor…");
    try {
      const now = new Date();
      const fromDate = new Date(now);
      fromDate.setMonth(fromDate.getMonth() - 6);
      const from = localDate(fromDate);
      const to = localDate(now);
      const client = window.ekinvyaSupabaseClient;
      const { data: { session }, error } = await client.auth.getSession();
      if (error || !session?.access_token) throw new Error("Uydu analizi için Ekinvya hesabına yeniden giriş yap.");
      const response = await fetch("/api/ndvi", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + session.access_token },
        body: JSON.stringify({ geometry: field.geometry, from, to })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Sentinel-2 ölçümleri alınamadı.");
      const observations = Array.isArray(result.observations) ? result.observations : [];
      if (!observations.length) {
        setText("parcelNdviStatus", "Bu dönem için geçerli, bulutsuz Sentinel-2 ölçümü bulunamadı. Farklı bir zamanda yeniden dene.");
        return;
      }
      const fields = getFields();
      const target = fields.find(item => String(item.id) === String(field.id));
      target.ndviHistory = [{ queriedAt: new Date().toISOString(), from, to, source: "Sentinel-2 L2A", observations }, ...(target.ndviHistory || [])].slice(0, 20);
      if (!window.ekinvyaSetFields(fields)) throw new Error("Uydu sonuçları bulut kaydına yazılamadı.");
      await window.ekinvyaCloud?.flush?.();
      selectedObservationKey = "";
      renderParcelDetail();
      const latest = observations.at(-1);
      setText("parcelNdviStatus", observations.length + " gerçek, bulut dışı 10 günlük gözlem kaydedildi · Son NDVI " + fmt(latest.indices?.NDVI?.mean ?? latest.mean, 3) + " · " + dateLabel(latest.from));
      window.ekinvyaFieldMap?.renderDetailMap("parcelDetailMap", target);
      window.ekinvyaFieldMap?.renderDetailMap("parcelIndexMap", target);
      renderSelectedIndex(target, activeObservation(target));
    } catch (error) {
      setText("parcelNdviStatus", error.message || "Uydu analizi tamamlanamadı.");
    } finally { button.disabled = false; button.textContent = original; }
  }
  $("parcelRunNdviButton").addEventListener("click", runSatelliteAnalysis);

  function openParcelDetail(parcelOrId) {
    const field = parcelOrId && typeof parcelOrId === "object"
      ? parcelOrId
      : getFields().find(item => String(item.id) === String(parcelOrId));
    if (!field) return;
    window.ekinvyaSelectedParcelData = field;
    window.ekinvyaSelectedParcelId = String(field.id);
    selectedIndex = "NDVI";
    selectedObservationKey = "";
    $("parcelAiAnswer").replaceChildren();
    aiMessages.length = 0;
    setParcelTab("all");
    window.showView?.("parcelDetail");
  }
  window.openParcelDetail = openParcelDetail;
  window.ekinvyaRenderParcelDetail = renderParcelDetail;
  window.ekinvyaLoadParcelWeather = loadParcelWeather;

  $("parcelBackButton").addEventListener("click", () => window.showView?.("fields"));
  $("parcelEditButton").addEventListener("click", () => {
    const field = selectedField();
    if (field) window.openFieldDialog?.(String(field.id), true);
  });
  $("parcelBoundaryEditButton").addEventListener("click", () => {
    const field = selectedField();
    if (field && !window.ekinvyaOpenTarlaHaritaStudyosu?.({ mode: "edit", fieldId: field.id })) {
      window.openFieldDialog?.(String(field.id));
    }
  });
  document.querySelectorAll("[data-parcel-tab]").forEach(button => button.addEventListener("click", () => setParcelTab(button.dataset.parcelTab)));
  document.querySelectorAll("[data-parcel-index]").forEach(button => button.addEventListener("click", () => {
    selectedIndex = button.dataset.parcelIndex;
    renderSelectedIndex(selectedField(), activeObservation(selectedField()));
  }));
  $("parcelNdviHistory").addEventListener("click", event => {
    const button = event.target.closest("[data-history-key]");
    if (!button) return;
    selectedObservationKey = button.dataset.historyKey;
    renderParcelDetail();
  });
  document.querySelector(".parcel-detail-quicklinks").addEventListener("click", event => {
    const button = event.target.closest("[data-parcel-action]");
    if (!button) return;
    const field = selectedField();
    if (button.dataset.parcelAction === "cost" && field) window.ekinvyaOpenFarmCostDialog?.(field.id);
    else if (button.dataset.parcelAction === "npk" && field) window.useFieldForNpk?.(field.id);
    else if (button.dataset.parcelAction === "weather") setParcelTab("weather");
    else if (button.dataset.parcelAction === "ai") setParcelTab("ai");
  });
})();
