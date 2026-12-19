import React, { useState, useEffect, useRef } from 'react';
import {
  Search, Layers, Navigation, Undo2, Trash2,
  Check, X, Crosshair, Pentagon, HelpCircle
} from 'lucide-react';

// Küresel (Spherical) Alan (m²) ve Çevre (m) Hesaplama Fonksiyonları (Ek kütüphane gerektirmez)
function calculatePolygonMetrics(latLngs) {
  if (!latLngs || latLngs.length < 3) {
    return { areaSqm: 0, decare: 0, hectare: 0, perimeter: 0, center: latLngs?.[0] || null };
  }

  const R = 6378137; // Dünya yarıçapı (metre)
  const toRad = (deg) => (deg * Math.PI) / 180;

  // Alan hesabı (Spherical Excess / Shoelace projeksiyonu)
  let total = 0;
  for (let i = 0; i < latLngs.length; i++) {
    const p1 = latLngs[i];
    const p2 = latLngs[(i + 1) % latLngs.length];
    total += toRad(p2.lng - p1.lng) * (2 + Math.sin(toRad(p1.lat)) + Math.sin(toRad(p2.lat)));
  }
  const areaSqm = Math.abs((total * R * R) / 2);

  // Çevre hesabı (Haversine)
  let perimeter = 0;
  for (let i = 0; i < latLngs.length; i++) {
    const p1 = latLngs[i];
    const p2 = latLngs[(i + 1) % latLngs.length];
    const dLat = toRad(p2.lat - p1.lat);
    const dLng = toRad(p2.lng - p1.lng);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(p1.lat)) * Math.cos(toRad(p2.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    perimeter += 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // Merkez koordinat
  const sumLat = latLngs.reduce((acc, p) => acc + p.lat, 0);
  const sumLng = latLngs.reduce((acc, p) => acc + p.lng, 0);

  return {
    areaSqm,
    decare: +(areaSqm / 1000).toFixed(2),
    hectare: +(areaSqm / 10000).toFixed(3),
    perimeter: Math.round(perimeter),
    center: {
      lat: +(sumLat / latLngs.length).toFixed(6),
      lng: +(sumLng / latLngs.length).toFixed(6),
    },
  };
}

export default function TarlaHaritaStudyosu({
  isOpen = true,
  initialPoints = [],
  initialCenter = [40.978, 27.511], // Tekirdağ / Süleymanpaşa varsayılan merkez
  allowPointSelection = true,
  onClose,
  onConfirm,
}) {
  const mapContainerRef = useRef(null);
  const dialogRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const polygonLayerRef = useRef(null);
  const markersLayerRef = useRef(null);
  const hybridLayerRef = useRef(null);

  const [drawMode, setDrawMode] = useState('polygon'); // 'polygon' | 'point'
  const [points, setPoints] = useState(initialPoints);
  const [singlePoint, setSinglePoint] = useState(null);
  const [isHybrid, setIsHybrid] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [leafletReady, setLeafletReady] = useState(!!window.L);

  useEffect(() => {
    if (!isOpen || !dialogRef.current) return undefined;
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog.querySelector('[data-studio-close]')?.focus();
    const containFocus = (event) => {
      if (event.key !== 'Tab') return;
      const items = [...dialog.querySelectorAll('button:not([disabled]), input:not([disabled])')].filter(item => item.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    dialog.addEventListener('keydown', containFocus);
    return () => {
      dialog.removeEventListener('keydown', containFocus);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [isOpen]);

  // Leaflet CSS & JS'yi otomatik yükle (projede yüklü değilse bile sorunsuz çalışır)
  useEffect(() => {
    if (window.L) {
      setLeafletReady(true);
      return;
    }
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(css);

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.onload = () => setLeafletReady(true);
    document.body.appendChild(script);
  }, []);

  // Haritayı Başlat
  useEffect(() => {
    if (!isOpen || !leafletReady || !mapContainerRef.current || mapInstanceRef.current) return;

    const L = window.L;
    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: 14,
      maxZoom: 22,
      scrollWheelZoom: true,
      zoomControl: false,
    });

    // Sağ alt zoom kontrolü
    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // Esri Uydu Katmanı
    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { maxNativeZoom: 19, maxZoom: 22, attribution: 'Esri World Imagery' }
    ).addTo(map);

    // Hibrit Yol & Yerleşim İsimleri Katmanı
    const labelsLayer = L.tileLayer(
      'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      { maxNativeZoom: 19, maxZoom: 22 }
    ).addTo(map);
    hybridLayerRef.current = labelsLayer;

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, [isOpen, leafletReady]);

  // Harita Tıklama Olayını Mod'a Göre Dinle
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const handleMapClick = (e) => {
      const { lat, lng } = e.latlng;
      if (drawMode === 'polygon') {
        setSinglePoint(null);
        setPoints((prev) => [...prev, { lat, lng }]);
      } else {
        setPoints([]);
        setSinglePoint({ lat: +lat.toFixed(6), lng: +lng.toFixed(6) });
      }
    };

    map.on('click', handleMapClick);
    return () => map.off('click', handleMapClick);
  }, [drawMode, leafletReady]);

  // Hibrit Katman Aç/Kapat
  useEffect(() => {
    const map = mapInstanceRef.current;
    const hybrid = hybridLayerRef.current;
    if (!map || !hybrid) return;
    if (isHybrid) {
      hybrid.addTo(map);
    } else {
      map.removeLayer(hybrid);
    }
  }, [isHybrid]);

  // Çizilen Poligon ve Köşe Noktalarını Haritada Güncelle
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersGroup = markersLayerRef.current;
    if (!map || !markersGroup || !window.L) return;

    const L = window.L;
    markersGroup.clearLayers();
    if (polygonLayerRef.current) {
      map.removeLayer(polygonLayerRef.current);
      polygonLayerRef.current = null;
    }

    if (drawMode === 'polygon' && points.length > 0) {
      // Köşe noktaları
      points.forEach((pt, idx) => {
        L.circleMarker([pt.lat, pt.lng], {
          radius: 6,
          fillColor: idx === 0 ? '#10b981' : '#ffffff',
          color: '#065f46',
          weight: 2,
          fillOpacity: 1,
        }).addTo(markersGroup);
      });

      // Poligon veya Çizgi
      if (points.length >= 3) {
        polygonLayerRef.current = L.polygon(
          points.map((p) => [p.lat, p.lng]),
          {
            color: '#10b981',
            weight: 3,
            fillColor: '#10b981',
            fillOpacity: 0.28,
          }
        ).addTo(map);
      } else if (points.length === 2) {
        polygonLayerRef.current = L.polyline(
          points.map((p) => [p.lat, p.lng]),
          { color: '#10b981', weight: 3, dashArray: '6, 6' }
        ).addTo(map);
      }
    }

    if (drawMode === 'point' && singlePoint) {
      L.circleMarker([singlePoint.lat, singlePoint.lng], {
        radius: 8,
        fillColor: '#10b981',
        color: '#ffffff',
        weight: 3,
        fillOpacity: 1,
      }).addTo(markersGroup);
    }
  }, [points, singlePoint, drawMode, leafletReady]);

  // Konum Arama (Nominatim OpenStreetMap)
  const handleSearch = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim() || !mapInstanceRef.current) return;

    // Eğer kullanıcı doğrudan "40.98, 27.51" gibi koordinat girdiyse
    const coordMatch = searchQuery.match(/^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/);
    if (coordMatch) {
      const lat = parseFloat(coordMatch[1]);
      const lng = parseFloat(coordMatch[2]);
      mapInstanceRef.current.setView([lat, lng], 16);
      return;
    }

    setIsSearching(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
          searchQuery + ' Türkiye'
        )}&limit=1`
      );
      const data = await res.json();
      if (data && data[0]) {
        mapInstanceRef.current.setView([parseFloat(data[0].lat), parseFloat(data[0].lon)], 15);
      }
    } catch (err) {
      console.error('Arama hatası:', err);
    } finally {
      setIsSearching(false);
    }
  };

  // Tarayıcı GPS Konumuna Git
  const handleLocateMe = () => {
    if (!navigator.geolocation || !mapInstanceRef.current) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        mapInstanceRef.current.setView([pos.coords.latitude, pos.coords.longitude], 16);
      },
      () => alert('Konum izni alınamadı.')
    );
  };

  const isPointMode = drawMode === 'point';
  const metrics = calculatePolygonMetrics(isPointMode ? [] : points);
  const center = isPointMode ? singlePoint : metrics.center;
  const isReadyToConfirm = isPointMode ? !!singlePoint : points.length >= 3;
  const selectionHint = isPointMode
    ? 'Parselin merkezini seçmek için haritaya bir kez dokunun.'
    : 'Parsel sınırını çizmek için haritada en az 3 köşe seçin.';

  const handleConfirmSelection = () => {
    if (!isReadyToConfirm) return;
    const selection = drawMode === 'polygon'
      ? {
        type: 'polygon',
        coordinates: points.map((p) => [p.lat, p.lng]),
        areaDecare: metrics.decare,
        areaHectare: metrics.hectare,
        perimeterMeter: metrics.perimeter,
        center: metrics.center,
      }
      : {
        type: 'point',
        coordinates: [[singlePoint.lat, singlePoint.lng]],
        areaDecare: 0,
        center: singlePoint,
      };
    setIsConfirming(true);
    Promise.resolve(onConfirm?.(selection))
      .then(() => onClose?.())
      .catch((error) => {
        console.error('Parsel konumu forma aktarılamadı:', error);
        window.alert(error?.message || 'Parsel bilgileri aktarılamadı. Lütfen yeniden deneyin.');
      })
      .finally(() => setIsConfirming(false));
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 md:p-6" onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); onClose?.(); } }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="tarlaStudioTitle" className="bg-white w-full max-w-6xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Üst Modal Başlığı */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[10px] font-bold tracking-wider uppercase border border-emerald-200">
                • EKİNVYA TARLA HARİTA STÜDYOSU
              </span>
            </div>
            <h2 id="tarlaStudioTitle" className="text-lg font-bold text-slate-900 mt-1">Parsel konumu ve sınırı</h2>
            <p className="text-xs text-slate-500">
              {allowPointSelection
                ? 'İlçe arayın, sınır çizin veya bir merkez noktası seçin.'
                : 'İlçe arayın ve parsel sınırını çizin.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            data-studio-close
            aria-label="Harita stüdyosunu kapat"
            className="px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5"
          >
            <X className="w-4 h-4" /> Vazgeç
          </button>
        </div>

        {/* Ana İçerik: Sol Harita + Sağ Hesaplama Paneli */}
        <div className="studio-layout grid grid-cols-1 lg:grid-cols-12 flex-1 overflow-y-auto">
          {/* Sol Uydu Haritası Alanı */}
          <div className="lg:col-span-8 relative bg-slate-900">
            <div ref={mapContainerRef} role="application" aria-label="Uydu haritası" aria-describedby="mapSelectionHint" className="absolute inset-0 z-0" />

            {/* Üst Arama Çubuğu ve Hibrit Butonu */}
            <div className="absolute top-3 left-3 right-3 z-20 flex items-center gap-2">
              <form onSubmit={handleSearch} className="min-w-0 flex-1 flex items-center bg-white rounded-xl shadow-lg border border-slate-200 px-3 py-2">
                <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                <input
                  type="text"
                  aria-label="İl, ilçe, mahalle veya koordinat ara"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="İl, ilçe, mahalle veya koordinat ara (ör. Karaevli, Tekirdağ)..."
                  className="min-w-0 w-full text-xs text-slate-800"
                />
                {isSearching && <span className="text-[11px] text-emerald-700 font-medium">Aranıyor...</span>}
              </form>
              <button
                type="button"
                aria-pressed={isHybrid}
                onClick={() => setIsHybrid(!isHybrid)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold shadow-lg border inline-flex items-center gap-1.5 transition ${
                  isHybrid
                    ? 'bg-white text-slate-800 border-slate-200'
                    : 'bg-slate-800 text-white border-slate-700'
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-emerald-600" />
                {isHybrid ? 'Hibrit' : 'Uydu'}
              </button>
            </div>

            {/* Üst Bilgi Bandı */}
            <div id="mapSelectionHint" role="status" className="absolute top-16 left-3 right-3 w-fit max-w-[calc(100%-1.5rem)] z-20 bg-slate-900/80 backdrop-blur text-white px-3 py-1.5 rounded-lg text-xs font-medium">
              {isReadyToConfirm
                ? isPointMode ? 'Merkez seçildi. Konumu değiştirmek için yeni bir noktaya dokunun.' : 'Sınır çizildi. Yeni köşeler ekleyebilir veya ölçümü onaylayabilirsiniz.'
                : selectionHint}
            </div>
          </div>

          {/* Araçlar haritanın dışında aynı akışta kalır. */}
          <div role="group" aria-label="Harita araçları" className="studio-tools lg:col-span-8 grid grid-cols-2 sm:flex sm:flex-wrap items-stretch gap-2 p-2 bg-slate-100">
              <button
                type="button"
                aria-pressed={!isPointMode}
                onClick={() => setDrawMode('polygon')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold shadow-lg inline-flex items-center gap-1.5 transition ${
                  drawMode === 'polygon'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Pentagon className="w-3.5 h-3.5" />
                Parsel Sınırı Çiz
              </button>
              {allowPointSelection && <button
                type="button"
                aria-pressed={isPointMode}
                onClick={() => setDrawMode('point')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold shadow-lg inline-flex items-center gap-1.5 transition ${
                  drawMode === 'point'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                Tek Nokta Seç
              </button>}

              {!isPointMode && points.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setPoints((prev) => prev.slice(0, -1))}
                    className="px-3 py-2 rounded-xl bg-white/95 text-slate-700 text-xs font-semibold shadow-lg hover:bg-white inline-flex items-center gap-1"
                  >
                    <Undo2 className="w-3.5 h-3.5" /> Geri Al
                  </button>
                  <button
                    type="button"
                    onClick={() => setPoints([])}
                    className="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold shadow-lg hover:bg-rose-700 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Temizle
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleLocateMe}
                className={`${allowPointSelection ? 'col-span-2' : ''} px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-lg hover:bg-slate-800 inline-flex items-center gap-1.5`}
              >
                <Navigation className="w-3.5 h-3.5 text-emerald-400" />
                Konumum
              </button>
          </div>

          {/* Sağ Ölçüm ve Rehber Paneli */}
          <div className="lg:col-span-4 lg:col-start-9 lg:row-start-1 lg:row-span-2 p-5 bg-slate-50/70 border-l border-slate-200 flex flex-col justify-between lg:overflow-y-auto space-y-4">
            <div className="space-y-4">
              {/* Durum Etiketi */}
              <div className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-600 flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${isReadyToConfirm ? 'bg-emerald-500' : 'bg-amber-400'}`} />
                {isReadyToConfirm
                  ? drawMode === 'polygon'
                    ? `Poligon Hazır (${points.length} köşe)`
                    : 'Merkez Nokta Seçildi'
                  : 'Seçim Bekleniyor'}
              </div>

              {/* Ölçülen Alan Kartı */}
              {!isPointMode && <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  ÖLÇÜLEN ALAN
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-extrabold text-slate-900">
                    {metrics.decare > 0 ? metrics.decare : '—'}
                  </span>
                  <span className="text-sm font-semibold text-slate-500">dekar</span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-center">
                  <div>
                    <div className="text-[10px] text-slate-400 uppercase">Hektar</div>
                    <div className="text-xs font-bold text-slate-800 mt-0.5">
                      {metrics.hectare > 0 ? `${metrics.hectare} ha` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400 uppercase">Çevre</div>
                    <div className="text-xs font-bold text-slate-800 mt-0.5">
                      {metrics.perimeter > 0 ? `${metrics.perimeter} m` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400 uppercase">Köşe</div>
                    <div className="text-xs font-bold text-slate-800 mt-0.5">
                      {points.length > 0 ? points.length : '—'}
                    </div>
                  </div>
                </div>
              </div>}

              {/* Merkez Koordinat Kartı */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  MERKEZ KOORDİNAT
                </div>
                <div className="text-xs font-medium text-slate-700 mt-1.5">
                  {center ? (
                    <span className="font-mono font-semibold text-emerald-700">
                      {center.lat}, {center.lng}
                    </span>
                  ) : selectionHint}
                </div>
              </div>

              {/* Nasıl Kullanılır? */}
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-2.5">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-emerald-700" />
                  Nasıl kullanılır?
                </div>
                <ol className="space-y-2 text-[11px] text-slate-600">
                  <li className="flex items-start gap-2">
                    <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0 text-[10px]">
                      1
                    </span>
                    <span>İlçe arayın veya <strong>Konumum</strong> ile bulunduğunuz yere gidin.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0 text-[10px]">
                      2
                    </span>
                    <span>{selectionHint}</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0 text-[10px]">
                      3
                    </span>
                    <span>{isPointMode
                      ? 'Konumu onaylayın ve parsel alanını sonraki formda girin.'
                      : 'Alanı ve çevreyi kontrol edip konumu onaylayın.'}</span>
                  </li>
                </ol>
              </div>
            </div>

            {/* Alt Onay Butonu */}
            <div className="pt-2 space-y-1.5">
              <div className="text-[11px] text-center text-slate-400">
                {isReadyToConfirm
                  ? isPointMode ? 'Merkez noktası parsel formuna aktarılmaya hazır.' : 'Ölçüm parsel formuna aktarılmaya hazır.'
                  : selectionHint}
              </div>
              <button
                type="button"
                disabled={!isReadyToConfirm || isConfirming}
                aria-busy={isConfirming}
                onClick={handleConfirmSelection}
                className={`w-full py-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-2 transition ${
                  isReadyToConfirm
                    ? 'bg-emerald-700 text-white hover:bg-emerald-800 shadow-md'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                <Check className="w-4 h-4" />
                {isConfirming ? 'Aktarılıyor…' : 'Konumu Kullan'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
