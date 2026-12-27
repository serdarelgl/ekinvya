import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowDownRight, ArrowUpRight, CalendarDays, ChartNoAxesCombined,
  ChevronDown, ChevronLeft, ChevronRight, CircleHelp, CloudOff, Droplets,
  Expand, Grid2x2, Info, Layers, Leaf, Mountain, RefreshCw, Satellite,
  ScanLine, Shrink, Sprout, Sun, Wheat, X,
} from "lucide-react";
import { previousUsable } from "../satellite-observations.js";

const labels = {
  NDVI: ["Canlılık", Leaf, "Seyrek örtü", "Yoğun örtü", "Yeşil bitki örtüsünün tarla içindeki dağılımını gösterir."],
  NDWI: ["Su", Droplets, "Düşük", "Yüksek", "Su göstergesini önceki dönemlerle karşılaştır. Bu değer tek başına sulama ihtiyacını göstermez."],
  NDRE: ["Klorofil", Sprout, "Düşük", "Yüksek", "Klorofile duyarlıdır. Doğrudan azot miktarı vermez."],
  SAVI: ["Erken çıkış", Sun, "Düşük", "Yüksek", "Toprak etkisini azaltarak erken dönemdeki örtüyü incelemeye yardımcı olur."],
  BSI: ["Çıplak toprak", Mountain, "Düşük", "Yüksek", "Çıplak toprak göstergesinin yüksek olduğu alanları karşılaştır."],
};
const categories = [
  ["Yoğun örtü", "≥ 0,50", "#287c4a"],
  ["Orta örtü", "0,20 – < 0,50", "#afc957"],
  ["Seyrek örtü", "< 0,20", "#d7a54f"],
];
const fmt = (value, decimals = 3) => value == null ? "—" : value.toLocaleString("tr-TR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
const coverageText = obs => obs.coverage == null ? "Alan eksik" : "%" + (obs.coverage * 100).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) + " kapsam";
const position = (value, meta) => Math.max(0, Math.min(1, (value - meta.min) / (meta.max - meta.min)));
const pressed = active => active ? "sat-selected" : "";

function PeriodPicker({ series, day, choose }) {
  if (!series.length) return null;
  return <div className="sat-dates">
    <button type="button" disabled={day >= series.length - 1} aria-label="Önceki dönem" onClick={() => choose(day + 1)}><ChevronLeft size={20}/></button>
    <label><CalendarDays size={18}/><b>{series[day].label}</b><ChevronDown size={16}/>
      <select value={day} aria-label="Ölçüm dönemi" onChange={e => choose(Number(e.target.value))}>
        {series.map((p, i) => <option key={p.key} value={i}>{p.label}{p.avg == null ? " · Ölçüm yok" : !p.ok ? " · Yetersiz kapsam" : ""}</option>)}
      </select>
    </label>
    <button type="button" disabled={day === 0} aria-label="Sonraki dönem" onClick={() => choose(day - 1)}><ChevronRight size={20}/></button>
  </div>;
}

function Legend({ index, obs, meta, mode, raster }) {
  if (!raster.url || mode === "satellite") return <div className="sat-legend sat-only" role="status">
    <Satellite size={18}/>
    {mode === "satellite" ? "Yalnızca uydu altlığı açık." :
      raster.loading ? "Renkli ölçüm katmanı yükleniyor…" :
      raster.error || "Renkli katman için bir uydu ölçümü gerekiyor."}
  </div>;
  return <div className="sat-legend" aria-label={index + " renk ölçeği"}>
    <div className="sat-gradient" style={{ background: "linear-gradient(90deg," + meta.colors.join(",") + ")" }}>
      {obs?.avg != null && <i style={{ left: position(obs.avg, meta) * 100 + "%" }} title={"Ortalama " + fmt(obs.avg)}/>}
    </div>
    <div className="sat-scale"><span>{labels[index][2]} · {fmt(meta.min, 1)}</span><strong>{index}</strong><span>{fmt(meta.max, 1)} · {labels[index][3]}</span></div>
  </div>;
}

function Timeline({ index, series, meta, day, choose }) {
  const scroll = useRef(null);
  const start = Math.max(0, Math.min(day - 5, series.length - 12));
  const rows = series.slice(start, start + 12).reverse();
  const point = i => [100 * (i + 0.5) / rows.length, 90 - position(rows[i].avg, meta) * 80];
  useLayoutEffect(() => {
    const box = scroll.current;
    const current = box?.querySelector('[aria-pressed="true"]');
    if (current) box.scrollLeft = current.offsetLeft - (box.clientWidth - current.offsetWidth) / 2;
  }, [day, start, series.length]);
  if (!rows.length) return null;
  return <section className="sat-timeline sat-card">
    <div className="sat-spread"><h3><ChartNoAxesCombined size={19}/>{index} geçmişi</h3>
      <span className="sat-subtle">Son 6 ay · Dönem başlangıçları</span></div>
    <div ref={scroll} className="sat-scroll">
      <div className="sat-chart" style={{ gridTemplateColumns: "repeat(" + rows.length + ", minmax(0, 1fr))", minWidth: rows.length * 66 }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="satellite-chart-shade" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#76b37a" stopOpacity=".26"/><stop offset="100%" stopColor="#76b37a" stopOpacity=".015"/>
          </linearGradient></defs>
          {rows.map((obs, i) => {
            const next = rows[i + 1];
            if (!obs.ok || !next?.ok || obs.to > next.from) return null;
            const [x1,y1] = point(i), [x2,y2] = point(i + 1);
            return <g key={obs.key}>
              <polygon points={x1+",100 "+x1+","+y1+" "+x2+","+y2+" "+x2+",100"} fill="url(#satellite-chart-shade)"/>
              <line x1={x1} x2={x2} y1={y1} y2={y2} stroke="#25805d" vectorEffect="non-scaling-stroke" strokeWidth="2.5"/>
            </g>;
          })}
        </svg>
        {rows.map((obs,i) => {
          const row = start + rows.length - 1 - i;
          return <button type="button" key={obs.key} className={pressed(day === row) + (obs.ok ? "" : " sat-gap")}
            aria-label={obs.label + ", " + (obs.ok ? index + " " + fmt(obs.avg) : obs.avg == null ? "Ölçüm yok" : "Yetersiz kapsam")}
            aria-pressed={day === row} onClick={() => choose(row)}>
            <span className="sat-graph"><i style={{ top: (obs.ok ? point(i)[1] : 50) + "%" }}>{!obs.ok && <CloudOff size={16}/>}</i></span>
            <b>{obs.ok ? fmt(obs.avg, 2) : "Eksik"}</b><span>{obs.tick}</span>
          </button>;
        })}
      </div>
    </div>
  </section>;
}

function Summary({ obs, prev, index, meta, goBack, loading, geometry }) {
  if (!obs) return <aside className="sat-summary sat-card" role="status">
    <h3><Satellite size={18}/> {index} ölçümü</h3>
    <p>{!geometry ? "Bu tarlanın sınırını çizerek uydu takibine başlayabilirsin." : loading ? "Son altı ayın ölçümleri aranıyor…" : "Son altı ayda kayıtlı ölçüm yok. Yeni görüntü aramak için Yenile’ye dokun."}</p>
  </aside>;
  const diff = obs.ok && prev ? Number((obs.avg - prev.avg).toFixed(3)) : null;
  return <aside className="sat-summary sat-card" aria-live="polite">
    <div className="sat-spread"><h3>{obs.ok ? "Ortalama " : "Örneklem "}{index}</h3>
      <span className={"sat-badge" + (obs.ok ? "" : " sat-low")}>{obs.ok ? <ScanLine size={15}/> : <CloudOff size={15}/>}{coverageText(obs)}</span>
    </div>
    <div className="sat-score"><b>{fmt(obs.avg)}</b>
      {diff != null && <span className={"sat-change" + (diff < 0 ? " sat-down" : "")}>
        {diff > 0 ? <ArrowUpRight size={17}/> : diff < 0 ? <ArrowDownRight size={17}/> : null}{diff > 0 ? "+" : ""}{fmt(diff)}
      </span>}
    </div>
    <div className="sat-previous">{diff != null ? "Önceki uygun dönem · " + prev.label + " · " + fmt(prev.avg)
      : obs.ok ? "Karşılaştırılacak önceki dönem yok" : obs.avg == null ? "Bu dönemde ölçüm yok" : "Yalnızca görüntülenebilen bölüm"}</div>
    <div className="sat-rule"/>
    {!obs.ok ? <div className="sat-alert">
      <CloudOff size={26}/><h4>{obs.avg == null ? index + " ölçümü yok" : "Görüntü yetersiz"}</h4>
      <p>{obs.coverage == null ? "Kapsamı hesaplamak için tarla alanı gerekiyor." : obs.n + " geçerli piksel var."} Bulutluluk veya parselin dar/uzun şekli nedeniyle bu dönemde yeterli piksel yakalanamadı.</p>
      {prev && <button type="button" onClick={goBack}><ChevronLeft size={17}/>Son yeterli görüntüye dön</button>}
    </div> : obs.parts ? <>
      <h4>Ölçülen alanın dağılımı</h4>
      <div className="sat-split" aria-hidden="true">{categories.map(([name,,color],i) => <span key={name} style={{width:obs.parts[i] * 100 + "%",background:color}}/>)}</div>
      <div className="sat-rows">
        {categories.map(([name,range,color],i) => <div key={name} className="sat-row">
          <span className="sat-dot" style={{background:color}}/><div>{name}<small>{range}</small></div>
          <b>%{fmt(obs.parts[i]*100,1)}</b><span>{fmt(obs.parts[i]*obs.measured,1)} da</span>
        </div>)}
      </div>
      <div className="sat-note"><Info size={16}/><span>Yaklaşık {fmt(obs.measured,1)} da ölçüldü. Dağılım yalnızca bu alanı kapsıyor.</span></div>
    </> : <div className="sat-explain"><h4>{meta.title}</h4><p>{labels[index][4]}</p>
      {index === "NDVI" && <p>Bu ölçüm için alan dağılımı bulunmuyor.</p>}
      <p>Kaynak çözünürlüğü · {meta.resolution}</p><p>{obs.n} geçerli piksel</p>
    </div>}
  </aside>;
}

export default function SatellitePanel({ parcel, area, crop, series, day, selectPeriod, index, meta, selectIndex, mode, setMode,
  raster, analysis, refresh, retry, editBoundary, geometry, children }) {
  useEffect(() => {
    if (window.ekinvyaPendingSatellite !== String(parcel.id)) return;
    delete window.ekinvyaPendingSatellite;
    document.getElementById("parcelSatellitePanel")?.scrollIntoView({ block: "start" });
  }, [parcel.id]);

  // İlk açılışta seçili en son dönem bulutlu/yetersiz ise otomatik olarak en son yeterli görüntüye atla
  const autoJumpedForParcel = useRef(null);
  useEffect(() => {
    if (!series.length) return;
    if (autoJumpedForParcel.current === String(parcel.id)) return;
    if (series[day] && !series[day].ok) {
      const usableIndex = previousUsable(series, day);
      if (usableIndex !== -1) {
        autoJumpedForParcel.current = String(parcel.id);
        selectPeriod(series[usableIndex].key);
      } else {
        autoJumpedForParcel.current = String(parcel.id);
      }
    } else if (series[day]?.ok) {
      autoJumpedForParcel.current = String(parcel.id);
    }
  }, [parcel.id, series, day, selectPeriod]);

  const [large, setLarge] = useState(false);
  const mapDialog = useRef(null);
  const expandButton = useRef(null);
  const help = useRef(null);
  const obs = series[day], prior = obs ? previousUsable(series, day) : -1;
  const latestIsCloudy = series.length > 0 && !series[0].ok && day > 0 && obs?.ok;
  const choose = i => selectPeriod(series[i].key);
  const datePicker = <PeriodPicker series={series} day={day} choose={choose}/>;
  const planting = parcel.plantingDate || parcel.planting_date;
  const age = planting && obs ? (Date.parse(obs.from) - Date.parse(planting)) / 86400000 : null;

  function toggleMap() {
    const el = mapDialog.current;
    el.close();
    if (large) el.show();
    else el.showModal();
    setLarge(!large);
    expandButton.current?.focus({ preventScroll: true });
  }
  return <section id="parcelSatellitePanel" className="ev-sat xl:col-span-2" aria-labelledby="parcelBoundaryTitle">
    <div className="sat-title sat-spread">
      <div><h2 id="parcelBoundaryTitle">Uydu takibi</h2>
        <div className="sat-field"><Wheat size={16}/>{[parcel.name, crop, area ? fmt(area,2) + " da" : ""].filter(Boolean).join(" · ")}</div>
      </div>
      {!large && datePicker}
    </div>
    <div className="sat-tabs" role="group" aria-label="Ölçüm seç">
      {Object.entries(labels).map(([id,[name,Icon]]) => <button type="button" key={id} aria-pressed={id===index} className={pressed(id===index)}
        onClick={() => { selectIndex(id); if (mode === "satellite") setMode("combined"); }}>
        <Icon size={18}/><span>{name}</span><strong>{id}</strong>
      </button>)}
    </div>
    <div className="sat-grid">
      <dialog open ref={mapDialog} onCancel={e => { e.preventDefault(); if (large) toggleMap(); }}
        className={"sat-mapcard sat-card" + (large ? " sat-big" : "")} aria-label="Uydu haritası">
        {large && <div className="sat-bighead sat-spread"><h3>{index} · {parcel.name}</h3>{datePicker}</div>}
        {obs && !obs.ok && <div className="sat-quality" role="status"><CloudOff size={17}/>{obs.avg == null ? index + " ölçümü yok" : "Görüntü yetersiz · " + coverageText(obs)}</div>}
        {latestIsCloudy && <div className="sat-note" role="status"><Info size={16}/><span>Son dönem bulutlu olduğu için {obs.label} tarihli son yeterli görüntü gösteriliyor.</span></div>}
        <div className="sat-controls sat-spread">
          <div className="sat-modes" role="group" aria-label="Harita görünümü">
            {[["combined","Birlikte",Layers],["satellite","Uydu",Satellite],["index",index,Grid2x2]].map(([key,name,Icon]) =>
              <button type="button" key={key} disabled={key === "index" && !raster.url && mode !== key}
                className={pressed(mode===key)} aria-pressed={mode===key} onClick={() => setMode(key)}><Icon size={16}/>{name}</button>)}
          </div>
          <button type="button" className="sat-full" aria-label={large ? "Küçült" : "Büyüt"} ref={expandButton} onClick={toggleMap}>
            {large ? <Shrink size={18}/> : <Expand size={18}/>}<span>{large ? "Küçült" : "Büyüt"}</span>
          </button>
        </div>
        <div className={"sat-base " + (mode === "index" && raster.url ? "sat-index" : "")}>{children}</div>
        <Legend index={index} obs={obs} meta={meta} mode={mode} raster={raster}/>
        {raster.error && !raster.loading && mode !== "satellite" && <button className="sat-retry" type="button" onClick={retry}>Katmanı yeniden yükle</button>}
        {large && obs && <div className="sat-largeinfo">{obs.ok ? "Ortalama " : "Örneklem "}{index} · {fmt(obs.avg)} · {coverageText(obs)}</div>}
      </dialog>
      <Summary obs={obs} prev={series[prior]} index={index} meta={meta} goBack={() => choose(prior)} loading={analysis.loading} geometry={geometry}/>
    </div>
    {obs?.ok && index === "NDVI" && age != null && age >= 0 && age < 35 && obs.avg < 0.35 &&
      <p className="sat-note">Ekimden sonraki ilk haftalarda bitki örtüsü henüz seyrek olabilir. Erken çıkış sekmesini de inceleyebilirsin.</p>}
    {obs?.parts?.[2] > .6 && <p className="sat-note">Ölçülen alanın %{fmt(obs.parts[2]*100,1)}’inde örtü seyrek görünüyor. Ekim tarihini ve sahadaki durumu kontrol et.</p>}
    <Timeline index={index} series={series} meta={meta} day={day} choose={choose}/>
    <div className="sat-foot sat-spread">
      <span><Satellite size={15}/>Sentinel-2 L2A · {meta.resolution}</span>
      <button type="button" onClick={refresh} disabled={!geometry || analysis.loading}><RefreshCw size={16}/>Yenile</button>
      <button type="button" onClick={editBoundary}>Sınırı düzenle</button>
      <button type="button" onClick={() => help.current.showModal()}><CircleHelp size={16}/>Nasıl okunur?</button>
    </div>
    <p className="sat-status" role="status">{analysis.message}</p>
    <dialog className="sat-help" ref={help} aria-labelledby="satHelpTitle">
      <div className="sat-spread"><h3 id="satHelpTitle">Haritayı nasıl okurum?</h3><button type="button" aria-label="Kapat" onClick={() => help.current.close()}><X size={21}/></button></div>
      <p><b>Birlikte</b> görünümü ölçümü Esri uydu altlığına ekler. <b>Uydu</b> ile yalnızca zemini, <b>{index}</b> ile renkli katmanı incele. Altlık ve ölçümün tarihleri farklı olabilir.</p>
      <p><b>{index}</b> · {labels[index][4]} Ölçekteki işaret seçilen dönemin ortalamasıdır. Değişim, önceki yeterli ve çakışmayan döneme göre hesaplanan farktır.</p>
      <p><b>Kapsam</b> · 10 m ölçüm ızgarasındaki geçerli piksellerden tahmin edilir. En az 20 geçerli piksel ve %50 kapsam gerekir. Sınıfların dekar karşılığı yaklaşıktır.</p>
      <p>Tarih seçicisinde son altı ayın ölçümleri yer alır. Grafik seçili dönem çevresinde en çok 12 ölçüm gösterir. Renkler tek başına hastalık veya verim teşhisi sağlamaz.</p>
    </dialog>
  </section>;
}
