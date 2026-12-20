import SatellitePanel from "./SatellitePanel.jsx";
import { makeSeries } from "../satellite-observations.js";
import React, { useEffect, useMemo, useRef, useState } from "react";
import GeminiAiChat from "./GeminiAiChat.jsx";
import {
  ArrowLeft, Calendar, ChevronRight, CloudSun, Droplets, Layers,
  MapPin, Plus, RefreshCw, Satellite, Sprout, Trash2, Wallet,
} from "lucide-react";

const cropIcon = crop => ({ Buğday: "🌾", Arpa: "🌿", Kanola: "🌼", Ayçiçeği: "🌻", Mısır: "🌽" })[crop] || "🌱";
const money = value => `${(Number(value) || 0).toLocaleString("tr-TR", { maximumFractionDigits: 0 })} ₺`;
const dateLabel = value => {
  if (!value) return "Belirtilmedi";
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium" }).format(date);
};

const indexMeta = {
  NDVI: { title: "Bitki Canlılığı (NDVI)", tab: "Canlılık (NDVI)", min: -0.2, max: 0.9, resolution: "10 m", colors: ["#8b5331", "#e2c268", "#aec76c", "#27844c"] },
  NDWI: { title: "Su Göstergesi (NDWI)", tab: "Su Stresi (NDWI)", min: -0.8, max: 0.6, resolution: "10 m", colors: ["#9c7343", "#d7cf8f", "#77bbc2", "#1e68a3"] },
  NDRE: { title: "Klorofil Duyarlılığı (NDRE)", tab: "Azot (NDRE)", min: -0.2, max: 0.7, resolution: "20 m kaynak bant", colors: ["#81563e", "#dbbc6c", "#94be73", "#217446"] },
  SAVI: { title: "Erken Çıkış (SAVI)", tab: "Erken Çıkış (SAVI)", min: -0.2, max: 1.2, resolution: "10 m", colors: ["#8b5331", "#e2c268", "#aec76c", "#27844c"] },
  BSI: { title: "Çıplak Toprak (BSI)", tab: "Çıplak Toprak (BSI)", min: -0.5, max: 0.5, resolution: "20 m kaynak bant", colors: ["#2c8272", "#c2cc97", "#b88b54", "#8b4d30"] },
};

function parcelGeometry(parcel = {}) {
  let geometry = parcel.geometry || parcel.geojson || parcel.boundary || null;
  if (typeof geometry === "string") {
    try { geometry = JSON.parse(geometry); } catch { geometry = null; }
  }
  if (geometry?.type === "Feature") geometry = geometry.geometry;
  if (["Polygon", "MultiPolygon"].includes(geometry?.type)) return geometry;
  const points = parcel.coordinates;
  if (!Array.isArray(points) || points.length < 3 || !Array.isArray(points[0])) return null;
  const ring = points.map(point => [Number(point[1]), Number(point[0])])
    .filter(point => Number.isFinite(point[0]) && Number.isFinite(point[1]));
  if (ring.length < 3) return null;
  if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) ring.push([...ring[0]]);
  return { type: "Polygon", coordinates: [ring] };
}

function geometryBounds(geometry) {
  const polygons = geometry?.type === "Polygon" ? [geometry.coordinates] : geometry?.type === "MultiPolygon" ? geometry.coordinates : [];
  const points = polygons.flat(2).filter(point => Array.isArray(point) && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])));
  if (!points.length) return null;
  const lngs = points.map(point => Number(point[0]));
  const lats = points.map(point => Number(point[1]));
  return [[Math.min(...lats), Math.min(...lngs)], [Math.max(...lats), Math.max(...lngs)]];
}

function flattenSatelliteHistory(history) {
  let batches = history;
  if (typeof batches === "string") {
    try { batches = JSON.parse(batches); } catch { batches = []; }
  }
  if (!Array.isArray(batches)) return [];
  const records = new Map();
  batches.flatMap(batch => Array.isArray(batch?.observations)
    ? batch.observations.map(observation => ({ ...observation, source: batch.source || "Sentinel-2 L2A" }))
    : []).forEach(record => {
      if (record?.from) records.set(`${String(record.from).slice(0, 10)}|${String(record.to || record.from).slice(0, 10)}`, record);
    });
  return [...records.values()].sort((a, b) => String(b.from).localeCompare(String(a.from)));
}

function mergeSatelliteObservations(current, incoming) {
  const records = new Map((current || []).map(item => [`${String(item.from).slice(0, 10)}|${String(item.to || item.from).slice(0, 10)}`, item]));
  (incoming || []).forEach(item => records.set(`${String(item.from).slice(0, 10)}|${String(item.to || item.from).slice(0, 10)}`, item));
  return [...records.values()].sort((a, b) => String(b.from).localeCompare(String(a.from)));
}

function observationIndexValue(observation, index) {
  const value = observation?.indices?.[index]?.mean ?? (index === "NDVI" ? observation?.mean : undefined);
  return value == null || !Number.isFinite(Number(value)) ? null : Number(value);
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

function SentinelParcelMap({ parcelId, geometry, center, rasterUrl, mapMode, onMapModeChange }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const geometryKey = geometry ? JSON.stringify(geometry) : "";
  const centerLat = Number(center?.lat);
  const centerLng = Number(center?.lng);

  useEffect(() => {
    const L = window.L;
    const container = containerRef.current;
    if (!L || !container) return undefined;
    const map = L.map(container, { zoomControl: true, scrollWheelZoom: true, maxZoom: 22, preferCanvas: true })
      .setView(Number.isFinite(centerLat) && Number.isFinite(centerLng) ? [centerLat, centerLng] : [40.98, 27.51], Number.isFinite(centerLat) ? 15 : 9);
    const imagery = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 19, maxZoom: 22,
      attribution: 'Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    }).addTo(map);
    const labels = L.tileLayer("https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
      maxNativeZoom: 19, maxZoom: 22, opacity: 0.95,
      attribution: "Labels &copy; Esri",
    }).addTo(map);
    const boundary = L.geoJSON(geometry ? { type: "Feature", properties: {}, geometry } : null, {
      style: { color: "#ffffff", weight: 3, opacity: 1, fillColor: "#10b981", fillOpacity: 0.06 },
      interactive: false,
    }).addTo(map);
    const bounds = geometryBounds(geometry);
    if (bounds && boundary.getBounds().isValid()) map.fitBounds(boundary.getBounds(), { padding: [28, 28], maxZoom: 18 });
    mapRef.current = { map, imagery, labels, boundary, indexOverlay: null, bounds };
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container);
    const resize = window.setTimeout(() => map.invalidateSize(), 120);
    return () => {
      observer.disconnect();
      window.clearTimeout(resize);
      map.remove();
      mapRef.current = null;
    };
  }, [parcelId, geometryKey, centerLat, centerLng]);

  useEffect(() => {
    const instance = mapRef.current;
    if (!instance) return;
    const { map, imagery, labels, boundary, bounds } = instance;
    const showSatellite = mapMode !== "index";
    if (showSatellite) {
      if (!map.hasLayer(imagery)) imagery.addTo(map);
      if (!map.hasLayer(labels)) labels.addTo(map);
    } else {
      if (map.hasLayer(imagery)) map.removeLayer(imagery);
      if (map.hasLayer(labels)) map.removeLayer(labels);
    }
    if (instance.indexOverlay) map.removeLayer(instance.indexOverlay);
    instance.indexOverlay = rasterUrl && mapMode !== "satellite" && bounds
      ? window.L.imageOverlay(rasterUrl, bounds, {
        opacity: mapMode === "index" ? 1 : 0.76,
        interactive: false,
        alt: "Seçili tarihte Sentinel-2 spektral indeks rasteri",
      }).addTo(map)
      : null;
    boundary.eachLayer(layer => layer.bringToFront?.());
    window.setTimeout(() => map.invalidateSize(), 50);
  }, [rasterUrl, mapMode, parcelId, geometryKey]);

  return (
    <div className="relative h-[380px] overflow-hidden rounded-2xl bg-slate-100" role="region" aria-label="Parsel uydu ve Sentinel-2 indeks haritası">
      <div ref={containerRef} className="h-full w-full" />
      {!window.L && <div className="absolute inset-0 grid place-items-center bg-slate-100 p-5 text-center text-sm text-slate-600">Uydu haritası yüklenemedi. İnternet bağlantısını kontrol et.</div>}
      {!geometry && <div className="absolute bottom-3 left-3 rounded-lg bg-white/95 px-3 py-2 text-xs font-semibold text-slate-700 shadow">Parsel sınırı kaydedilmemiş</div>}
    </div>
  );
}

export default function ParselDetay({ parcel, onBack, onDelete }) {
  const [costs, setCosts] = useState(() => window.ekinvyaGetCosts?.() || []);
  const [fieldWeather, setFieldWeather] = useState({ status: "loading", data: null });
  const [deletePromptOpen, setDeletePromptOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const geometry = useMemo(() => parcelGeometry(parcel), [parcel.geometry, parcel.geojson, parcel.boundary, parcel.coordinates]);
  const geometryKey = geometry ? JSON.stringify(geometry) : "";
  const historyInput = parcel.ndviHistory ?? parcel.ndvi_history ?? [];
  const historySignature = typeof historyInput === "string" ? historyInput : JSON.stringify(historyInput);
  const savedObservations = useMemo(() => flattenSatelliteHistory(historyInput), [String(parcel.id), historySignature]);
  const [satelliteObservations, setSatelliteObservations] = useState(savedObservations);
  const [selectedObservationKey, setSelectedObservationKey] = useState("");
  const [selectedIndex, setSelectedIndex] = useState("NDVI");
  const [rasterRevision, setRasterRevision] = useState(0);
  const [mapMode, setMapMode] = useState("combined");
  const [analysisRevision, setAnalysisRevision] = useState(0);
  const [analysisState, setAnalysisState] = useState({ loading: false, message: "" });
  const [rasterState, setRasterState] = useState({ url: "", loading: false, error: "" });
  const satelliteOwner = useRef(String(parcel.id));
  const observationSource = satelliteOwner.current === String(parcel.id) ? satelliteObservations : savedObservations;
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
  const recentSatelliteObservations = observationSource.filter(item => Date.parse(`${String(item.from || "").slice(0, 10)}T00:00:00`) >= sixMonthsAgo.getTime());
  const center = parcelCenter(parcel);
  const selectedObservation = recentSatelliteObservations.find(item => `${String(item.from).slice(0, 10)}|${String(item.to || item.from).slice(0, 10)}` === selectedObservationKey)
    || recentSatelliteObservations[0] || null;
  const selectedRecordKey = selectedObservation
    ? `${String(selectedObservation.from).slice(0, 10)}|${String(selectedObservation.to || selectedObservation.from).slice(0, 10)}`
    : "";

  useEffect(() => {
    if (satelliteOwner.current !== String(parcel.id)) {
      satelliteOwner.current = String(parcel.id);
      setSatelliteObservations(savedObservations);
      setSelectedObservationKey("");
      setSelectedIndex("NDVI");
      setRasterState({ url: "", loading: false, error: "" });
    } else {
      setSatelliteObservations(current => mergeSatelliteObservations(current, savedObservations));
    }
  }, [parcel.id, savedObservations]);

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

  useEffect(() => {
    if (!geometry || !geometryKey) {
      setAnalysisState({ loading: false, message: "Uydu analizi için kayıtlı parsel sınırı gerekli." });
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    setAnalysisState({ loading: true, message: "Son altı ayın bulutsuz Sentinel-2 gözlemleri alınıyor…" });
    const run = async () => {
      const client = window.ekinvyaSupabaseClient;
      if (!client) throw new Error("Uydu analizi için Ekinvya hesabına giriş yap.");
      const { data, error } = await client.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (error || !accessToken) throw new Error("Oturum süresi dolmuş. Yeniden giriş yap.");
      const now = new Date();
      const start = new Date(now);
      start.setMonth(start.getMonth() - 6);
      const toLocalDate = date => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
      const from = toLocalDate(start);
      const to = toLocalDate(now);
      const response = await fetch("/api/ndvi", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ geometry, from, to }),
        signal: controller.signal,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Sentinel-2 gözlemleri alınamadı.");
      if (!active) return;
      const observations = Array.isArray(result.observations) ? result.observations : [];
      if (!observations.length) {
        setAnalysisState({ loading: false, message: "Bu altı ayda geçerli, bulutsuz Sentinel-2 geçişi bulunamadı." });
        return;
      }
      setSatelliteObservations(current => mergeSatelliteObservations(current, observations));
      setSelectedObservationKey("");
      const fields = window.ekinvyaGetFields?.() || [];
      const target = fields.find(item => String(item.id) === String(parcel.id));
      if (target) {
        const batch = { queriedAt: new Date().toISOString(), from, to, source: result.source || "Sentinel-2 L2A", observations };
        const existingBatches = Array.isArray(target.ndviHistory) ? target.ndviHistory : [];
        target.ndviHistory = [batch, ...existingBatches.filter(item => `${String(item.from || "").slice(0, 10)}|${String(item.to || "").slice(0, 10)}` !== `${from}|${to}`)].slice(0, 20);
        window.ekinvyaSetFields?.(fields);
      }
      setAnalysisState({ loading: false, message: `${observations.length} gerçek, bulut dışı gözlem alındı · 10 günlük pencereler.` });
    };
    run().catch(error => {
      if (!active || error?.name === "AbortError") return;
      setAnalysisState({ loading: false, message: error.message || "Sentinel-2 analizi tamamlanamadı." });
    });
    return () => { active = false; controller.abort(); };
  }, [String(parcel.id), geometryKey, analysisRevision]);

  useEffect(() => {
    if (!geometry || !selectedObservation || !selectedRecordKey) {
      setRasterState({ url: "", loading: false, error: "" });
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    let objectUrl = "";
    setRasterState({ url: "", loading: true, error: "Seçili Sentinel-2 renk katmanı hazırlanıyor…" });
    const run = async () => {
      const client = window.ekinvyaSupabaseClient;
      if (!client) throw new Error("Uydu katmanı için Ekinvya hesabına giriş yap.");
      const { data, error } = await client.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (error || !accessToken) throw new Error("Uydu katmanı için yeniden giriş yap.");
      const from = String(selectedObservation.from).slice(0, 10);
      const to = String(selectedObservation.to || selectedObservation.from).slice(0, 10);
      const response = await fetch("/api/satellite-map", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ geometry, index: selectedIndex, from, to }),
        signal: controller.signal,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Seçili Sentinel-2 görüntüsü alınamadı.");
      if (!active || typeof result.image !== "string") return;
      const bytes = Uint8Array.from(atob(result.image), character => character.charCodeAt(0));
      objectUrl = URL.createObjectURL(new Blob([bytes], { type: result.mimeType || "image/png" }));
      setRasterState({ url: objectUrl, loading: false, error: "" });
    };
    run().catch(error => {
      if (!active || error?.name === "AbortError") return;
      setRasterState({ url: "", loading: false, error: error.message || "Uydu renk katmanı yüklenemedi." });
    });
    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [String(parcel.id), geometryKey, selectedIndex, selectedRecordKey, rasterRevision]);

  const area = Number(String(parcel.areaDecare ?? parcel.area_decare ?? parcel.area ?? 0).replace(",", ".")) || 0;
  const crop = parcel.crop || parcel.crop_type || "";
  const parcelCosts = useMemo(() => costs
    .filter(cost => String(cost.fieldId ?? cost.field_id ?? "") === String(parcel.id))
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || ""))), [costs, parcel.id]);
  const totalCost = parcelCosts.reduce((sum, cost) => sum + (Number(cost.amount) || 0), 0);
  const costPerDecare = area > 0 ? totalCost / area : 0;
  const latestObservation = recentSatelliteObservations[0] || null;
  const latestNdvi = observationIndexValue(latestObservation, "NDVI");
  const ndvi = latestNdvi == null ? Number.NaN : latestNdvi;
  const series = useMemo(() => makeSeries(recentSatelliteObservations, selectedIndex, area), [observationSource, selectedIndex, area]);
  const day = Math.max(0, series.findIndex(row => row.key === selectedRecordKey));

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
  const confirmDelete = async () => {
    if (!onDelete || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await onDelete(parcel);
    } catch (error) {
      setDeleteError(error?.message || "Parsel silinemedi. Yeniden deneyin.");
      setDeleteBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-16 text-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600">
          <ArrowLeft className="h-4 w-4" /> Parsellerime dön
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {onDelete && <button type="button" onClick={() => { setDeleteError(""); setDeletePromptOpen(true); }} className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-3.5 py-2.5 text-sm font-bold text-rose-700 hover:bg-rose-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 focus-visible:ring-offset-2">
            <Trash2 className="h-4 w-4" /> Parseli sil
          </button>}
          <button type="button" onClick={editField} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2">
            Parsel bilgilerini düzenle <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {deletePromptOpen && <section role="group" aria-labelledby="deleteParcelTitle" aria-describedby="deleteParcelDescription" className="rounded-2xl border border-rose-200 bg-rose-50 p-4 sm:p-5">
        <h2 id="deleteParcelTitle" className="font-bold text-rose-900">“{parcel.name || "Parsel"}” silinsin mi?</h2>
        <p id="deleteParcelDescription" className="mt-1 text-sm text-rose-800">Parsel ve bu parsele bağlı gider, sezon işlemleri ve uydu geçmişi hesabınızdan kaldırılır. Bu işlem geri alınamaz.</p>
        {deleteError && <p role="alert" className="mt-3 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-rose-800">{deleteError}</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={deleteBusy} onClick={() => setDeletePromptOpen(false)} className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 disabled:opacity-60">Vazgeç</button>
          <button type="button" disabled={deleteBusy} onClick={confirmDelete} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-700 px-4 py-2 text-sm font-bold text-white hover:bg-rose-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 disabled:cursor-wait disabled:opacity-70">
            {deleteBusy ? <><RefreshCw className="h-4 w-4 animate-spin" /> Buluttan siliniyor…</> : <><Trash2 className="h-4 w-4" /> Evet, parseli sil</>}
          </button>
        </div>
      </section>}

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

        <SatellitePanel parcel={parcel} area={area} crop={crop} series={series} day={day}
          selectPeriod={setSelectedObservationKey} index={selectedIndex} meta={indexMeta[selectedIndex]}
          selectIndex={setSelectedIndex} mode={mapMode} setMode={setMapMode} raster={rasterState}
          analysis={analysisState} refresh={() => setAnalysisRevision(value => value + 1)}
          retry={() => setRasterRevision(value => value + 1)} editBoundary={editBoundary} geometry={geometry}>
          <SentinelParcelMap parcelId={parcel.id} geometry={geometry} center={center} rasterUrl={rasterState.url} mapMode={mapMode} onMapModeChange={setMapMode}/>
        </SatellitePanel>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="parcelSatelliteTitle">
          <div className="flex items-start justify-between gap-3"><div><p className="text-[11px] font-bold tracking-wider text-sky-700">UYDU VE HAVA</p><h2 id="parcelSatelliteTitle" className="mt-1 text-lg font-extrabold text-slate-900">Saha gözlemleri</h2></div><Satellite className="h-5 w-5 text-emerald-700" /></div>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <DetailFact icon={<Satellite className="h-4 w-4" />} label="Son gerçek NDVI" value={Number.isFinite(ndvi) ? `${ndvi.toFixed(3)} · ${dateLabel(latestObservation?.from)}` : "Ölçüm yok"} />
            <DetailFact icon={<CloudSun className="h-4 w-4" />} label="Parsel hava durumu" value={fieldWeather.status === "ready" ? `${weatherDescription(fieldWeather.data.current.weather_code)[0]} ${Number(fieldWeather.data.current.temperature_2m).toFixed(0)}°C · ${weatherDescription(fieldWeather.data.current.weather_code)[1]}` : fieldWeather.status === "loading" ? "Hava tahmini yükleniyor…" : "Konum veya tahmin bulunamadı"} />
          </div>
          {fieldWeather.data?.daily?.time && <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {fieldWeather.data.daily.time.map((day, index) => {
              const [icon, label] = weatherDescription(fieldWeather.data.daily.weather_code[index]);
              const dayName = index === 0 ? "Bugün" : new Intl.DateTimeFormat("tr-TR", { weekday: "short" }).format(new Date(`${day}T12:00:00`));
              return <div key={day} className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-center"><div className="text-[11px] font-bold text-slate-700">{dayName}</div><div className="my-1 text-base" aria-label={label}>{icon}</div><div className="text-xs font-bold text-slate-800">{Math.round(fieldWeather.data.daily.temperature_2m_max[index])}° / {Math.round(fieldWeather.data.daily.temperature_2m_min[index])}°</div><div className="mt-1 text-[10px] text-slate-500">Yağış %{Math.round(fieldWeather.data.daily.precipitation_probability_max[index] || 0)}</div></div>;
            })}
          </div>}
          <p className="mt-4 text-xs text-slate-500">{Number.isFinite(ndvi) ? `NDVI, ${dateLabel(latestObservation?.from)} tarihli en son kaydedilmiş Sentinel‑2 geçişinden alınmıştır.` : "NDVI değeri gösterilmesi için parsel sınırı ve gerçek Sentinel‑2 ölçümü gerekir. Tahmini değer kullanılmaz."}</p>
          <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => window.showView?.("weather")} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Hava durumunu aç</button><button type="button" onClick={() => document.getElementById("parcelAiTitle")?.scrollIntoView({ behavior: "smooth", block: "start" })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Bu parsele danış</button></div>
        </section>
      </div>
      <GeminiAiChat
        parcel={{ ...parcel, areaDecare: area, crop }}
        ndvi={Number.isFinite(ndvi) ? {
          value: ndvi,
          source: latestObservation?.source || "Sentinel-2 L2A",
          observedAt: latestObservation?.from || latestObservation?.date || latestObservation?.queriedAt || null,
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
