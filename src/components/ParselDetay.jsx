import React, { useEffect, useMemo, useState } from "react";
import GeminiAiChat from "./GeminiAiChat.jsx";
import {
  ArrowLeft, Calendar, ChevronRight, CloudSun, Droplets, Layers,
  MapPin, Plus, Satellite, Sprout, Wallet,
} from "lucide-react";

const cropIcon = crop => ({ Buğday: "🌾", Arpa: "🌿", Kanola: "🌼", Ayçiçeği: "🌻", Mısır: "🌽" })[crop] || "🌱";
const money = value => `${(Number(value) || 0).toLocaleString("tr-TR", { maximumFractionDigits: 0 })} ₺`;
const dateLabel = value => {
  if (!value) return "Belirtilmedi";
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium" }).format(date);
};

function parcelBoundaryPoints(coordinates = []) {
  if (!Array.isArray(coordinates) || coordinates.length < 3) return "";
  const points = coordinates.map(point => ({ lat: Number(point?.[0]), lng: Number(point?.[1]) }))
    .filter(point => Number.isFinite(point.lat) && Number.isFinite(point.lng));
  if (points.length < 3) return "";
  const minLat = Math.min(...points.map(point => point.lat));
  const maxLat = Math.max(...points.map(point => point.lat));
  const minLng = Math.min(...points.map(point => point.lng));
  const maxLng = Math.max(...points.map(point => point.lng));
  return points.map(point => {
    const x = 10 + ((point.lng - minLng) / (maxLng - minLng || 1)) * 80;
    const y = 90 - ((point.lat - minLat) / (maxLat - minLat || 1)) * 80;
    return `${x},${y}`;
  }).join(" ");
}

function parcelCenter(parcel) {
  if (Number.isFinite(Number(parcel?.center?.lat)) && Number.isFinite(Number(parcel?.center?.lng))) return parcel.center;
  const ring = parcel?.geometry?.type === "Polygon" ? parcel.geometry.coordinates?.[0] : [];
  const points = (ring || []).filter(point => Array.isArray(point) && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])));
  return points.length ? {
    lat: points.reduce((sum, point) => sum + Number(point[1]), 0) / points.length,
    lng: points.reduce((sum, point) => sum + Number(point[0]), 0) / points.length,
  } : null;
}

function weatherDescription(code) {
  const value = Number(code);
  if (value === 0) return ["☀️", "Açık"];
  if ([1, 2].includes(value)) return ["⛅", "Parçalı bulutlu"];
  if (value === 3) return ["☁️", "Kapalı"];
  if ([45, 48].includes(value)) return ["🌫️", "Sisli"];
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(value)) return ["🌧️", "Yağışlı"];
  if ([71, 73, 75, 77, 85, 86].includes(value)) return ["🌨️", "Karlı"];
  if ([95, 96, 99].includes(value)) return ["⛈️", "Gök gürültülü"];
  return ["🌤️", "Değişken"];
}

export default function ParselDetay({ parcel, onBack }) {
  const [costs, setCosts] = useState(() => window.ekinvyaGetCosts?.() || []);
  const [fieldWeather, setFieldWeather] = useState({ status: "loading", data: null });
  const center = parcelCenter(parcel);

  useEffect(() => {
    window.ekinvyaSelectedParcelId = String(parcel.id);
    window.ekinvyaSelectedParcelData = parcel;
    const refreshCosts = () => setCosts(window.ekinvyaGetCosts?.() || []);
    window.addEventListener("ekinvya:costs-updated", refreshCosts);
    window.addEventListener("ekinvya:fields-updated", refreshCosts);
    return () => {
      window.removeEventListener("ekinvya:costs-updated", refreshCosts);
      window.removeEventListener("ekinvya:fields-updated", refreshCosts);
    };
  }, [parcel]);

  useEffect(() => {
    if (!center) {
      setFieldWeather({ status: "no-location", data: null });
      return undefined;
    }
    const controller = new AbortController();
    setFieldWeather({ status: "loading", data: null });
    const params = new URLSearchParams({
      latitude: String(center.lat),
      longitude: String(center.lng),
      current: "temperature_2m,relative_humidity_2m,wind_speed_10m,precipitation,weather_code",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum",
      timezone: "auto",
      forecast_days: "5",
      wind_speed_unit: "kmh",
      precipitation_unit: "mm",
    });
    fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error("Hava tahmini alınamadı."); return response.json(); })
      .then(data => setFieldWeather({ status: "ready", data }))
      .catch(error => { if (error.name !== "AbortError") setFieldWeather({ status: "error", data: null }); });
    return () => controller.abort();
  }, [center?.lat, center?.lng]);

  const area = Number(String(parcel.areaDecare ?? parcel.area_decare ?? parcel.area ?? 0).replace(",", ".")) || 0;
  const crop = parcel.crop || parcel.crop_type || "";
  const parcelCosts = useMemo(() => costs
    .filter(cost => String(cost.fieldId ?? cost.field_id ?? "") === String(parcel.id))
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))), [costs, parcel.id]);
  const totalCost = parcelCosts.reduce((sum, cost) => sum + (Number(cost.amount) || 0), 0);
  const costPerDecare = area > 0 ? totalCost / area : 0;
  const geometryPoints = parcelBoundaryPoints(parcel.coordinates);
  const ndviHistory = Array.isArray(parcel.ndviHistory) ? parcel.ndviHistory : [];
  const latestObservation = ndviHistory.flatMap(batch => batch.observations || []).slice(-1)[0];
  const ndvi = Number(latestObservation?.indices?.NDVI?.mean ?? latestObservation?.mean);

  const addCost = () => {
    const openCostDialog = window.ekinvyaOpenFarmCostDialog;
    if (openCostDialog) openCostDialog(parcel.id);
    else window.showView?.("costs");
  };
  const editField = () => window.openFieldDialog?.(String(parcel.id), true);
  const editBoundary = () => {
    if (!window.ekinvyaOpenTarlaHaritaStudyosu?.({ mode: "edit", fieldId: parcel.id })) {
      window.openFieldDialog?.(String(parcel.id));
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-16 text-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600">
          <ArrowLeft className="h-4 w-4" /> Parsellerime dön
        </button>
        <button type="button" onClick={editField} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2">
          Parsel bilgilerini düzenle <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <section className="rounded-3xl border border-emerald-900/10 p-5 text-white shadow-sm sm:p-7" style={{ backgroundImage: "linear-gradient(135deg, #022c22 0%, #065f46 100%)" }}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3.5">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-2xl" aria-hidden="true">{cropIcon(crop)}</span>
            <div className="min-w-0">
              <div className="text-[11px] font-bold tracking-[0.16em] text-emerald-200">PARSEL ÜRETİM ÖZETİ</div>
              <h1 className="mt-1 break-words text-2xl font-extrabold sm:text-3xl">{parcel.name || "Parsel"}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-emerald-100">
                <MapPin className="h-4 w-4" /> {parcel.location || "Konum belirtilmedi"}
                {(parcel.ada || parcel.parsel) && <span>· Ada {parcel.ada || "—"} / Parsel {parcel.parsel || "—"}</span>}
              </p>
            </div>
          </div>
          <span className="rounded-full border border-emerald-200/30 bg-emerald-300/10 px-3 py-1.5 text-xs font-semibold text-emerald-100">
            {parcel.season ? `${parcel.season} sezonu` : "Sezon belirtilmedi"}
          </span>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-2.5 md:grid-cols-4">
          <SummaryMetric label="ÜRETİM ALANI" value={`${area.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} da`} detail={`${(area / 10).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ha`} />
          <SummaryMetric label="EKİLİ ÜRÜN" value={crop || "Ürün girilmedi"} detail={parcel.plantingDate ? `Ekim ${dateLabel(parcel.plantingDate)}` : "Ekim tarihi belirtilmedi"} />
          <SummaryMetric label="KAYITLI GİDER" value={parcelCosts.length ? money(totalCost) : "Gider yok"} detail={`${parcelCosts.length} maliyet kalemi`} />
          <SummaryMetric label="DEKAR MALİYETİ" value={parcelCosts.length && area ? money(costPerDecare) : "—"} detail="₺ / da · kayıtlı giderler" />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Parsel işlemleri">
        <QuickAction icon={<Wallet className="h-4 w-4" />} label="Bu parsele gider ekle" onClick={addCost} />
        <QuickAction icon={<MapPin className="h-4 w-4" />} label="Sınırı düzenle" onClick={editBoundary} />
        <QuickAction icon={<CloudSun className="h-4 w-4" />} label="Hava raporu" onClick={() => window.showView?.("weather")} />
        <QuickAction icon={<Satellite className="h-4 w-4" />} label="NDVI analizleri" onClick={() => window.showNdvi?.(parcel.id)} />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="parcelSeasonTitle">
          <div className="flex items-start justify-between gap-3">
            <div><p className="text-[11px] font-bold tracking-wider text-emerald-700">EKİM VE ÜRETİM</p><h2 id="parcelSeasonTitle" className="mt-1 text-lg font-extrabold text-slate-900">Bu tarlada ne ekili?</h2></div>
            <button type="button" onClick={editField} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Bilgileri düzenle</button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <DetailFact icon={<Sprout className="h-4 w-4" />} label="Ürün" value={crop || "Ürün bilgisi girilmedi"} />
            <DetailFact icon={<Calendar className="h-4 w-4" />} label="Ekim tarihi" value={dateLabel(parcel.plantingDate || parcel.planting_date)} />
            <DetailFact icon={<Layers className="h-4 w-4" />} label="Toprak" value={parcel.soilType || parcel.soil_type || "Belirtilmedi"} />
            <DetailFact icon={<Droplets className="h-4 w-4" />} label="Tarım türü" value={parcel.farmingType || parcel.farming_type || "Belirtilmedi"} />
          </div>
          {parcel.notes && <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{parcel.notes}</p>}
          {!crop && <p className="mt-4 text-xs text-slate-500">Ürün bilgisini eklediğinde burada ve parsel kartında gösterilecek.</p>}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="parcelCostsTitle">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-[11px] font-bold tracking-wider text-emerald-700">MALİYET TAKİBİ</p><h2 id="parcelCostsTitle" className="mt-1 text-lg font-extrabold text-slate-900">Bu parselin giderleri</h2></div>
            <button type="button" onClick={addCost} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800"><Plus className="h-3.5 w-3.5" /> Gider ekle</button>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="rounded-xl bg-emerald-50 px-3.5 py-2 text-sm font-bold text-emerald-800">Toplam · {money(totalCost)}</span>
            <span className="rounded-xl bg-slate-100 px-3.5 py-2 text-sm font-semibold text-slate-700">Dekara · {parcelCosts.length && area ? money(costPerDecare) : "—"} / da</span>
            <span className="rounded-xl bg-slate-100 px-3.5 py-2 text-sm font-semibold text-slate-700">{parcelCosts.length} kalem</span>
          </div>
          {parcelCosts.length ? (
            <ul className="mt-3 divide-y divide-slate-100">
              {parcelCosts.slice(0, 5).map((cost, index) => (
                <li key={cost.id ?? `${cost.date}-${index}`} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0"><p className="truncate font-semibold text-slate-800">{cost.desc || cost.cat || "Gider"}</p><p className="mt-0.5 text-xs text-slate-500">{[cost.cat, dateLabel(cost.date)].filter(Boolean).join(" · ")}</p></div>
                  <strong className="shrink-0 text-slate-900">{money(cost.amount)}</strong>
                </li>
              ))}
            </ul>
          ) : <p className="mt-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">Bu parsele henüz gider kaydedilmedi. Tohum, gübre, mazot ve işçilik giderlerini eklediğinde toplam ve dekar başı maliyet burada görünür.</p>}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="parcelBoundaryTitle">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-[11px] font-bold tracking-wider text-emerald-700">KONUM VE SINIR</p><h2 id="parcelBoundaryTitle" className="mt-1 text-lg font-extrabold text-slate-900">Parsel haritası</h2><p className="mt-1 text-xs text-slate-500">{parcel.location || "Konum bilgisi belirtilmedi"}</p></div>
            <button type="button" onClick={editBoundary} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Sınırı düzenle</button>
          </div>
          <div className="mt-4 flex min-h-36 items-center justify-center overflow-hidden rounded-xl bg-slate-950 p-4">
            {geometryPoints ? <svg viewBox="0 0 100 100" className="h-28 w-full max-w-64" role="img" aria-label={`${parcel.name || "Parsel"} sınır önizlemesi`}><polygon points={geometryPoints} fill="rgba(52,211,153,.3)" stroke="#6ee7b7" strokeWidth="2.5" /></svg> : <div className="text-center text-sm text-slate-300"><MapPin className="mx-auto mb-2 h-6 w-6 text-emerald-300" />Parsel sınırı kaydedilmemiş</div>}
          </div>
          <p className="mt-3 text-xs text-slate-500">{parcel.center ? `${Number(parcel.center.lat).toFixed(5)}° N, ${Number(parcel.center.lng).toFixed(5)}° E` : geometryPoints ? "Sınır GeoJSON kaydından gösteriliyor." : "Harita stüdyosuyla sınır çizerek uydu analizini etkinleştir."}</p>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="parcelSatelliteTitle">
          <div className="flex items-start justify-between gap-3"><div><p className="text-[11px] font-bold tracking-wider text-sky-700">UYDU VE HAVA</p><h2 id="parcelSatelliteTitle" className="mt-1 text-lg font-extrabold text-slate-900">Saha gözlemleri</h2></div><Satellite className="h-5 w-5 text-emerald-700" /></div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <DetailFact icon={<Satellite className="h-4 w-4" />} label="Son gerçek NDVI" value={Number.isFinite(ndvi) ? ndvi.toFixed(3) : "Ölçüm yok"} />
            <DetailFact icon={<CloudSun className="h-4 w-4" />} label="Parsel hava durumu" value={fieldWeather.status === "ready" ? `${weatherDescription(fieldWeather.data.current.weather_code)[0]} ${Number(fieldWeather.data.current.temperature_2m).toFixed(0)}°C · ${weatherDescription(fieldWeather.data.current.weather_code)[1]}` : fieldWeather.status === "loading" ? "Hava tahmini yükleniyor…" : "Konum veya tahmin bulunamadı"} />
          </div>
          {fieldWeather.data?.daily?.time && <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {fieldWeather.data.daily.time.map((day, index) => {
              const [icon, label] = weatherDescription(fieldWeather.data.daily.weather_code[index]);
              const dayName = index === 0 ? "Bugün" : new Intl.DateTimeFormat("tr-TR", { weekday: "short" }).format(new Date(`${day}T12:00:00`));
              return <div key={day} className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-center"><div className="text-[11px] font-bold text-slate-700">{dayName}</div><div className="my-1 text-base" aria-label={label}>{icon}</div><div className="text-xs font-bold text-slate-800">{Math.round(fieldWeather.data.daily.temperature_2m_max[index])}° / {Math.round(fieldWeather.data.daily.temperature_2m_min[index])}°</div><div className="mt-1 text-[10px] text-slate-500">Yağış %{Math.round(fieldWeather.data.daily.precipitation_probability_max[index] || 0)}</div></div>;
            })}
          </div>}
          <p className="mt-4 text-xs text-slate-500">{Number.isFinite(ndvi) ? "NDVI, en son kaydedilmiş Sentinel‑2 gözleminden alınmıştır." : "NDVI değeri gösterilmesi için parsel sınırı ve gerçek Sentinel‑2 ölçümü gerekir. Tahmini değer kullanılmaz."}</p>
          <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => window.showView?.("weather")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Hava durumunu aç</button><button type="button" onClick={() => document.getElementById("parcelAiTitle")?.scrollIntoView({ behavior: "smooth", block: "start" })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Bu parsele danış</button></div>
        </section>
      </div>
      <GeminiAiChat
        parcel={{ ...parcel, areaDecare: area, crop }}
        ndvi={Number.isFinite(ndvi) ? {
          value: ndvi,
          source: ndviHistory.at(-1)?.source || "Sentinel-2 L2A",
          observedAt: latestObservation?.from || latestObservation?.date || latestObservation?.queriedAt || ndviHistory.at(-1)?.queriedAt || null,
        } : null}
        weather={fieldWeather.status === "ready" ? fieldWeather.data : null}
      />
    </div>
  );
}

function SummaryMetric({ label, value, detail }) {
  return <div className="min-w-0 rounded-2xl border border-white/10 bg-white/[0.08] p-3.5"><div className="text-[10px] font-bold tracking-wider text-emerald-100/80">{label}</div><div className="mt-1 truncate text-base font-extrabold sm:text-lg" title={value}>{value}</div><div className="mt-0.5 truncate text-[11px] text-emerald-100/80">{detail}</div></div>;
}

function QuickAction({ icon, label, onClick }) {
  return <button type="button" onClick={onClick} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:border-emerald-300 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600">{icon}{label}</button>;
}

function DetailFact({ icon, label, value }) {
  return <div className="min-w-0 rounded-xl border border-slate-100 bg-slate-50 p-3"><div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">{icon}{label}</div><div className="mt-1 break-words text-sm font-bold text-slate-900">{value}</div></div>;
}
