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
    const resize = window.setTimeout(() => map.invalidateSize(), 120);
    return () => {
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
      <label className="absolute right-3 top-3 z-[1000]">
        <span className="sr-only">Harita görünümü</span>
        <select value={mapMode} onChange={event => onMapModeChange(event.target.value)} aria-label="Harita görünümü"
          className="max-w-[190px] rounded-xl border border-white/80 bg-white/95 px-3 py-2 text-xs font-bold text-slate-800 shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-emerald-600">
          <option value="combined">Harita &amp; Canlılık</option>
          <option value="satellite">Sadece Uydu</option>
          <option value="index">Sadece Canlılık</option>
        </select>
      </label>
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
  }, [String(parcel.id), geometryKey, selectedIndex, selectedRecordKey]);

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
  const activeValue = observationIndexValue(selectedObservation, selectedIndex);
  const activeNdvi = observationIndexValue(selectedObservation, "NDVI");
  const activeDistribution = selectedIndex === "NDVI" ? selectedObservation?.distribution : null;
  const distributionTotal = Number(activeDistribution?.sampleCount || selectedObservation?.sampleCount) || 0;
  const expectedNdviPixels = area > 0 ? area * 10 : null;
  const pixelCoveragePercent = expectedNdviPixels ? Math.min(100, distributionTotal / expectedNdviPixels * 100) : null;
  const distributionReliable = distributionTotal >= 20 && pixelCoveragePercent != null && pixelCoveragePercent >= 50;
  const distributionPercent = key => distributionReliable
    ? Math.max(0, Math.min(100, Number(activeDistribution?.[key] || 0) / distributionTotal * 100))
    : null;
  const sparsePercent = distributionPercent("low");
  const developingPercent = distributionPercent("developing");
  const densePercent = distributionPercent("dense");
  const denseDecare = densePercent == null ? null : area * densePercent / 100;
  const developingDecare = developingPercent == null ? null : area * developingPercent / 100;
  const sparseDecare = sparsePercent == null ? null : area * sparsePercent / 100;
  const scoreProgress = activeValue == null ? 0 : selectedIndex === "NDVI"
    ? Math.max(0, Math.min(100, (activeValue + 1) / 2 * 100))
    : Math.max(0, Math.min(100, (activeValue - indexMeta[selectedIndex].min) / (indexMeta[selectedIndex].max - indexMeta[selectedIndex].min) * 100));
  const ringColor = selectedIndex === "NDVI" && activeValue != null
    ? activeValue < 0.3 ? "#dc4b42" : activeValue < 0.55 ? "#d99a22" : "#12804a"
    : "#12804a";
  const activeObservationPosition = recentSatelliteObservations.findIndex(item => `${String(item.from).slice(0, 10)}|${String(item.to || item.from).slice(0, 10)}` === selectedRecordKey);
  const previousObservation = activeObservationPosition >= 0 ? recentSatelliteObservations[activeObservationPosition + 1] : null;
  const previousValue = observationIndexValue(previousObservation, selectedIndex);
  const changePercent = activeValue != null && previousValue != null && previousValue !== 0
    && (selectedIndex !== "NDVI" || distributionReliable)
    ? (activeValue - previousValue) / Math.abs(previousValue) * 100
    : null;
  const validPixels = Number(selectedObservation?.indices?.[selectedIndex]?.sampleCount ?? selectedObservation?.sampleCount) || 0;
  const noDataPixels = Number(selectedObservation?.noDataCount);
  const maskedPercent = Number.isFinite(noDataPixels) && validPixels + noDataPixels > 0
    ? noDataPixels / (validPixels + noDataPixels) * 100
    : null;
  const plantingDate = parcel.plantingDate || parcel.planting_date || "";
  const plantingDays = plantingDate ? Math.floor((Date.now() - new Date(`${String(plantingDate).slice(0, 10)}T00:00:00`).getTime()) / 86_400_000) : null;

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

        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 xl:col-span-2" aria-labelledby="parcelBoundaryTitle">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"><Sprout className="h-5 w-5" aria-hidden="true" /></span>
              <div className="min-w-0"><p className="text-[10px] font-extrabold tracking-[0.15em] text-emerald-700">PARSEL SAĞLIĞI · GERÇEK UYDU VERİSİ</p><h2 id="parcelBoundaryTitle" className="mt-1 text-lg font-extrabold text-slate-900 sm:text-xl">{indexMeta[selectedIndex].title}</h2><p className="mt-1 truncate text-xs text-slate-500">{parcel.name || "Parsel"} · {crop || "Ürün belirtilmedi"} · Sentinel‑2 ({indexMeta[selectedIndex].resolution})</p></div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[10px] font-bold text-emerald-800">● Sentinel‑2</span>
              <button type="button" onClick={() => setAnalysisRevision(value => value + 1)} disabled={!geometry || analysisState.loading}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50" aria-label="Uydu gözlemlerini yenile">
                <RefreshCw className={`h-3.5 w-3.5 ${analysisState.loading ? "animate-spin" : ""}`} aria-hidden="true" /> Yenile
              </button>
              <button type="button" onClick={editBoundary} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Sınırı düzenle</button>
            </div>
          </div>

          <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Sentinel-2 spektral indeksi">
            {Object.entries(indexMeta).map(([index, descriptor]) => <button key={index} type="button" onClick={() => setSelectedIndex(index)} aria-pressed={selectedIndex === index}
              className={`min-h-10 shrink-0 rounded-xl border px-3 py-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${selectedIndex === index ? "border-emerald-400 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-white text-slate-600 hover:border-emerald-200 hover:bg-emerald-50/50"}`}>
              {descriptor.tab}
            </button>)}
          </div>

          <div className="mt-2">
            <SentinelParcelMap parcelId={parcel.id} geometry={geometry} center={center} rasterUrl={rasterState.url} mapMode={mapMode} onMapModeChange={setMapMode} />
            <div className="mt-2 flex items-center gap-2 px-1" aria-label={`${selectedIndex} renk ölçeği`}>
              <span className="text-[9px] font-semibold text-slate-500">{indexMeta[selectedIndex].min.toFixed(1)}</span>
              <span className="h-2 flex-1 rounded-full" style={{ background: `linear-gradient(90deg,${indexMeta[selectedIndex].colors.join(",")})` }} />
              <span className="text-[9px] font-semibold text-slate-500">{indexMeta[selectedIndex].max.toFixed(1)}</span>
              <span className="ml-1 text-[9px] font-bold text-slate-600">{selectedIndex} renk ölçeği</span>
            </div>
            <div className="mt-2 flex min-h-6 flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500" role="status" aria-live="polite">
              <span>{rasterState.loading ? rasterState.error : rasterState.error || (rasterState.url ? `${indexMeta[selectedIndex].title} · ${selectedObservation ? `${dateLabel(selectedObservation.from)} – ${dateLabel(selectedObservation.to || selectedObservation.from)}` : ""} · gerçek Sentinel‑2 L2A rasteri` : "İndeks haritası için bulutsuz bir geçiş bekleniyor.")}</span>
              <span>{analysisState.message}</span>
            </div>
          </div>

          <div className="mt-4 grid gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-[112px_minmax(0,1fr)_minmax(150px,0.8fr)] sm:items-center sm:p-4">
            <div className="flex items-center gap-3 sm:block sm:text-center">
              <svg width="76" height="76" viewBox="0 0 88 88" className="shrink-0" role="img" aria-label={activeValue == null ? "Uydu ölçümü bekleniyor" : `${indexMeta[selectedIndex].tab} değeri ${activeValue.toFixed(3)}`}>
                <circle cx="44" cy="44" r="35" fill="none" stroke="#e2e8e4" strokeWidth="8" />
                <circle cx="44" cy="44" r="35" fill="none" stroke={ringColor} strokeWidth="8" strokeLinecap="round" strokeDasharray={`${2 * Math.PI * 35}`} strokeDashoffset={`${2 * Math.PI * 35 * (1 - scoreProgress / 100)}`} transform="rotate(-90 44 44)" />
                <text x="44" y="42" textAnchor="middle" className="fill-slate-900" fontSize="15" fontWeight="800">{activeValue == null ? "—" : activeValue.toFixed(2)}</text>
                <text x="44" y="57" textAnchor="middle" className="fill-slate-500" fontSize="8" fontWeight="700">{selectedIndex === "NDVI" ? "NDVI" : "Skala"}</text>
              </svg>
              <p className="text-[10px] font-semibold text-slate-500 sm:mt-1">{selectedIndex === "NDVI" ? "Ham değer · yüzde değildir" : indexMeta[selectedIndex].resolution}</p>
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold tracking-wider text-slate-500">{selectedIndex === "NDVI" && !distributionReliable ? "ÖRNEKLEM ORTALAMASI NDVI" : `PARSEL ORTALAMA ${selectedIndex}`}</p>
              <div className="mt-1 flex flex-wrap items-baseline gap-2"><strong className="text-3xl font-extrabold tracking-tight text-slate-900">{activeValue == null ? "—" : activeValue.toFixed(3)}</strong><span className="text-sm font-bold text-emerald-800">({selectedIndex})</span></div>
              <p className="mt-1 text-xs text-slate-500">Geçiş: {selectedObservation ? dateLabel(selectedObservation.from) : "—"} · Bulut/maske dışı: {maskedPercent == null ? "—" : `%${maskedPercent.toFixed(1)}`} · {validPixels ? `${validPixels.toLocaleString("tr-TR")} geçerli piksel` : "ölçüm yok"}</p>
              {selectedIndex === "NDVI" && <div className="mt-3">
                <div className="mb-1 flex justify-between text-[9px] font-semibold text-slate-500"><span>PARSEL ORTALAMASI</span><span>{activeValue == null ? "—" : activeValue.toFixed(2)}</span></div>
                <div className="relative h-3 rounded-full" style={{ background: "linear-gradient(90deg,#9a7151 0%,#e7c56b 34%,#a8d68c 67%,#13733d 100%)" }}>
                  {activeValue != null && <span className="absolute -top-6 h-7 -translate-x-1/2 rounded-lg bg-slate-900 px-2 py-1 text-[10px] font-bold text-white shadow" style={{ left: `${Math.max(0, Math.min(100, (activeValue + 0.2) / 1.1 * 100))}%` }}>{activeValue.toFixed(2)}<i className="absolute -bottom-1 left-1/2 h-2 w-2 -translate-x-1/2 rotate-45 bg-slate-900" /></span>}
                  {activeValue != null && <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-slate-900 shadow" style={{ left: `${Math.max(0, Math.min(100, (activeValue + 0.2) / 1.1 * 100))}%` }} />}
                </div>
                <div className="mt-1 flex justify-between text-[9px] text-slate-500"><span>Toprak / Anız</span><span>Yoğun yeşil örtü</span></div>
              </div>}
            </div>
            <div className="flex flex-wrap items-start gap-2 sm:block sm:text-right">
              {selectedIndex === "NDVI" && activeValue != null ? <span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-bold ${!distributionReliable ? "border-amber-200 bg-amber-50 text-amber-800" : activeValue < 0.3 ? "border-red-200 bg-red-50 text-red-700" : activeValue < 0.55 ? "border-amber-200 bg-amber-50 text-amber-800" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
                {!distributionReliable ? "Yetersiz uydu kapsamı" : activeValue < 0.3 ? "Düşük NDVI göstergesi" : activeValue < 0.55 ? "Orta NDVI göstergesi" : "Yüksek NDVI göstergesi"}
              </span> : <span className="inline-flex rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-bold text-slate-600">{activeValue == null ? "Ölçüm bekleniyor" : "Spektral gösterge"}</span>}
              <p className={`mt-1 text-xs font-extrabold ${changePercent == null ? "text-slate-500" : changePercent >= 0 ? "text-emerald-700" : "text-amber-700"}`}>
                {changePercent == null ? "Önceki geçişle karşılaştırma yok" : `${changePercent >= 0 ? "↗ +" : "↘ "}%${Math.abs(changePercent).toFixed(1)} · Önceki geçişe göre`}
              </p>
            </div>
          </div>

          {selectedIndex === "NDVI" && activeValue != null && !distributionReliable && <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950" role="status">
            <strong>Bu gözlem parsel geneli için yeterli değil.</strong> {distributionTotal.toLocaleString("tr-TR")} geçerli piksel bulundu{pixelCoveragePercent == null ? "." : `; 10 m piksel alanına göre yaklaşık %${pixelCoveragePercent.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} kapsam sağlıyor.`} Bu nedenle parsel geneli sınıf dağılımı ve dekara çevrilmiş alan gösterilmiyor. Daha fazla geçerli piksel içeren bulutsuz bir geçiş bekleyin.
          </div>}
          {selectedIndex === "NDVI" && activeDistribution && distributionReliable && <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-sm font-extrabold text-slate-900">Parsel Durum Haritası</h3><p className="text-[10px] text-slate-500">{distributionTotal.toLocaleString("tr-TR")} geçerli piksel · 10 m · yaklaşık %{pixelCoveragePercent.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} kapsam</p></div>
            <div className="mt-3 flex h-4 overflow-hidden rounded-full bg-slate-100" aria-label="NDVI sınıflarına göre geçerli piksel dağılımı">
              <span className="bg-emerald-700" style={{ width: `${densePercent || 0}%` }} title={`Gür yeşil %${(densePercent || 0).toFixed(1)}`} />
              <span className="bg-lime-300" style={{ width: `${developingPercent || 0}%` }} title={`Gelişen %${(developingPercent || 0).toFixed(1)}`} />
              <span className="bg-amber-700" style={{ width: `${sparsePercent || 0}%` }} title={`Zayıf / seyrek %${(sparsePercent || 0).toFixed(1)}`} />
            </div>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {[
                { title: "Gür Yeşil", percent: densePercent, decare: denseDecare, dot: "bg-emerald-700" },
                { title: "Gelişen", percent: developingPercent, decare: developingDecare, dot: "bg-lime-400" },
                { title: "Zayıf / Seyrek", percent: sparsePercent, decare: sparseDecare, dot: "bg-amber-700" },
              ].map(item => <div key={item.title} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600"><i className={`h-2 w-2 rounded-full ${item.dot}`} />{item.title}</p>
                <strong className="mt-1 block text-lg font-extrabold text-slate-900">{item.percent == null ? "—" : `%${item.percent.toFixed(1)}`}</strong>
                <span className="text-[10px] text-slate-500">{item.decare == null ? "—" : `${item.decare.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} da · yaklaşık`}</span>
              </div>)}
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500">Piksel sınıfları Sentinel Hub histogramı NDVI &lt; 0,2 / 0,2–0,5 / ≥ 0,5 eşiklerinden hesaplanır. Dekar karşılığı piksel oranıyla yaklaşıklaştırılmıştır; kadastro alanı veya verim ölçümü değildir.</p>
          </div>}
          {selectedIndex !== "NDVI" && <p className="mt-3 rounded-xl bg-slate-50 p-3 text-[11px] leading-relaxed text-slate-600">{selectedIndex === "NDRE" ? "NDRE klorofile duyarlı bir spektral göstergedir; azot miktarını doğrudan ölçmez. Kaynak bantlar 20 m çözünürlüktedir." : `${selectedIndex} spektral indeksi tek başına toprak nemi, hastalık veya verim teşhisi değildir. Gösterilen kaynak çözünürlük: ${indexMeta[selectedIndex].resolution}.`}</p>}

          {selectedIndex === "NDVI" && distributionReliable && plantingDays != null && plantingDays >= 0 && plantingDays < 35 && activeNdvi != null && activeNdvi < 0.35 && <div className="mt-3 rounded-xl border border-sky-300 bg-sky-50/70 p-3 text-xs leading-relaxed text-sky-950">Erken dönem — örtü henüz oluşuyor: Ekimden {plantingDays} gün geçti; bitkiler küçük olduğu için canlılık skoru düşük çıkabilir. Çıkış durumunu görmek için “Erken Çıkış (SAVI)” sekmesine bakın.</div>}
          {selectedIndex === "NDVI" && sparsePercent != null && sparsePercent > 60 && <div className="mt-2 rounded-xl border border-sky-300 bg-sky-50/70 p-3 text-xs leading-relaxed text-sky-950">Sorun parselin geneline yayılmış: Parselin %{sparsePercent.toFixed(1)}'i zayıf bölgede. Sorun tek bir noktada değil tarlanın bütününde ortak olabileceğinden parsel geneli saha kontrolü gerekir.</div>}

          <div className="mt-5">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-sm font-extrabold text-slate-900">Bulutsuz Uydu Gözlem Geçmişi</h3><span className="text-[10px] text-slate-500">Son 6 ay · en fazla 12 geçerli 10 günlük gözlem penceresi</span></div>
            {recentSatelliteObservations.length ? <div className="flex snap-x gap-2 overflow-x-auto pb-2" aria-label="Bulutsuz Sentinel-2 gözlem geçmişi">
              {recentSatelliteObservations.slice(0, 12).map((record, position) => {
                const key = `${String(record.from).slice(0, 10)}|${String(record.to || record.from).slice(0, 10)}`;
                const value = observationIndexValue(record, selectedIndex);
                const height = value == null ? 0 : Math.max(7, Math.min(100, (value - indexMeta[selectedIndex].min) / (indexMeta[selectedIndex].max - indexMeta[selectedIndex].min) * 100));
                const selected = key === selectedRecordKey;
                return <button key={key} type="button" onClick={() => setSelectedObservationKey(key)} aria-pressed={selected} aria-label={`${position === 0 ? "Son gözlem" : `${12 - position}. gözlem`}, ${dateLabel(record.from)}, ${selectedIndex} ${value == null ? "ölçümü yok" : value.toFixed(3)}`}
                  className={`flex min-h-32 min-w-[88px] snap-start flex-col items-center justify-between rounded-xl border p-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 ${selected ? "border-emerald-500 bg-emerald-50/60" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
                  <span className="text-[9px] font-extrabold text-slate-600">{position === 0 ? "Son Gözlem" : `${12 - position}. Gözlem`}</span>
                  <span className="text-[9px] text-slate-500">{dateLabel(record.from)}</span>
                  <span className="flex h-8 w-4 items-end overflow-hidden rounded-full bg-slate-100"><i className="w-full rounded-full bg-gradient-to-t from-amber-700 via-lime-400 to-emerald-700" style={{ height: `${height}%` }} /></span>
                  <strong className="text-xs font-extrabold text-slate-800">{value == null ? "—" : value.toFixed(2)}</strong>
                </button>;
              })}
            </div> : <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600" role="status">{analysisState.loading ? "Bulutsuz geçişler sorgulanıyor…" : "Henüz gerçek Sentinel‑2 ölçümü yok. Sınır ve Copernicus bağlantısı doğrulandığında son altı ay otomatik sorgulanır."}</div>}
          </div>
        </section>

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
