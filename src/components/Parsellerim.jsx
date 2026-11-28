import React, { useState, useMemo } from 'react';
import {
  Plus, Search, Sprout, Layers, MapPin, Calendar,
  ChevronRight, CheckCircle2, Droplets
} from 'lucide-react';

// Poligon koordinatlarından SVG mini önizleme path'i üretir
function generateMiniPolygonPoints(coords) {
  if (!Array.isArray(coords) || coords.length < 3) return null;
  const points = coords.map((c) => ({
    lat: Number(Array.isArray(c) ? c[0] : c?.lat),
    lng: Number(Array.isArray(c) ? c[1] : c?.lng),
  })).filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng));
  if (points.length < 3) return null;
  const lats = points.map((point) => point.lat);
  const lngs = points.map((point) => point.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);

  const latRange = maxLat - minLat || 0.001;
  const lngRange = maxLng - minLng || 0.001;

  return points
    .map((point) => {
      const lat = point.lat;
      const lng = point.lng;
      const x = 8 + ((lng - minLng) / lngRange) * 32;
      const y = 40 - ((lat - minLat) / latRange) * 32;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function hasBoundary(parcel) {
  return Boolean(parcel?.geometry?.type === 'Polygon' || parcel?.geometry?.type === 'MultiPolygon')
    || (Array.isArray(parcel?.coordinates) && parcel.coordinates.length >= 3);
}

function isActive(parcel) {
  const status = String(parcel?.status || '').toLocaleLowerCase('tr-TR');
  if (['pasif', 'inactive', 'archived', 'bekliyor'].includes(status)) return false;
  if (['aktif', 'active'].includes(status)) return true;
  const year = new Date().getFullYear();
  return [String(year), `${year}/${year + 1}`, `${year}-${year + 1}`].includes(String(parcel?.season || ''));
}

function displayPlantingDate(value) {
  if (!value) return 'Ekim tarihi girilmedi';
  const text = String(value);
  if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return text;
  const date = new Date(text.slice(0, 10) + 'T12:00:00');
  return Number.isNaN(date.getTime()) ? text : new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(date);
}

export default function Parsellerim({
  parcels = [],
  loading = false,
  onSelectParcel,
  onOpenCreateModal,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('all'); // 'all' | 'active'

  // Üst 3'lü KPI Hesaplamaları
  const stats = useMemo(() => {
    const totalCount = parcels.length;
    const activeCount = parcels.filter(isActive).length;
    const totalDecare = parcels.reduce((sum, p) => sum + Number(p.areaDecare || p.area_decare || p.area || 0), 0);
    const totalHectare = (totalDecare / 10).toFixed(2);
    const verifiedCount = parcels.filter(
      (p) => hasBoundary(p) || p.center || (Number.isFinite(Number(p.center_lat)) && Number.isFinite(Number(p.center_lng)))
    ).length;

    return {
      totalCount,
      activeCount,
      pendingCount: totalCount - activeCount,
      totalDecare: +totalDecare.toFixed(1),
      totalHectare,
      verifiedCount,
    };
  }, [parcels]);

  // Arama ve Filtreleme
  const filteredParcels = useMemo(() => {
    return parcels.filter((p) => {
      const name = (p.name || '').toLocaleLowerCase('tr-TR');
      const crop = (p.crop || '').toLocaleLowerCase('tr-TR');
      const q = searchQuery.toLocaleLowerCase('tr-TR').trim();
      const searchable = [name, crop, p.location, p.ada, p.parsel, p.season]
        .filter(Boolean).join(' ').toLocaleLowerCase('tr-TR');
      const matchesSearch = !q || searchable.includes(q);
      const matchesFilter = filterType === 'all' || isActive(p);
      return matchesSearch && matchesFilter;
    });
  }, [parcels, searchQuery, filterType]);

  return (
    <div className="max-w-6xl mx-auto pb-16 space-y-6 text-slate-800">
      {/* Üst Başlık ve + Yeni Parsel Butonu */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold tracking-wider text-emerald-700 uppercase">
            PARSEL ENVANTERİ
          </div>
          <div className="flex items-center gap-2.5 mt-0.5">
            <h1 className="text-2xl font-extrabold text-slate-900">Parsellerim</h1>
            <span className="w-6 h-6 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center justify-center">
              {stats.totalCount}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            İşletmenize kayıtlı tarlalar, aktif üretim sezonları ve uydu sınır doğrulamaları
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreateModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-sm transition"
        >
          <Plus className="w-4 h-4" />
          Yeni Parsel
        </button>
      </div>

      {/* 3'lü Özet KPI Kartları */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* 1. Toplam Parsel */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex items-start justify-between">
          <div>
            <div className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              TOPLAM PARSEL
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1.5">
              {stats.totalCount} Parsel
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {stats.activeCount} aktif • {stats.pendingCount} bekliyor
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Sprout className="w-4 h-4" />
          </div>
        </div>

        {/* 2. Üretim Alanı */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex items-start justify-between">
          <div>
            <div className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              ÜRETİM ALANI
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1.5">
              {stats.totalDecare} da
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {stats.totalHectare} ha toplam
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center">
            <Layers className="w-4 h-4" />
          </div>
        </div>

        {/* 3. Uydu & Konum */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm flex items-start justify-between">
          <div>
            <div className="text-[11px] font-bold tracking-wider text-slate-400 uppercase">
              UYDU & KONUM
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1.5">
              {stats.verifiedCount} / {stats.totalCount}
            </div>
            <div className="text-xs font-semibold text-emerald-700 mt-1">
              {stats.totalCount > 0 && stats.verifiedCount === stats.totalCount
                ? 'Tüm sınırlar doğrulandı'
                : `${stats.verifiedCount} parsel uyduya hazır`}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
            <MapPin className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Arama ve Filtre Çubuğu */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Parsel, mahalle veya ürün ara"
            placeholder="Parsel veya ürün ara..."
            className="w-full pl-10 pr-4 py-2 text-xs bg-slate-50/70 border border-slate-200/80 rounded-xl focus:outline-none focus:border-emerald-600 focus:bg-white transition"
          />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterType('all')}
            aria-pressed={filterType === 'all'}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
              filterType === 'all'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Tüm parseller
            <span className="px-1.5 py-0.5 rounded-md bg-white text-emerald-700 text-[11px] font-bold">
              {stats.totalCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setFilterType('active')}
            aria-pressed={filterType === 'active'}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
              filterType === 'active'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            Aktif sezonlar
            <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold">
              {stats.activeCount}
            </span>
          </button>
        </div>
      </div>

      {/* Parsel Kartları Grid */}
      {loading && filteredParcels.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500" role="status" aria-live="polite">
          Parseller hesabından yükleniyor…
        </div>
      ) : filteredParcels.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-12 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mx-auto">
            <MapPin className="w-6 h-6" />
          </div>
          <div className="text-sm font-bold text-slate-800">Kayıtlı parsel bulunamadı</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Yeni bir parsel ekleyip uydu haritası üzerinden sınırlarını çizerek Sentinel-2 NDVI takibini başlatabilirsiniz.
          </p>
          <button
            type="button"
            onClick={onOpenCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800"
          >
            <Plus className="w-4 h-4" /> İlk Parselini Ekle
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredParcels.map((parcel) => {
            const decare = Number(parcel.areaDecare || parcel.area_decare || parcel.area || 0);
            const hectare = (decare / 10).toFixed(2);
            const soilType = parcel.soilType || parcel.soil_type || 'Toprak belirtilmedi';
            const farmingType = parcel.farmingType || parcel.farming_type || 'Tarım türü belirtilmedi';
            const plantingDate = displayPlantingDate(parcel.plantingDate || parcel.planting_date);
            const polyPoints = generateMiniPolygonPoints(parcel.coordinates);
            const boundaryReady = hasBoundary(parcel);
            const active = isActive(parcel);

            return (
              <button
                type="button"
                key={parcel.id}
                onClick={() => onSelectParcel?.(parcel)}
                aria-label={(parcel.name || 'Parsel') + ' ayrıntılarını aç'}
                className="group w-full text-left bg-white rounded-2xl border border-slate-200/90 hover:border-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 p-4 shadow-sm hover:shadow-md transition cursor-pointer flex flex-col justify-between space-y-4"
              >
                {/* Kart Üst Kısmı: GPS Poligon Önizleme + Başlık ve Rozetler */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {/* Koyu Uydu GPS Mini Kutusu */}
                    <div className="w-12 h-12 rounded-xl bg-slate-900 border border-slate-700 relative overflow-hidden flex items-center justify-center shrink-0">
                      <svg viewBox="0 0 48 48" className="w-full h-full">
                        {polyPoints ? <polygon
                          points={polyPoints}
                          fill="rgba(16, 185, 129, 0.35)"
                          stroke="#34d399"
                          strokeWidth="2"
                        /> : <text x="24" y="29" textAnchor="middle" fill="#a8b4b9" fontSize="17">⌖</text>}
                      </svg>
                      <span className="absolute bottom-0.5 left-1 text-[8px] font-bold text-white/80 tracking-wider">
                        GPS
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-slate-900 group-hover:text-emerald-700 transition">
                        {parcel.name}
                      </h3>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          {active ? 'Aktif sezon' : 'Pasif'}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          {boundaryReady ? 'Uydu Hazır' : 'Sınır bekliyor'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition shrink-0 mt-1" />
                </div>

                {/* Kart Orta Kısmı: Üretim Alanı & Ekili Ürün Kutuları */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-100">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      ÜRETİM ALANI
                    </div>
                    <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                      {decare} da
                    </div>
                    <div className="text-[11px] text-slate-500">{hectare} ha</div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-50/90 border border-slate-100">
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      EKİLİ ÜRÜN
                    </div>
                    <div className="text-sm font-extrabold text-slate-900 mt-0.5 flex items-center gap-1">
                      <Sprout className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate">{parcel.crop || 'Ürün seçilmedi'}</span>
                    </div>
                    <div className="text-[11px] text-slate-500">{parcel.season ? 'Sezon ' + parcel.season : 'Sezon belirtilmedi'}</div>
                  </div>
                </div>

                {/* Toprak & Tarım Türü Etiketleri */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-medium">
                    <Layers className="w-3 h-3 text-slate-500" />
                    {soilType}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-medium">
                    <Droplets className="w-3 h-3 text-sky-500" />
                    {farmingType}
                  </span>
                </div>

                {/* Alt Çizgi: Ekim Tarihi ve Detayı Aç */}
                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    Ekim: {plantingDate}
                  </span>
                  <span className="font-bold text-emerald-700 group-hover:underline">
                    Detayı aç
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
