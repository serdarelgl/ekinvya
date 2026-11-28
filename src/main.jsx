import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import TarlaHaritaStudyosu from "./components/TarlaHaritaStudyosu.jsx";
import Parsellerim from "./components/Parsellerim.jsx";
import ParselDetay from "./components/ParselDetay.jsx";

function normalizeParcel(row = {}) {
  let geometry = row.geometry || row.geojson || row.boundary || row.polygon || null;
  if (typeof geometry === "string") {
    try { geometry = JSON.parse(geometry); } catch { geometry = null; }
  }
  if (geometry?.type === "Feature") geometry = geometry.geometry;
  if (!geometry && row.coordinates?.type) geometry = row.coordinates;
  if (!geometry && row.coordinates?.coordinates) geometry = row.coordinates;

  const ring = geometry?.type === "Polygon" ? geometry.coordinates?.[0] : null;
  const coordinates = Array.isArray(ring)
    ? ring.slice(0, ring.length > 1 && String(ring[0]) === String(ring.at(-1)) ? -1 : ring.length)
      .map(point => [Number(point[1]), Number(point[0])])
    : Array.isArray(row.coordinates) && row.coordinates.length && Array.isArray(row.coordinates[0])
      ? row.coordinates
      : [];
  const center = row.center && Number.isFinite(Number(row.center.lat)) && Number.isFinite(Number(row.center.lng))
    ? { lat: Number(row.center.lat), lng: Number(row.center.lng) }
    : Number.isFinite(Number(row.center_lat ?? row.latitude)) && Number.isFinite(Number(row.center_lng ?? row.longitude))
      ? { lat: Number(row.center_lat ?? row.latitude), lng: Number(row.center_lng ?? row.longitude) }
      : null;

  return {
    ...row,
    id: row.id ?? row.parcel_id ?? row.uuid ?? `${row.name || "parsel"}-${row.created_at || "kayit"}`,
    name: row.name || row.parcel_name || row.title || "İsimsiz parsel",
    areaDecare: row.areaDecare ?? row.area_decare ?? row.area_dekar ?? row.area ?? 0,
    area: row.area ?? row.areaDecare ?? row.area_decare ?? row.area_dekar ?? 0,
    geometry,
    coordinates,
    center,
    crop: row.crop || row.crop_type || row.product || "",
    location: row.location || row.village || row.neighborhood || row.mahalle || "",
    soilType: row.soilType || row.soil_type || "",
    farmingType: row.farmingType || row.farming_type || "",
    plantingDate: row.plantingDate || row.planting_date || row.sowing_date || "",
    season: row.season || row.season_year || "",
  };
}

function mergeParcels(primary, secondary) {
  const merged = new Map();
  [...primary, ...secondary].forEach(parcel => merged.set(String(parcel.id), parcel));
  return [...merged.values()];
}

function ParsellerimApp() {
  const [parcels, setParcels] = useState([]);
  const [selectedParcel, setSelectedParcel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dataNotice, setDataNotice] = useState("");
  const source = useRef("legacy");
  const request = useRef(0);

  const refreshForUser = useCallback(async userId => {
    const currentRequest = ++request.current;
    setLoading(true);
    try {
      const cloud = window.ekinvyaCloud;
      if (cloud?.loadForUser && !cloud.isReadyFor(userId)) await cloud.loadForUser(userId);
      if (currentRequest !== request.current) return;
      const client = window.ekinvyaSupabaseClient;
      if (!client) throw new Error("Supabase oturumu bulunamadı.");

      const { data, error } = await client.from("parcels").select("*");
      if (!error && Array.isArray(data) && data.length) {
        source.current = "table";
        setParcels(data.map(normalizeParcel));
        setDataNotice("");
      } else {
        source.current = "legacy";
        setParcels((window.ekinvyaGetFields?.() || []).map(normalizeParcel));
        setDataNotice(error?.code === "PGRST205"
          ? "Parseller, Ekinvya hesabının bulut kayıtlarından gösteriliyor."
          : "Parseller, hesabınla eşitlenen kayıtlar üzerinden gösteriliyor.");
      }
    } catch (error) {
      if (currentRequest !== request.current) return;
      source.current = "legacy";
      setParcels((window.ekinvyaGetFields?.() || []).map(normalizeParcel));
      setDataNotice("Bulut parselleri yüklenemedi; son eşitlenen kayıtlar gösteriliyor.");
      console.error("Ekinvya parselleri yüklenemedi:", error);
    } finally {
      if (currentRequest === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const client = window.ekinvyaSupabaseClient;
    let alive = true;
    const syncSession = session => {
      if (!alive) return;
      if (!session?.user?.id) {
        request.current++;
        source.current = "legacy";
        setParcels([]);
        setLoading(false);
        setDataNotice("");
        return;
      }
      void refreshForUser(session.user.id);
    };

    const authSubscription = client?.auth?.onAuthStateChange((_event, session) => {
      window.setTimeout(() => syncSession(session), 0);
    }).data?.subscription;
    client?.auth?.getSession().then(({ data }) => syncSession(data?.session)).catch(() => syncSession(null));

    const onFieldsUpdated = () => {
      const fields = (window.ekinvyaGetFields?.() || []).map(normalizeParcel);
      setParcels(current => source.current === "table" ? mergeParcels(current, fields) : fields);
    };
    const onViewChanged = event => {
      if (event.detail?.view !== "parcelDetail") setSelectedParcel(null);
    };
    window.addEventListener("ekinvya:fields-updated", onFieldsUpdated);
    window.addEventListener("ekinvya:view-changed", onViewChanged);
    return () => {
      alive = false;
      request.current++;
      authSubscription?.unsubscribe();
      window.removeEventListener("ekinvya:fields-updated", onFieldsUpdated);
      window.removeEventListener("ekinvya:view-changed", onViewChanged);
    };
  }, [refreshForUser]);

  const openCreateModal = () => {
    const opened = window.ekinvyaOpenTarlaHaritaStudyosu?.();
    if (!opened) window.openFieldDialog?.("new");
  };

  if (selectedParcel) return <ParselDetay parcel={selectedParcel} />;
  return (
    <>
      {dataNotice && <p className="mb-3 text-xs text-slate-500" role="status">{dataNotice}</p>}
      <Parsellerim
        parcels={parcels}
        loading={loading}
        onSelectParcel={parcel => setSelectedParcel(parcel)}
        onOpenCreateModal={openCreateModal}
      />
    </>
  );
}

function polygonGeometry(selection) {
  if (selection.type !== "polygon" || !Array.isArray(selection.coordinates) || selection.coordinates.length < 3) return null;
  const ring = selection.coordinates
    .filter(point => Array.isArray(point) && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])))
    .map(([lat, lng]) => [Number(lng), Number(lat)]);
  if (ring.length < 3) return null;
  const [firstLng, firstLat] = ring[0];
  const [lastLng, lastLat] = ring.at(-1);
  if (firstLng !== lastLng || firstLat !== lastLat) ring.push([firstLng, firstLat]);
  return { type: "Polygon", coordinates: [ring] };
}

function setCenterInputs(center) {
  const latitude = document.getElementById("fieldLatitude");
  const longitude = document.getElementById("fieldLongitude");
  if (latitude) latitude.value = Number.isFinite(Number(center?.lat)) ? Number(center.lat).toFixed(6) : "";
  if (longitude) longitude.value = Number.isFinite(Number(center?.lng)) ? Number(center.lng).toFixed(6) : "";
}

function TarlaHaritaStudyosuController() {
  const [context, setContext] = useState(null);

  useEffect(() => {
    window.ekinvyaOpenTarlaHaritaStudyosu = ({ mode = "new", fieldId = null } = {}) => {
      if (mode === "edit") {
        const field = (window.ekinvyaGetFields?.() || []).find(item => String(item.id) === String(fieldId));
        if (!field) return false;
        const geometry = field.geometry;
        const polygon = geometry?.type === "Polygon" ? geometry.coordinates : null;
        if (geometry && (!polygon || polygon.length !== 1 || !Array.isArray(polygon[0]))) {
          window.toast?.("Bu sınır birden fazla parçadan veya iç halkadan oluşuyor. Kayıp olmaması için mevcut sınır düzenleyiciyi açıyorum.");
          window.openFieldDialog?.(String(field.id));
          return true;
        }
        const ring = polygon?.[0] || [];
        const openRing = ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]
          ? ring.slice(0, -1)
          : ring;
        setContext({
          mode,
          fieldId: String(field.id),
          initialPoints: openRing.map(([lng, lat]) => ({ lat: Number(lat), lng: Number(lng) })),
          initialCenter: field.center ? [field.center.lat, field.center.lng] : [40.978, 27.511],
        });
        return true;
      }
      setContext({ mode: "new", fieldId: null, initialPoints: [], initialCenter: [40.978, 27.511] });
      return true;
    };
    return () => { delete window.ekinvyaOpenTarlaHaritaStudyosu; };
  }, []);

  const close = () => setContext(null);
  const confirm = async selection => {
    const center = selection.center;
    if (!center || !Number.isFinite(Number(center.lat)) || !Number.isFinite(Number(center.lng))) {
      throw new Error("Geçerli merkez koordinatları alınamadı.");
    }

    if (context.mode === "new") {
      window.showView?.("fields");
      window.openFieldDialog?.("new");
      const geometry = polygonGeometry(selection);
      if (geometry) window.ekinvyaFieldMap?.setDraftGeometry(geometry, Number(selection.areaDecare), center);
      else window.ekinvyaFieldMap?.setDraftPoint(center);
      setCenterInputs(center);
      window.toast?.(geometry
        ? "Alan, sınır ve koordinatlar parsel formuna aktarıldı. Bilgileri tamamlayıp kaydet."
        : "Konum koordinatları forma aktarıldı. Alanı parsel formunda girip kaydet.");
      return;
    }

    const geometry = polygonGeometry(selection);
    if (!geometry) throw new Error("Parsel sınırı için en az üç köşeli bir poligon çizin.");
    window.openFieldDialog?.(context.fieldId, true);
    window.ekinvyaFieldMap?.previewFieldGeometry?.(context.fieldId, geometry, Number(selection.areaDecare), center);
    setCenterInputs(center);
    const area = document.getElementById("fieldArea");
    if (area) area.value = Number(selection.areaDecare).toFixed(2);
    window.toast?.("Yeni sınır, alan ve koordinatlar parsel formuna aktarıldı. Kaydettiğinde bulutla eşitlenir.");
  };

  if (!context) return null;
  return (
    <TarlaHaritaStudyosu
      key={`${context.mode}:${context.fieldId || "new"}`}
      isOpen
      initialPoints={context.initialPoints}
      initialCenter={context.initialCenter}
      allowPointSelection={context.mode === "new"}
      onClose={close}
      onConfirm={confirm}
    />
  );
}

const root = document.getElementById("tarlaMapStudioMount");
if (root) createRoot(root).render(<TarlaHaritaStudyosuController />);

const parcelsRoot = document.getElementById("reactParsellerimRoot");
if (parcelsRoot) createRoot(parcelsRoot).render(<ParsellerimApp />);
