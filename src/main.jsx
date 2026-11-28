import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import TarlaHaritaStudyosu from "./components/TarlaHaritaStudyosu.jsx";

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
