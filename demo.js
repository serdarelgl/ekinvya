(() => {
  const byId = id => document.getElementById(id);
  const weatherRoot = byId("demoWeather");
  if (!weatherRoot) return;

  const numberFormat = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 });
  const decimalFormat = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const money = value => `${numberFormat.format(Math.round(value))} ₺`;

  function readNumber(id) {
    const field = byId(id);
    if (!field || field.value.trim() === "") return NaN;
    return Number(field.value.replace(",", "."));
  }

  function renderEconomy() {
    const area = readNumber("demoArea");
    const yieldPerDecare = readNumber("demoYield");
    const salePrice = readNumber("demoSalePrice");
    const costs = ["demoSeedCost", "demoFertilizerCost", "demoCropCareCost", "demoOperationsCost"].map(readNumber);
    const outputs = ["demoCostPerDa", "demoSeasonCost", "demoBreakEven", "demoProfit", "demoProfitCaption", "demoMathSummary"].map(byId);
    if (outputs.some(item => !item) || !Number.isFinite(area) || area <= 0 || !Number.isFinite(yieldPerDecare) || yieldPerDecare <= 0 || !Number.isFinite(salePrice) || salePrice < 0 || costs.some(value => !Number.isFinite(value) || value < 0)) {
      byId("demoCostPerDa").textContent = "Değerleri kontrol et";
      byId("demoSeasonCost").textContent = "—";
      byId("demoBreakEven").textContent = "—";
      byId("demoProfit").textContent = "—";
      byId("demoProfitCaption").textContent = "Geçerli değerleri gir";
      byId("demoMathSummary").textContent = "Alan, verim, fiyat ve gider değerleri sıfırdan büyük olmalı.";
      return;
    }

    const costPerDecare = costs.reduce((sum, value) => sum + value, 0);
    const seasonCost = area * costPerDecare;
    const expectedYield = area * yieldPerDecare;
    const breakEven = costPerDecare / yieldPerDecare;
    const revenue = expectedYield * salePrice;
    const profit = revenue - seasonCost;
    byId("demoCostPerDa").textContent = `${money(costPerDecare)}/da`;
    byId("demoSeasonCost").textContent = money(seasonCost);
    byId("demoBreakEven").textContent = `${decimalFormat.format(breakEven)} ₺/kg`;
    byId("demoProfit").textContent = money(profit);
    byId("demoProfitCaption").textContent = `${decimalFormat.format(salePrice)} ₺/kg satış varsayımıyla`;
    byId("demoMathSummary").textContent = `Beklenen ürün: ${numberFormat.format(expectedYield)} kg · Örnek gelir: ${money(revenue)}`;
  }

  document.querySelectorAll(".demo-input-grid input, .demo-cost-list input").forEach(input => {
    input.addEventListener("input", renderEconomy);
  });
  renderEconomy();

  function weatherInfo(code, isDay = true) {
    const value = Number(code);
    if (value === 0) return { label: "Açık", icon: isDay ? "☀️" : "🌙" };
    if (value === 1) return { label: "Çoğunlukla açık", icon: "🌤️" };
    if (value === 2) return { label: "Parçalı bulutlu", icon: "⛅" };
    if (value === 3) return { label: "Kapalı", icon: "☁️" };
    if ([45, 48].includes(value)) return { label: "Sisli", icon: "🌫️" };
    if ([51, 53, 55, 56, 57].includes(value)) return { label: "Çisenti", icon: "🌦️" };
    if ([61, 63, 65, 66, 67, 80, 81, 82].includes(value)) return { label: "Yağmurlu", icon: "🌧️" };
    if ([71, 73, 75, 77, 85, 86].includes(value)) return { label: "Karlı", icon: "🌨️" };
    if ([95, 96, 99].includes(value)) return { label: "Gök gürültülü", icon: "⛈️" };
    return { label: "Değişken hava", icon: "🌤️" };
  }

  function dayName(value, index) {
    if (index === 0) return "Bugün";
    if (index === 1) return "Yarın";
    const date = new Date(`${value}T12:00:00`);
    return new Intl.DateTimeFormat("tr-TR", { weekday: "short", timeZone: "Europe/Istanbul" }).format(date);
  }

  async function loadDemoWeather() {
    const params = new URLSearchParams({
      latitude: "41.03776",
      longitude: "27.66577",
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,is_day",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum",
      timezone: "auto",
      forecast_days: "5",
      wind_speed_unit: "kmh",
      precipitation_unit: "mm"
    });
    try {
      const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!data.current || !data.daily?.time?.length) throw new Error("Eksik hava tahmini");

      const current = data.current;
      const currentInfo = weatherInfo(current.weather_code, Boolean(current.is_day));
      const daily = data.daily;
      const days = daily.time.slice(0, 5).map((date, index) => {
        const info = weatherInfo(daily.weather_code[index]);
        const max = numberFormat.format(Math.round(daily.temperature_2m_max[index]));
        const min = numberFormat.format(Math.round(daily.temperature_2m_min[index]));
        const rain = Math.round(Number(daily.precipitation_probability_max[index]) || 0);
        return `<div class="demo-weather-day"><strong>${dayName(date, index)}</strong><span aria-hidden="true">${info.icon}</span><small>${max}° / ${min}°</small><em>Yağış %${rain}</em></div>`;
      }).join("");

      weatherRoot.classList.remove("demo-weather-loading");
      weatherRoot.innerHTML = `<div class="demo-weather-current"><div class="demo-weather-temp"><span class="demo-weather-icon" aria-hidden="true">${currentInfo.icon}</span><div><strong>${Math.round(current.temperature_2m)}°C</strong><small>${currentInfo.label} · hissedilen ${Math.round(current.apparent_temperature)}°</small></div></div><div class="demo-weather-facts"><span>Rüzgâr <strong>${Math.round(current.wind_speed_10m)} km/sa</strong></span><span>Nem <strong>%${Math.round(current.relative_humidity_2m)}</strong></span><span>Yağış <strong>${Number(current.precipitation).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} mm</strong></span></div></div><div class="demo-weather-days" aria-label="Karaevli için beş günlük tahmin">${days}</div>`;
    } catch (error) {
      weatherRoot.classList.add("demo-weather-loading");
      weatherRoot.textContent = "Karaevli için hava tahmini şu an alınamadı. Örnek parsel gider ve başabaş hesabı kullanılabilir.";
      console.warn("Ekinvya örnek parsel hava tahmini alınamadı:", error);
    }
  }

  loadDemoWeather();
})();
