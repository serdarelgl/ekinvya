
const PRESETS=[
 {name:"Özel gübre",n:0,p:0,k:0},{name:"Üre (46-0-0)",n:46,p:0,k:0},
 {name:"Amonyum nitrat (33-0-0)",n:33,p:0,k:0},{name:"CAN (26-0-0)",n:26,p:0,k:0},
 {name:"Amonyum sülfat (21-0-0)",n:21,p:0,k:0},{name:"DAP (18-46-0)",n:18,p:46,k:0},
 {name:"MAP (12-61-0)",n:12,p:61,k:0},{name:"TSP (0-46-0)",n:0,p:46,k:0},
 {name:"15-15-15",n:15,p:15,k:15},{name:"20-20-0",n:20,p:20,k:0},
 {name:"20-20-20",n:20,p:20,k:20},{name:"13-24-12",n:13,p:24,k:12},
 {name:"Potasyum sülfat (0-0-50)",n:0,p:0,k:50},{name:"Potasyum nitrat (13-0-46)",n:13,p:0,k:46}
];
const $=id=>document.getElementById(id);
const num=v=>{const n=parseFloat(String(v??"").replace(",", "."));return Number.isFinite(n)?n:0};
const fmt=v=>Number((Number(v)||0).toFixed(2)).toLocaleString("tr-TR",{maximumFractionDigits:2});
let fertId=0;
let selectedParcelId=null;
function addFert(preset=5,qty=100){
 const id=++fertId, el=document.createElement("div");el.className="fertrow";el.dataset.id=id;
 el.innerHTML=`<div class="fertname"><label>Gübre cinsi</label><select class="preset">${PRESETS.map((p,i)=>`<option value="${i}">${p.name}</option>`).join("")}</select></div>
 <div><label>N %</label><input class="n" type="text" inputmode="decimal" min="0" max="100" step="any"></div>
 <div><label>P₂O₅ %</label><input class="p" type="text" inputmode="decimal" min="0" max="100" step="any"></div>
 <div><label>K₂O %</label><input class="k" type="text" inputmode="decimal" min="0" max="100" step="any"></div>
 <div><label>Toplam kg</label><input class="q" type="text" inputmode="decimal" min="0" step="any" value="${qty}"></div>
 <button class="remove" type="button" aria-label="Gübreyi sil">×</button>`;
 for (const control of el.querySelectorAll("input, select")) {
  control.id = "fert-" + id + "-" + control.className;
  control.parentElement.querySelector("label").htmlFor = control.id;
 }
 $("fertlist").appendChild(el);
 const presetEl=el.querySelector(".preset");
 function setPreset(){const p=PRESETS[+presetEl.value];el.querySelector(".n").value=p.n;el.querySelector(".p").value=p.p;el.querySelector(".k").value=p.k;calc();}
 presetEl.value=preset;presetEl.addEventListener("change",setPreset);
 el.querySelectorAll("input").forEach(input => input.addEventListener("input", () => {
  const preset = PRESETS[+presetEl.value];
  if (input.className !== "q" && EkinvyaNpk.parseNumber(input.value) !== preset[input.className]) {
   // Preserve the edited values, but never apply the old preset's name and price.
   presetEl.value = "0";
  }
  calc();
 }));
 el.querySelector(".remove").addEventListener("click",()=>{el.remove();calc()});
 setPreset();
}
function calc(){
 const fields = [...document.querySelectorAll(".fertrow")];
 const inputs = fields.map(el => ({
  name: PRESETS[+el.querySelector(".preset").value].name,
  q: el.querySelector(".q").value, n: el.querySelector(".n").value,
  p: el.querySelector(".p").value, k: el.querySelector(".k").value
 }));
 const {data, errors} = EkinvyaNpk.calculate($("area").value, inputs);
 const invalid = errors.length > 0;
 for (const control of document.querySelectorAll('#view-npk input[aria-invalid="true"]')) {
  control.removeAttribute("aria-invalid");
  control.removeAttribute("aria-describedby");
 }
 for (const error of errors) {
  if (!error.key) continue;
  const input = error.key === "area" ? $("area") : fields[error.index].querySelector("." + error.key);
  input.setAttribute("aria-invalid", "true");
  input.setAttribute("aria-describedby", "npkWarning");
 }
 $("npkWarning").hidden = !invalid;
 $("npkWarning").textContent = errors.map(e => (e.index == null ? "" : (e.index+1) + ". satır • ") + e.message).join(" ");
 for (const id of ["saveCalc", "exportCsv", "printNpk", "saveScen", "npkCostBtn"]) $(id).disabled = invalid;
 if (invalid) {
  for (const id of ["outN","outP","outK","totalFert","cTotal","cPer","cNut"]) $(id).textContent = "—";
  $("resultArea").textContent = "Girdileri kontrol edin";
  $("elemental").textContent = "";
  $("resultRows").replaceChildren();
  $("cInfo").textContent = "NPK hesabı tamamlanamadı. " + $("npkWarning").textContent;
  return null;
 }
 const {area, rows, N, P, K, total} = data;
 $("outN").textContent=fmt(N);$("outP").textContent=fmt(P);$("outK").textContent=fmt(K);
 $("resultArea").textContent=`${fmt(area)} da için hesaplanıyor`;
 $("totalFert").textContent=`${fmt(total)} kg`;
 $("elemental").textContent=`P: ${fmt(P*.436)} • K: ${fmt(K*.83)} kg/da`;
 $("resultRows").innerHTML=rows.map(r=>`<tr><td>${r.name}</td><td>${fmt(r.per)}</td><td>${fmt(r.n)}</td><td>${fmt(r.p)}</td><td>${fmt(r.k)}</td></tr>`).join("")+`<tr><td><b>TOPLAM</b></td><td><b>${fmt(rows.reduce((a,r)=>a+r.per,0))}</b></td><td><b>${fmt(N)}</b></td><td><b>${fmt(P)}</b></td><td><b>${fmt(K)}</b></td></tr>`;
 const d={plant:$("plant").value.trim()||"Belirtilmedi",area,rows,N,P,K,total,createdAt:new Date().toISOString()};updCostStat(d);return d;
}
function getSaves(){try{return JSON.parse(localStorage.getItem("tarla360_npk_saves")||"[]")}catch(e){return []}}
function setSaves(a){try{localStorage.setItem("tarla360_npk_saves",JSON.stringify(a));window.ekinvyaCloud?.queueSave();return true}catch(e){toast("Tarayıcı kaydı başarısız. Depolama alanını kontrol et.");return false}}
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>$("toast").classList.remove("show"),2800)}
function saveCalc(){const d=calc();if(!d)return;const saves=getSaves();saves.unshift({...d,id:Date.now()});if(setSaves(saves)){renderSaves();toast("NPK hesabı kaydedildi.");}}
function renderSaves(){
 const a=getSaves();$("statCalcs").textContent=a.length;
 const recent=a.slice(0,4);
 $("recentCalcs").innerHTML=recent.length?recent.map(r=>`<div class="quickitem"><div class="quickicon">◉</div><div><strong>${escapeHtml(r.plant)} · ${fmt(r.area)} da</strong><small>${new Date(r.createdAt).toLocaleDateString("tr-TR")} · N ${fmt(r.N)} / P₂O₅ ${fmt(r.P)} / K₂O ${fmt(r.K)} kg/da</small></div><span class="arrow">›</span></div>`).join(""):`<div class="quickitem"><div class="quickicon">◉</div><div><strong>Henüz kayıt yok</strong><small>İlk hesabını yapıp kaydedebilirsin.</small></div></div>`;
 $("allCalcs").innerHTML=a.length?a.map(r=>`<div class="quickitem"><div class="quickicon">🌱</div><div><strong>${escapeHtml(r.plant)} · ${fmt(r.area)} da</strong><small>${new Date(r.createdAt).toLocaleString("tr-TR")} · N ${fmt(r.N)} / P₂O₅ ${fmt(r.P)} / K₂O ${fmt(r.K)} kg/da</small></div><button class="secondary" onclick="deleteSave(${r.id})">Sil</button></div>`).join(""):`<div class="quickitem"><div><strong>Henüz kayıt yok</strong><small>Kaydettiğin hesaplar burada görünecek.</small></div></div>`;
}
function deleteSave(id){setSaves(getSaves().filter(x=>x.id!==id));renderSaves();toast("Kayıt silindi.");}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function exportCsv(){
 const d=calc();if(!d)return;const lines=[["Ekinvya NPK Raporu"],["Bitki",d.plant],["Arazi (da)",d.area],[],["Gübre","Toplam kg","kg/da","N kg/da","P2O5 kg/da","K2O kg/da"],...d.rows.map(r=>[r.name,r.q,r.per,r.n,r.p,r.k]),["TOPLAM",d.total,"",d.N,d.P,d.K]];
 const csv="\uFEFF"+lines.map(row=>row.map(x=>`"${String(x??"").replace(/"/g,'""')}"`).join(";")).join("\r\n");
 const blob=new Blob([csv],{type:"text/csv;charset=utf-8;"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="ekinvya-npk-raporu.csv";a.click();URL.revokeObjectURL(url);toast("CSV raporu indirildi.");
}
function showView(view){
 if((document.body.classList.contains("auth-pending")||document.body.classList.contains("auth-locked"))&&view!=="profile")return;
 document.querySelectorAll(".view").forEach(v=>v.classList.toggle("active",v.id==="view-"+view));
 document.querySelectorAll("[data-view]").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
 const labels={dashboard:"Ana Sayfa",weather:"Hava Durumu",cultivation:"Yetiştiricilik Rehberi",ai:"AI Asistan",profile:"Profil",npk:"NPK Hesap Makinesi",fields:"Parsellerim",parcelDetail:"Parsel Detayı",ndvi:"Sentinel‑2 NDVI",season:"Sezon Takibi",soil:"Toprak Analizleri",costs:"Maliyet Tablosu",farmers:"Çiftçi CRM",reports:"Raporlar"};
 $("crumbTitle").textContent=labels[view]||"Genel Bakış";
 window.dispatchEvent(new CustomEvent("ekinvya:view-changed",{detail:{view}}));
 window.scrollTo({top:0,behavior:"smooth"});
 if(view==="fields")window.ekinvyaFieldMap?.refreshSelect();
 if(view==="parcelDetail"){
  window.ekinvyaRenderParcelDetail?.();
  window.setTimeout(()=>{const field=window.ekinvyaGetFields?.().find(item=>String(item.id)===String(window.ekinvyaSelectedParcelId))||window.ekinvyaSelectedParcelData;window.ekinvyaFieldMap?.renderDetailMap?.("parcelDetailMap",field);window.ekinvyaFieldMap?.renderDetailMap?.("parcelIndexMap",field);if(field)window.ekinvyaLoadParcelWeather?.(field)},80)
 }
 if(view==="reports")renderSaves();
 if(view==="weather"&&window.ekinvyaWeatherPosition)updateWindyFrames(window.ekinvyaWeatherPosition);
 if(view==="costs"){renderCost();window.ekinvyaRenderFarmCosts?.()}
 if(view==="season"){curField=null;renderSeason()}
}
document.querySelectorAll("[data-view]").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.view)));
 const weatherStatusHome=$("weatherStatusHome"),weatherStatusPage=$("weatherStatusPage");
 function setWeatherStatusHome(message){if(weatherStatusHome)weatherStatusHome.textContent=message}
 function setWeatherStatusPage(message){if(weatherStatusPage)weatherStatusPage.textContent=message}
 function weatherCodeInfo(code,isDay=true){const c=Number(code);if(c===0)return{label:"Açık",icon:isDay?"☀":"☾"};if(c===1)return{label:"Çoğunlukla açık",icon:"🌤"};if(c===2)return{label:"Parçalı bulutlu",icon:"⛅"};if(c===3)return{label:"Kapalı",icon:"☁"};if([45,48].includes(c))return{label:"Sisli",icon:"🌫"};if([51,53,55,56,57].includes(c))return{label:"Çisenti",icon:"🌦"};if([61,63,65,66,67,80,81,82].includes(c))return{label:"Yağmurlu",icon:"🌧"};if([71,73,75,77,85,86].includes(c))return{label:"Karlı",icon:"🌨"};if([95,96,99].includes(c))return{label:"Gök gürültülü",icon:"⛈"};return{label:"Değişken hava",icon:"🌤"}}
 function compassDirection(degrees){const dirs=["K","KD","D","GD","G","GB","B","KB"];return dirs[Math.round((Number(degrees)||0)/45)%8]}
 function renderHomeWeather(data,lat,lon){const c=data.current,d=data.daily,box=$("homeWeatherData"),info=weatherCodeInfo(c.weather_code,Boolean(c.is_day)),fmt=(v,digits=0)=>Number.isFinite(Number(v))?Number(v).toFixed(digits):"—";const now=new Date(c.time||Date.now());const updated=new Intl.DateTimeFormat("tr-TR",{hour:"2-digit",minute:"2-digit",timeZone:data.timezone||undefined}).format(now);const dateLabel=(value,offset)=>{const date=new Date(`${value}T12:00:00`);return offset===0?"Bugün":offset===1?"Yarın":new Intl.DateTimeFormat("tr-TR",{weekday:"short"}).format(date)};const weatherIcon=info.icon;box.innerHTML=`<div class="home-weather-current"><div class="home-weather-temp"><span class="home-weather-icon" aria-hidden="true">${weatherIcon}</span><div><strong>${fmt(c.temperature_2m)}°</strong><span class="home-weather-condition">${info.label} · ${fmt(c.wind_speed_10m)} km/sa rüzgâr</span></div></div><div class="home-weather-grid"><div class="home-weather-metric"><span>Hissedilen</span><strong>${fmt(c.apparent_temperature)}°C</strong></div><div class="home-weather-metric"><span>Nem</span><strong>%${fmt(c.relative_humidity_2m)}</strong></div><div class="home-weather-metric"><span>Rüzgâr yönü</span><strong>${compassDirection(c.wind_direction_10m)} · ${fmt(c.wind_speed_10m)} km/sa</strong></div><div class="home-weather-metric"><span>Anlık yağış</span><strong>${fmt(c.precipitation,1)} mm</strong></div></div></div><div class="home-weather-days" aria-label="5 günlük hava tahmini">${d.time.slice(0,5).map((day,i)=>{const dayInfo=weatherCodeInfo(d.weather_code[i]);return `<div class="home-weather-day"><strong>${dateLabel(day,i)} <span aria-hidden="true">${dayInfo.icon}</span></strong><span class="day-temps">${fmt(d.temperature_2m_min[i])}° <i style="color:#a9c0b0;font-style:normal;font-weight:400">—</i> ${fmt(d.temperature_2m_max[i])}°</span><span class="day-rain">☂ Yağış ihtimali %${fmt(d.precipitation_probability_max[i])}</span></div>`}).join("")}</div>`;setWeatherStatusHome(`Yakın konum · ${lat.toFixed(3)}, ${lon.toFixed(3)} · ${updated} itibarıyla güncellendi.`)}
 function renderDetailedWeather(data,lat,lon){
 const c=data.current,h=data.hourly,d=data.daily,report=$("weatherReport");
 const val=(value,digits=0)=>value===null||value===undefined||value===""||!Number.isFinite(Number(value))?"—":Number(value).toFixed(digits);
 const info=weatherCodeInfo(c.weather_code,Boolean(c.is_day)),visibility=Number(c.visibility);
 const metrics=[["Hissedilen sıcaklık",`${val(c.apparent_temperature)} °C`],["Çiy noktası",`${val(c.dew_point_2m)} °C`],["Bağıl nem",`%${val(c.relative_humidity_2m)}`],["Deniz seviyesi basıncı",`${val(c.pressure_msl)} hPa`],["Yüzey basıncı",`${val(c.surface_pressure)} hPa`],["Bulutluluk",`%${val(c.cloud_cover)}`],["Görüş mesafesi",Number.isFinite(visibility)?`${(visibility/1000).toFixed(1)} km`:"—"],["Rüzgâr / hamle",`${val(c.wind_speed_10m)} / ${val(c.wind_gusts_10m)} km/sa`],["Rüzgâr yönü",`${compassDirection(c.wind_direction_10m)} · ${val(c.wind_direction_10m)}°`],["UV indeksi",val(c.uv_index,1)],["Yağış / yağmur",`${val(c.precipitation,1)} / ${val(c.rain,1)} mm`],["Gün doğumu / batımı",`${(d.sunrise?.[0]||"").split("T")[1]||"—"} / ${(d.sunset?.[0]||"").split("T")[1]||"—"}`]];
 const metricHtml=metrics.map(([label,value])=>`<div class="weather-report-metric"><span>${label}</span><strong>${value}</strong></div>`).join("");
 const start=Math.max(0,h.time.findIndex(time=>time>=c.time)),indices=h.time.slice(start,start+24).map((_,index)=>start+index);
 const numericValues=key=>indices.map(index=>h[key]?.[index]).filter(value=>value!==null&&value!==undefined&&Number.isFinite(Number(value))).map(Number);
 const minimumTemperature=Math.min(...numericValues("temperature_2m")),maximumGust=Math.max(...numericValues("wind_gusts_10m")),maximumRainChance=Math.max(...numericValues("precipitation_probability"));
 const hasValue=value=>value!==null&&value!==undefined&&Number.isFinite(Number(value));
 const soilIndex=indices.find(index=>hasValue(h.soil_temperature_6cm?.[index])||hasValue(h.soil_moisture_3_to_9cm?.[index]))??start;
 const soilTemperature=h.soil_temperature_6cm?.[soilIndex],soilMoisture=h.soil_moisture_3_to_9cm?.[soilIndex];
 const fieldMetrics=[["24 saatte en düşük hava",`${val(minimumTemperature)} °C`],["Rüzgâr hamlesi (en yüksek)",`${val(maximumGust)} km/sa`],["Yağış olasılığı (en yüksek)",`%${val(maximumRainChance)}`],["Toprak sıcaklığı · 6 cm",`${val(soilTemperature,1)} °C`],["Toprak su içeriği · 3–9 cm",!hasValue(soilMoisture)?"—":`${(Number(soilMoisture)*100).toFixed(0)} vol.%`]];
 const fieldMetricHtml=fieldMetrics.map(([label,value])=>`<div class="weather-report-metric"><span>${label}</span><strong>${value}</strong></div>`).join("");
 const alert=Number.isFinite(minimumTemperature)&&minimumTemperature<=0?`<div class="weather-field-alert" role="note"><strong>Soğuk hava uyarısı</strong><span>Önümüzdeki 24 saatin en düşük hava tahmini ${val(minimumTemperature)} °C. Don riski parselin mikroklimasına göre değişebilir; sahada kontrol et.</span></div>`:"";
 const hourlyHtml=h.time.slice(start,start+24).map((time,index)=>{const ix=start+index,wi=weatherCodeInfo(h.weather_code[ix]);const hour=new Intl.DateTimeFormat("tr-TR",{hour:"2-digit",timeZone:data.timezone||undefined}).format(new Date(time));return `<div class="weather-hour"><time datetime="${time}">${hour}</time><span class="hour-icon" aria-hidden="true">${wi.icon}</span><strong>${val(h.temperature_2m[ix])}°C</strong><small>${wi.label}<br>Yağış %${val(h.precipitation_probability[ix])}<br>Rüzgâr ${val(h.wind_speed_10m[ix])} km/sa · Hamle ${val(h.wind_gusts_10m[ix])}</small></div>`}).join("");
 const weekHtml=d.time.map((day,index)=>{const date=new Date(`${day}T12:00:00`),label=index===0?"Bugün":new Intl.DateTimeFormat("tr-TR",{weekday:"long"}).format(date),wi=weatherCodeInfo(d.weather_code[index]);return `<div class="weather-week-row"><strong>${label}</strong><span class="week-icon" aria-hidden="true">${wi.icon}</span><span class="week-temps">${val(d.temperature_2m_min[index])}° / ${val(d.temperature_2m_max[index])}°</span><small>Yağış %${val(d.precipitation_probability_max[index])}<br>${val(d.precipitation_sum[index],1)} mm</small><small class="week-extra">Rüzgâr ${val(d.wind_speed_10m_max[index])} km/sa · Hamle ${val(d.wind_gusts_10m_max[index])}<br>UV ${val(d.uv_index_max[index],1)}</small></div>`}).join("");
 report.innerHTML=`<div class="resultband weather-current-band"><div class="resulttitle"><strong>${info.icon} ${info.label} · ${val(c.temperature_2m)}°C</strong><span>${lat.toFixed(4)}, ${lon.toFixed(4)}</span></div><div class="resultfoot"><span>Rapor saati: ${c.time.replace("T"," ")} · Model alanı: ${data.latitude?.toFixed(2)}, ${data.longitude?.toFixed(2)}</span></div></div><div class="weather-report-subhead"><h3>Anlık ölçümler</h3><span>Konuma en yakın tahmin grid hücresi</span></div><div class="weather-report-grid">${metricHtml}</div><div class="weather-report-subhead"><h3>Tarla koşulları · önümüzdeki 24 saat</h3><span>Hava ve model ızgarası</span></div>${alert}<div class="weather-report-grid weather-field-grid">${fieldMetricHtml}</div><p class="weather-field-note">Toprak sıcaklığı ve nemi model tabanlı bölgesel tahmindir; tarlada sensör veya numune ölçümü değildir. Yağış olasılığı ve rüzgâr bilgisi tek başına ilaçlama/gübreleme kararı vermez; ürün etiketi ve saha koşullarını kontrol et.</p><div class="weather-report-subhead"><h3>Önümüzdeki 24 saat</h3><span>Saatlik tahmin</span></div><div class="weather-hourly" aria-label="Önümüzdeki 24 saatin saatlik hava tahmini">${hourlyHtml||"Saatlik tahmin verisi bulunamadı."}</div><div class="weather-report-subhead"><h3>7 günlük görünüm</h3><span>Günlük tahmin ve toplam yağış</span></div><div class="weather-week" aria-label="Yedi günlük hava tahmini">${weekHtml}</div>`;
 $("weatherReportStatus").textContent=`Rapor konum için hazır · ${lat.toFixed(4)}, ${lon.toFixed(4)} · Open-Meteo model verisi.`;
}
 async function loadHomeWeather(pos){const lat=Number(pos.coords.latitude.toFixed(4)),lon=Number(pos.coords.longitude.toFixed(4));setWeatherStatusHome("Open-Meteo’dan güncel hava ve tahmin alınıyor…");$("weatherReportStatus").textContent="Konuma göre saatlik ve günlük tahminler alınıyor…";const params=new URLSearchParams({latitude:String(lat),longitude:String(lon),current:"temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,dew_point_2m,pressure_msl,surface_pressure,cloud_cover,visibility,uv_index",hourly:"temperature_2m,relative_humidity_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,soil_temperature_6cm,soil_moisture_3_to_9cm",daily:"weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,sunrise,sunset,uv_index_max",timezone:"auto",forecast_days:"7",forecast_hours:"24",temperature_unit:"celsius",wind_speed_unit:"kmh",precipitation_unit:"mm"});try{const response=await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);if(!response.ok)throw new Error(`HTTP ${response.status}`);const data=await response.json();if(!data.current||!data.hourly||!data.daily)throw new Error("Eksik tahmin verisi");renderHomeWeather(data,lat,lon);renderDetailedWeather(data,lat,lon)}catch(error){setWeatherStatusHome("Hava verisi alınamadı. İnternet bağlantısını kontrol edip yeniden dene.");$("weatherReportStatus").textContent="Konum hava raporu alınamadı; bağlantını kontrol edip konumu yeniden iste.";console.error("Open-Meteo hava verisi alınamadı:",error)}} function updateWindyFrames(pos){
  const lat=Number(pos.coords.latitude.toFixed(3)),lon=Number(pos.coords.longitude.toFixed(3));window.ekinvyaWeatherPosition=pos;
  const windyUrl=new URL("https://embed.windy.com/embed2.html");const windyParams={lat,lon,detailLat:lat,detailLon:lon,width:900,height:620,zoom:8,level:"surface",overlay:"wind",product:"ecmwf",menu:"true",message:"true",marker:"true",forecast:12,calendar:"now",pressure:"true",type:"map",location:"coordinates",detail:"true",metricWind:"km/h",metricTemp:"°C",radarRange:-1};Object.entries(windyParams).forEach(([key,value])=>windyUrl.searchParams.set(key,String(value)));const mapUrl=windyUrl.toString();
  const frame=$("weatherMapPage"),empty=$("weatherEmptyPage");if(frame)frame.src=mapUrl;if(empty)empty.hidden=true;
  const coords=$("weatherCoords");if(coords)coords.textContent=`Harita merkezi · ${lat.toFixed(4)}, ${lon.toFixed(4)}`;const fullLink=$("openWindyFull");if(fullLink)fullLink.href=`https://www.windy.com/${lat}/${lon}?${lat},${lon},8`;
  setWeatherStatusPage(`Windy haritası konumunda · ${lat.toFixed(3)}, ${lon.toFixed(3)}`);loadHomeWeather(pos);
 }
 function requestWeatherLocation(){
  if(!navigator.geolocation){setWeatherStatusHome("Bu tarayıcı konum bilgisini desteklemiyor.");setWeatherStatusPage("Bu tarayıcı konum bilgisini desteklemiyor.");return}
  setWeatherStatusHome("Konum bekleniyor… Tarayıcı izin penceresini onayla.");setWeatherStatusPage("Konum bekleniyor… Tarayıcı izin penceresini onayla.");
  navigator.geolocation.getCurrentPosition(updateWindyFrames,error=>{const messages={1:"Konum izni verilmedi. Tarayıcı ayarlarından izin verip yeniden deneyebilirsin.",2:"Konum şu anda alınamadı. GPS veya ağ bağlantısını kontrol edip yeniden dene.",3:"Konum isteği zaman aşımına uğradı. Yeniden deneyebilirsin."};setWeatherStatusHome(messages[error.code]||"Konum alınamadı; yeniden deneyebilirsin.");setWeatherStatusPage(messages[error.code]||"Konum alınamadı; yeniden deneyebilirsin.")},{enableHighAccuracy:false,timeout:12000,maximumAge:300000});
 }
 document.querySelectorAll(".weather-locate").forEach(button=>button.addEventListener("click",requestWeatherLocation));
$("addFert").addEventListener("click",()=>addFert(0,0));
$("area").addEventListener("input",calc);$("plant").addEventListener("input",calc);
$("printNpk").addEventListener("click",()=>{if(calc())window.print()});
$("saveCalc").addEventListener("click",saveCalc);$("exportCsv").addEventListener("click",exportCsv);

const FIELD_KEY="tarla360_fields_v1";
function getFields(){try{return JSON.parse(localStorage.getItem(FIELD_KEY)||"[]")}catch(e){return []}}
window.ekinvyaGetFields=getFields;
function setFields(a){try{localStorage.setItem(FIELD_KEY,JSON.stringify(a));window.ekinvyaCloud?.queueSave();window.dispatchEvent(new CustomEvent("ekinvya:fields-updated"));return true}catch(e){toast("Tarla kaydı yapılamadı. Tarayıcı depolamasını kontrol et.");return false}}
window.ekinvyaSetFields=setFields;
function fieldPreview(geometry){
 const polygons=geometry?.type==="Polygon"?[geometry.coordinates]:geometry?.type==="MultiPolygon"?geometry.coordinates:[];
 const points=polygons.flatMap(p=>Array.isArray(p?.[0])?p[0]:[]).filter(point=>Array.isArray(point)&&Number.isFinite(Number(point[0]))&&Number.isFinite(Number(point[1])));
 if(points.length<3)return '<div class="field-map-empty"><span aria-hidden="true">⌖</span><small>Sınır çizilmedi</small></div>';
 const xs=points.map(point=>Number(point[0])),ys=points.map(point=>Number(point[1])),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),dx=maxX-minX||1,dy=maxY-minY||1;
 const paths=polygons.map(p=>{const ring=p?.[0];if(!Array.isArray(ring)||ring.length<3)return "";return ring.map((point,index)=>`${index?"L":"M"}${12+(Number(point[0])-minX)/dx*176} ${88-(Number(point[1])-minY)/dy*68}`).join(" ")+" Z"}).filter(Boolean).join(" ");
 return `<svg class="field-map-preview" viewBox="0 0 200 100" role="img" aria-label="Kayıtlı parsel sınırı"><path d="${paths}" fill="#87b96866" stroke="#d9efaa" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
function fieldIsActive(field){
 const year=new Date().getFullYear(),season=String(field?.season||"");
 return season===String(year)||season===`${year}/${year+1}`||season===`${year}-${year+1}`||field?.status==="active";
}
function renderFields(){
 const fields=getFields();
 $("statFields").textContent=fields.length;
 $("statFieldsHint").textContent=fields.length?"Hesabına kayıtlı parseller":"Henüz parsel eklenmedi";
 $("statArea").innerHTML=`${fmt(fields.reduce((s,f)=>s+num(f.area),0))} <small>da</small>`;
 $("fieldCountTag").textContent=fields.length;
 $("fieldCountStatus").textContent=`${fields.filter(fieldIsActive).length} aktif sezon · ${fields.filter(field=>!field.crop).length} ürün bekliyor`;
 $("sidebarParcelBadge").textContent=fields.length;
 $("fieldAreaTotal").textContent=`${fmt(fields.reduce((sum,field)=>sum+num(field.area),0))} da`;
 $("fieldHectareTotal").textContent=`${fmt(fields.reduce((sum,field)=>sum+num(field.area),0)/10,1)} ha toplam`;
 $("fieldBoundaryCount").textContent=`${fields.filter(field=>field.geometry).length} / ${fields.length}`;
 const query=$("fieldSearchInput").value.trim().toLocaleLowerCase("tr-TR"),crop=$("fieldCropFilter").value,season=$("fieldSeasonFilter").value;
 const seasonFilter=$("fieldSeasonFilter"),oldSeason=seasonFilter.value;seasonFilter.innerHTML='<option value="ALL">Tüm parseller</option><option value="ACTIVE">Aktif sezonlar</option>';seasonFilter.value=["ALL","ACTIVE"].includes(oldSeason)?oldSeason:"ALL";
 $("fieldSeasonChip").textContent=`${fields.filter(fieldIsActive).length} aktif sezon · ${fields.filter(field=>field.geometry).length} uydu sınırı`;
 const visible=fields.filter(field=>{
   const matchesCrop=crop==="ALL"||field.crop===crop;
   const matchesSeason=seasonFilter.value==="ALL"||fieldIsActive(field);
   const searchable=[field.name,field.location,field.crop,field.ada,field.parsel,field.season].filter(Boolean).join(" ").toLocaleLowerCase("tr-TR");
   return matchesCrop&&matchesSeason&&(!query||searchable.includes(query));
 });
 const card=field=>{
   const latest=field.ndviHistory?.[0],observations=latest?.observations||[],ndvi=observations.length?Number(observations[observations.length-1].mean):null;
   const cropIcon={"Buğday":"🌾","Arpa":"🌿","Kanola":"🌼","Ayçiçeği":"🌻","Mısır":"🌽"}[field.crop]||"🌱";
   const fieldId=escapeHtml(field.id),location=field.location?escapeHtml(field.location):"Konum eklenmedi",parcelRef=field.ada||field.parsel?`Ada ${escapeHtml(field.ada||"—")} · Parsel ${escapeHtml(field.parsel||"—")}`:"Ada / parsel bilgisi yok";
   const planting=field.plantingDate?new Date(`${field.plantingDate}T12:00:00`).toLocaleDateString("tr-TR"):"Ekim tarihi yok";
   return `<article class="field-card"><div class="field-card-body"><div class="field-card-head"><button class="field-card-map" type="button" data-field-action="focus" data-field-id="${fieldId}" aria-label="${escapeHtml(field.name)} sınırını haritada göster">${fieldPreview(field.geometry)}</button><div class="field-card-titlewrap"><button class="field-card-title" type="button" data-field-action="detail" data-field-id="${fieldId}">${escapeHtml(field.name)}</button><small>${location}</small><div class="field-card-badges"><span class="field-state-pill ${fieldIsActive(field)?"is-active":"is-pending"}">${fieldIsActive(field)?"Aktif sezon":"Sezon arşivi"}</span><span class="field-state-pill ${field.geometry?"is-ready":"is-pending"}">${field.geometry?"Uydu hazır":"Sınır bekliyor"}</span></div></div><span class="field-card-chevron" aria-hidden="true">›</span></div><div class="field-card-facts"><div><span>ÜRETİM ALANI</span><strong>${fmt(field.area)} da</strong><small>${fmt(num(field.area)/10,2)} ha</small></div><div><span>EKİLİ ÜRÜN</span><strong>${cropIcon} ${escapeHtml(field.crop||"Ürün seçilmedi")}</strong><small>${ndvi!==null&&Number.isFinite(ndvi)?`Gerçek son NDVI: ${ndvi.toFixed(3)}`:"NDVI analizi yapılmadı"}</small></div></div><div class="field-card-meta"><span>⌖ ${location}</span><span>${parcelRef}</span><span>Toprak: ${escapeHtml(field.soilType||"Belirtilmedi")}</span><span>${escapeHtml(field.farmingType||"Tarım türü belirtilmedi")}</span><span>${planting}</span><span>${field.season?`Sezon: ${escapeHtml(field.season)}`:"Sezon belirtilmedi"}</span></div>${field.notes?`<p class="field-card-note">${escapeHtml(field.notes)}</p>`:""}<div class="field-card-actions">${field.geometry?`<button class="secondary" type="button" data-field-action="ndvi" data-field-id="${fieldId}">NDVI analizi</button>`:`<button class="secondary" type="button" data-field-action="draw" data-field-id="${fieldId}">Sınır ekle</button>`}<button class="secondary" type="button" data-field-action="detail" data-field-id="${fieldId}">Parsel detayları</button><button class="secondary" type="button" data-field-action="cost" data-field-id="${fieldId}">Gider ekle</button><button class="secondary" type="button" data-field-action="npk" data-field-id="${fieldId}">NPK</button><button class="field-delete" type="button" data-field-action="delete" data-field-id="${fieldId}" aria-label="${escapeHtml(field.name)} tarlasını sil">Sil</button></div></div></article>`;
 };
 $("dashboardFields").innerHTML=fields.length?fields.slice(0,4).map(field=>`<div class="quickitem"><div class="quickicon" aria-hidden="true">${{"Buğday":"🌾","Arpa":"🌿","Kanola":"🌼","Ayçiçeği":"🌻","Mısır":"🌽"}[field.crop]||"🌱"}</div><div class="field-summary"><button class="field-focus" type="button" data-dashboard-field="${escapeHtml(field.id)}">${escapeHtml(field.name)} · ${fmt(field.area)} da</button><small>${[field.crop,field.location].filter(Boolean).map(escapeHtml).join(" · ")||"Ürün ve konum bilgisi eklenmemiş"}${field.geometry?" · Sınır kayıtlı":""}</small></div></div>`).join(""):`<div class="quickitem"><div class="quickicon">▧</div><div><strong>Henüz tarla eklenmedi</strong><small>“Tarla ekle” ile ilk parselini kaydet.</small></div></div>`;
 $("fieldsList").innerHTML=visible.length?visible.map(card).join(""):fields.length?`<div class="field-empty"><strong>Aramana uygun parsel yok</strong><span>Arama metnini veya ürün filtresini değiştirebilirsin.</span></div>`:`<div class="field-empty"><span class="field-empty-icon" aria-hidden="true">▧</span><strong>Henüz parsel eklenmemiş</strong><span>İlk tarlanı kaydettiğinde uydu sınırlarını ve analizlerini burada takip edebilirsin.</span><button class="primary" type="button" onclick="window.ekinvyaOpenTarlaHaritaStudyosu?.() || openFieldDialog()">＋ İlk parselini ekle</button></div>`;
}
$("fieldSearchInput").addEventListener("input",renderFields);
$("fieldCropFilter").addEventListener("change",renderFields);
$("fieldSeasonFilter").addEventListener("change",renderFields);
let fieldDialogOpener=null,fieldDialogEditId=null;
function showFieldBoundarySummary(show,areaValue=null,fieldName=""){
 const mapPanel=$("fieldMapPanel"),summary=$("fieldBoundarySummary");if(!mapPanel||!summary)return;
 mapPanel.hidden=Boolean(show);summary.hidden=!show;
 if(show){const area=num(areaValue??$("fieldArea").value);$("fieldBoundarySummaryTitle").textContent=fieldName?`${fieldName} · sınır hazır`:"Harita sınırı hazır";$("fieldBoundarySummaryText").textContent=area>0?`Parsel sınırı formda kayıtlı · ${fmt(area)} da. Yeniden çizmek için düzenle düğmesini kullan.`:"Parsel sınırı forma aktarıldı. Kaydettiğinde hesapla eşitlenecek."}
}
function openFieldDialog(fieldId="new",editDetails=false){
 const dialog=$("fieldDialog"),selector=$("boundaryFieldSelect"),form=$("fieldForm"),isNew=String(fieldId)==="new",field=getFields().find(row=>String(row.id)===String(fieldId));
 fieldDialogEditId=!isNew&&editDetails?String(fieldId):null;
 fieldDialogOpener=document.activeElement;
  dialog.hidden=false;document.body.classList.add("field-dialog-open");showFieldBoundarySummary(false);
 if(isNew){form.reset();window.ekinvyaFieldMap?.clearDraft();$("fieldDialogTitle").textContent="Yeni parsel ekle"}
  else if(field&&editDetails){const center=field.center||geometryCenter(field.geometry);$("fieldName").value=field.name||"";$("fieldArea").value=field.area??"";$("fieldLatitude").value=center?.lat??"";$("fieldLongitude").value=center?.lng??"";$("fieldAda").value=field.ada||"";$("fieldParsel").value=field.parsel||"";$("fieldCrop").value=field.crop||"";$("fieldLocation").value=field.location||"";$("fieldSoilType").value=field.soilType||"";$("fieldFarmingType").value=field.farmingType||"";$("fieldPlantingDate").value=field.plantingDate||"";$("fieldSeason").value=field.season||"2026/2027";$("fieldNotes").value=field.notes||"";$("fieldDialogTitle").textContent=`${field.name} · parsel bilgileri`;showFieldBoundarySummary(Boolean(field.geometry),field.area,field.name)}
 window.ekinvyaFieldMap?.init();window.ekinvyaFieldMap?.refreshSelect();
 if(selector)selector.value=isNew?"new":String(fieldId);
 window.ekinvyaFieldMap?.selectField(isNew?"new":String(fieldId));
 $("fieldFormPanel").hidden=!isNew&&!editDetails;
 if(!isNew&&!editDetails){$("fieldDialogTitle").textContent=field?`${field.name} · sınır düzenleme`:"Parsel sınırını düzenle";$("boundaryStatus").textContent=field?.geometry?`${field.name} sınırı açık. Düzenlemeler bulut kaydına aktarılır.`:`${field?.name||"Parsel"} için sınırı haritada çiz.`}
 $("saveFieldButton").textContent=isNew?"＋ Tarlayı kaydet":"Değişiklikleri kaydet";
 window.setTimeout(()=>{window.ekinvyaFieldMap?.resize();(isNew||editDetails?$("fieldName"):$("closeFieldDialog")).focus()},90);
}
window.openFieldDialog=openFieldDialog;
function closeFieldDialog(){
 window.ekinvyaFieldMap?.stopCapture?.();
 window.ekinvyaFieldMap?.clearPendingGeometry?.();
 $("fieldDialog").hidden=true;document.body.classList.remove("field-dialog-open");
 if(fieldDialogOpener?.isConnected)fieldDialogOpener.focus();fieldDialogOpener=null;fieldDialogEditId=null;
}
$("openFieldDialog").addEventListener("click",()=>{if(!window.ekinvyaOpenTarlaHaritaStudyosu?.())openFieldDialog()});
$("closeFieldDialog").addEventListener("click",closeFieldDialog);
$("editDraftBoundaryButton").addEventListener("click",()=>{
 const fieldId=$("boundaryFieldSelect").value,existing=fieldId&&fieldId!=="new";
 const initialGeometry=existing?window.ekinvyaFieldMap?.getPendingGeometry?.(fieldId)?.geometry:window.ekinvyaFieldMap?.getDraftGeometry?.();
 const opened=window.ekinvyaOpenTarlaHaritaStudyosu?.(existing?{mode:"edit",fieldId,initialGeometry}:{mode:"new",initialGeometry});
 if(!opened){showFieldBoundarySummary(false);window.ekinvyaFieldMap?.resize()}
});
$("fieldDialog").addEventListener("click",event=>{if(event.target===$("fieldDialog"))closeFieldDialog()});
$("fieldDialog").querySelector(".field-dialog").addEventListener("keydown",event=>{
 if(event.key==="Escape"){event.preventDefault();closeFieldDialog();return}
 if(event.key!=="Tab")return;
 const items=[...$("fieldDialog").querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled])')].filter(item=>!item.closest("[hidden]"));
 if(!items.length)return;const first=items[0],last=items.at(-1);
 if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}
 else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}
});
$("boundaryFieldSelect").addEventListener("change",()=>{
 const isNew=$("boundaryFieldSelect").value==="new";$("fieldFormPanel").hidden=!isNew;fieldDialogEditId=null;$("saveFieldButton").textContent=isNew?"＋ Tarlayı kaydet":"Değişiklikleri kaydet";
 const field=getFields().find(row=>String(row.id)===$("boundaryFieldSelect").value);
 $("fieldDialogTitle").textContent=isNew?"Yeni parsel ekle":`${field?.name||"Parsel"} · sınır düzenleme`;
});
$("fieldForm").addEventListener("reset",()=>window.setTimeout(()=>{if(!fieldDialogEditId)window.ekinvyaFieldMap?.clearDraft()},0));
$("fieldsList").addEventListener("click",event=>{
 const button=event.target.closest("[data-field-action]");if(!button)return;
 const id=button.dataset.fieldId,action=button.dataset.fieldAction;
 if(action==="focus")focusField(id);else if(action==="detail"){if(!window.ekinvyaShowParcelDetail?.(id))window.openParcelDetail?.(id)}else if(action==="draw")drawFieldBoundary(id);else if(action==="ndvi")showNdvi(id);else if(action==="npk")useFieldForNpk(id);else if(action==="cost")window.ekinvyaOpenFarmCostDialog?.(id);else if(action==="delete")deleteField(id);
});
$("dashboardFields").addEventListener("click",event=>{const button=event.target.closest("[data-dashboard-field]");if(button&&!window.ekinvyaShowParcelDetail?.(button.dataset.dashboardField))focusField(button.dataset.dashboardField)});
$("fieldForm").addEventListener("submit",async e=>{
 e.preventDefault();
 const name=$("fieldName").value.trim(),area=num($("fieldArea").value);
 if(!name||area<=0){toast("Tarla adı ve geçerli alan zorunludur.");return}
 const latitudeText=$("fieldLatitude").value.trim(),longitudeText=$("fieldLongitude").value.trim(),latitudeValue=Number(latitudeText.replace(",", ".")),longitudeValue=Number(longitudeText.replace(",", "."));
 if((latitudeText||longitudeText)&&(!latitudeText||!longitudeText||!Number.isFinite(latitudeValue)||!Number.isFinite(longitudeValue)||Math.abs(latitudeValue)>90||Math.abs(longitudeValue)>180)){toast("Merkez enlem ve boylamını geçerli koordinat olarak kontrol et.");return}
 const previous=getFields(),editing=fieldDialogEditId?previous.find(field=>String(field.id)===fieldDialogEditId):null,pendingBoundary=editing?window.ekinvyaFieldMap?.getPendingGeometry?.(editing.id):null,boundary=pendingBoundary?.geometry||(editing?editing.geometry:(window.ekinvyaFieldMap?.getDraftGeometry()||null)),enteredLat=num($("fieldLatitude").value),enteredLng=num($("fieldLongitude").value),center=Number.isFinite(enteredLat)&&Number.isFinite(enteredLng)&&$("fieldLatitude").value!==""&&$("fieldLongitude").value!==""?{lat:enteredLat,lng:enteredLng}:window.ekinvyaFieldMap?.getSelectedPoint?.()||editing?.center||null;
 if(pendingBoundary?.area>0)$("fieldArea").value=pendingBoundary.area.toFixed(2);
 const details={name,area,ada:$("fieldAda").value.trim(),parsel:$("fieldParsel").value.trim(),crop:$("fieldCrop").value,location:$("fieldLocation").value.trim(),soilType:$("fieldSoilType").value,farmingType:$("fieldFarmingType").value,plantingDate:$("fieldPlantingDate").value,season:$("fieldSeason").value,notes:$("fieldNotes").value.trim(),geometry:boundary,center};
 const a=editing?previous.map(field=>String(field.id)===String(editing.id)?{...field,...details}:field):[{id:Date.now(),...details,ndviHistory:[],createdAt:new Date().toISOString()},...previous];
 const button=$("saveFieldButton");button.disabled=true;button.textContent="Kaydediliyor…";
 try {
   const cloud=window.ekinvyaCloud,client=window.ekinvyaSupabaseClient;
   if(!cloud||!client)throw new Error("Bulut kayıt bağlantısı bulunamadı. Sayfayı yenileyip yeniden giriş yap.");
   const {data:{user},error}=await client.auth.getUser();
   if(error||!user)throw new Error("Tarla kaydetmek için oturumunu yenile.");
   if(!cloud.isReadyFor(user.id))throw new Error("Hesap verileri bulutla eşitleniyor. Birkaç saniye sonra tekrar dene.");
   if(!setFields(a))throw new Error("Tarla yerel kayda yazılamadı.");
   renderFields();renderSeason();
   await cloud.flush();
   $("fieldForm").reset();window.ekinvyaFieldMap?.clearDraft();window.ekinvyaFieldMap?.refreshSelect();renderFields();renderSeason();closeFieldDialog();toast(editing?"Parsel bilgileri buluta kaydedildi.":boundary?"Tarla ve GeoJSON sınırı Supabase hesabına kaydedildi.":"Tarla Supabase hesabına kaydedildi.");
 } catch(error) {
   setFields(previous);renderFields();toast(error.message||"Tarla buluta kaydedilemedi. Yeniden deneyin.");
 } finally { button.disabled=false;button.textContent=fieldDialogEditId?"Değişiklikleri kaydet":"＋ Tarlayı kaydet"; }
});
function focusField(id){showView("fields");openFieldDialog(String(id))}
window.focusField=focusField;
function drawFieldBoundary(id){showView("fields");if(!window.ekinvyaOpenTarlaHaritaStudyosu?.({mode:"edit",fieldId:id})){openFieldDialog(String(id));$("boundaryStatus").textContent="Seçili tarlanın sınırını çiz veya düzenle; değişiklik otomatik kaydedilir."}}
function geometryCenter(geometry){const polygons=geometry?.type==="Polygon"?[geometry.coordinates]:geometry?.type==="MultiPolygon"?geometry.coordinates:[],points=polygons.flatMap(polygon=>polygon?.[0]||[]).filter(point=>Array.isArray(point)&&Number.isFinite(Number(point[0]))&&Number.isFinite(Number(point[1])));if(!points.length)return null;return{lat:Number((points.reduce((sum,point)=>sum+Number(point[1]),0)/points.length).toFixed(7)),lng:Number((points.reduce((sum,point)=>sum+Number(point[0]),0)/points.length).toFixed(7))}}
function setFieldGeometry(id,geometry,area){const rows=getFields(),field=rows.find(item=>String(item.id)===String(id));if(!field)return;field.geometry=geometry;if(geometry&&Number.isFinite(area)&&area>0)field.area=Number(area.toFixed(2));if(geometry)field.center=geometryCenter(geometry);if(setFields(rows)){renderFields();renderSeason();toast("Tarla sınırı ve alanı bulut kaydına eklendi.")}}
window.ekinvyaSetFieldGeometry=setFieldGeometry;
function setFieldPoint(id,center){const rows=getFields(),field=rows.find(item=>String(item.id)===String(id));if(!field||!Number.isFinite(center?.lat)||!Number.isFinite(center?.lng))return;field.center={lat:center.lat,lng:center.lng};setFields(rows);renderFields()}
window.ekinvyaSetFieldPoint=setFieldPoint;
function showNdvi(id){const field=getFields().find(item=>String(item.id)===String(id));if(!field?.geometry){toast("Önce tarlanın sınırını haritada çiz.");return}window.ekinvyaNdviFieldId=field.id;$("ndviFieldTitle").textContent=`${field.name} · ${fmt(field.area)} da · Sentinel‑2 L2A`;const localDate=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10),now=new Date(),to=localDate(now),fromDate=new Date(now);fromDate.setDate(fromDate.getDate()-90);const from=localDate(fromDate);$("ndviFrom").value=from;$("ndviTo").value=to;$("ndviResults").innerHTML="";$("ndviStatus").textContent=field.ndviHistory?.length?`Son analiz: ${new Date(field.ndviHistory[0].queriedAt).toLocaleString("tr-TR")}. Yeni tarih aralığı için analiz başlat.`:"Uydu analizi için bir tarih aralığı seçip başlat.";showView("ndvi")}
$("ndviForm").addEventListener("submit",async event=>{event.preventDefault();const field=getFields().find(item=>String(item.id)===String(window.ekinvyaNdviFieldId));if(!field?.geometry){toast("Analiz için tarla sınırı bulunamadı.");return}const from=$("ndviFrom").value,to=$("ndviTo").value,button=$("ndviRun"),status=$("ndviStatus");if(!from||!to||from>to){status.textContent="Tarih aralığını kontrol et.";return}button.disabled=true;status.textContent="Copernicus Sentinel‑2 verisi aranıyor. Bu işlem biraz sürebilir…";$("ndviResults").innerHTML="";try{const client=window.ekinvyaSupabaseClient;if(!client)throw new Error("Supabase oturumu bulunamadı. Yeniden giriş yap.");const {data:{session}}=await client.auth.getSession();if(!session?.access_token)throw new Error("Oturum süresi dolmuş. Yeniden giriş yap.");const response=await fetch("/api/ndvi",{method:"POST",headers:{"Content-Type":"application/json","Authorization":`Bearer ${session.access_token}`},body:JSON.stringify({geometry:field.geometry,from,to})});const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||"Sentinel‑2 verisi alınamadı.");const observations=Array.isArray(result.observations)?result.observations:[];if(!observations.length){status.textContent="Bu tarih aralığında bulutsuz geçerli Sentinel‑2 ölçümü bulunamadı. Tarih aralığını genişletip yeniden dene.";return}const current=getFields(),target=current.find(item=>String(item.id)===String(field.id));if(target){target.ndviHistory=[{queriedAt:new Date().toISOString(),from,to,source:"Sentinel-2 L2A",observations},...(target.ndviHistory||[])].slice(0,20);setFields(current);renderFields()}const latest=observations[observations.length-1];status.textContent=`${observations.length} geçerli 10 günlük gözlem bulundu · En son dönem ortalaması NDVI ${latest.mean.toFixed(3)}.`;$("ndviResults").innerHTML=`<div class="ndvi-summary"><div><span>Son gözlem ortalaması</span><strong>${latest.mean.toFixed(3)}</strong></div><div><span>Dönem minimumu</span><strong>${latest.min.toFixed(3)}</strong></div><div><span>Dönem maksimumu</span><strong>${latest.max.toFixed(3)}</strong></div><div><span>Geçerli piksel</span><strong>${latest.sampleCount.toLocaleString("tr-TR")}</strong></div></div><div class="ndvi-table-wrap"><table class="ndvi-table"><thead><tr><th>Gözlem dönemi</th><th>Ortalama NDVI</th><th>Min / Maks</th><th>Geçerli piksel</th><th>Bulut dışı veri</th></tr></thead><tbody>${observations.slice().reverse().map(item=>`<tr><td>${new Date(item.from).toLocaleDateString("tr-TR")} – ${new Date(item.to).toLocaleDateString("tr-TR")}</td><td><strong>${item.mean.toFixed(3)}</strong><div class="ndvi-bar"><i style="width:${Math.max(2,Math.min(100,(item.mean+1)*50))}%"></i></div></td><td>${item.min.toFixed(3)} / ${item.max.toFixed(3)}</td><td>${item.sampleCount.toLocaleString("tr-TR")}</td><td>${item.noDataCount.toLocaleString("tr-TR")}</td></tr>`).join("")}</tbody></table></div>`}catch(error){status.textContent=error.message;console.error("Sentinel‑2 NDVI analizi başarısız:",error)}finally{button.disabled=false}});
function deleteField(id){if(deleteField.p!==id){deleteField.p=id;toast("Silmek için Sil düğmesine tekrar bas.");return}deleteField.p=null;setFields(getFields().filter(f=>f.id!==id));setCosts(getCosts().filter(c=>c.fieldId!==id));renderFields();renderSeason();toast("Tarla kaydı silindi.");}
function useFieldForNpk(id){const f=getFields().find(x=>x.id===id);if(!f)return;$("plant").value=f.crop||"";$("area").value=String(f.area).replace(".",",");calc();showView("npk");toast(`${f.name} için NPK hesabı hazırlandı.`);}

const PRICE_KEY="tarla360_prices_v1",SCEN_KEY="tarla360_scen_v1";
function getPrices(){try{return JSON.parse(localStorage.getItem(PRICE_KEY)||"{}")}catch(e){return{}}}
function setPrices(o){try{localStorage.setItem(PRICE_KEY,JSON.stringify(o));window.ekinvyaCloud?.queueSave();return true}catch(e){toast("Fiyat kaydedilemedi.");return false}}
function getScen(){try{return JSON.parse(localStorage.getItem(SCEN_KEY)||"[]")}catch(e){return[]}}
function setScen(a){try{localStorage.setItem(SCEN_KEY,JSON.stringify(a));window.ekinvyaCloud?.queueSave();return true}catch(e){toast("Senaryo kaydedilemedi.");return false}}
function unitKg(p){if(!p||!(p.v>0))return null;return p.u==="ton"?p.v/1000:p.u==="bag"?p.v/50:p.v}
function costOf(d){if(!d)return {tot:null,per:null,perNut:null,miss:[]};const pr=getPrices();let tot=0;const miss=[];d.rows.forEach(r=>{if(!(r.q>0))return;const k=unitKg(pr[r.name]);if(k==null){if(!miss.includes(r.name))miss.push(r.name)}else tot+=k*r.q});const ok=!miss.length&&d.area>0,per=ok?tot/d.area:null,nut=d.N+d.P+d.K;return{tot:ok?tot:null,per,perNut:ok&&nut>0?per/nut:null,miss}}
function updCostStat(d){}
function renderPrices(){const pr=getPrices();$("priceBody").innerHTML=PRESETS.map((x,i)=>{const p=pr[x.name]||{v:"",u:"kg"},k=unitKg(p);return `<tr data-i="${i}"><td>${x.name}</td><td><input class="pv" inputmode="decimal" style="width:90px;text-align:right;padding:7px;border:1px solid #dfe7de;border-radius:8px" value="${p.v||""}"></td><td><select class="pu" style="padding:7px;border:1px solid #dfe7de;border-radius:8px"><option value="kg">₺/kg</option><option value="bag"${p.u==="bag"?" selected":""}>₺/çuval (50 kg)</option><option value="ton"${p.u==="ton"?" selected":""}>₺/ton</option></select></td><td class="pk">${k==null?"—":fmt(k)}</td></tr>`}).join("")}
function renderCost(){if(!$("priceBody").children.length)renderPrices();renderCostResults()}
function renderCostResults(){
 const d=calc(),c=costOf(d);
 $("cTotal").textContent=c.tot==null?"—":`${fmt(c.tot)} ₺`;$("cPer").textContent=c.per==null?"—":fmt(c.per);$("cNut").textContent=c.perNut==null?"—":fmt(c.perNut);
 if(d) $("cInfo").textContent=`${d.plant} · ${fmt(d.area)} da · N ${fmt(d.N)} / P₂O₅ ${fmt(d.P)} / K₂O ${fmt(d.K)} kg/da`+(c.miss.length?` · Fiyatı girilmemiş: ${c.miss.join(", ")}`:"");
 const sc=getScen().map(s=>({s,c:costOf(s)})),vals=sc.map(x=>x.c.per).filter(v=>v!=null),min=vals.length?Math.min(...vals):null;
 $("scenBody").innerHTML=sc.length?sc.map(({s,c})=>`<tr><td>${escapeHtml(s.name)}<br><small style="color:var(--muted)">${escapeHtml(s.plant)} · ${fmt(s.area)} da${c.miss.length?" · fiyat eksik":""}</small></td><td>${fmt(s.N)}/${fmt(s.P)}/${fmt(s.K)}</td><td>${fmt(s.area>0?s.total/s.area:0)}</td><td>${c.per==null?"—":fmt(c.per)}</td><td>${c.tot==null?"—":fmt(c.tot)}</td><td>${c.perNut==null?"—":fmt(c.perNut)}</td><td>${c.per==null||min==null?"—":(c.per===min?`<span class="pill">En ucuz</span>`:`+${fmt(c.per-min)}`)}</td><td><button class="secondary" onclick="delScen(${s.id})">Sil</button></td></tr>`).join(""):`<tr><td colspan="8" class="emptyhint">Henüz senaryo yok. NPK hesabını yapıp “Senaryo olarak kaydet” ile ekle.</td></tr>`;
}
function delScen(id){setScen(getScen().filter(s=>s.id!==id));renderCostResults()}
$("priceBody").addEventListener("input",e=>{const tr=e.target.closest("tr");if(!tr)return;const name=PRESETS[+tr.dataset.i].name,pr=getPrices();pr[name]={v:EkinvyaNpk.parseNumber(tr.querySelector(".pv").value)||0,u:tr.querySelector(".pu").value};setPrices(pr);const k=unitKg(pr[name]);tr.querySelector(".pk").textContent=k==null?"—":fmt(k);renderCostResults()});
$("saveScen").addEventListener("click",()=>{const d=calc();if(!d){toast("Önce NPK hesabını yap.");return}const a=getScen();a.push({id:Date.now(),name:$("scenName").value.trim()||`Senaryo ${a.length+1}`,plant:d.plant,area:d.area,rows:d.rows,N:d.N,P:d.P,K:d.K,total:d.total});if(setScen(a)){$("scenName").value="";renderCostResults();toast("Senaryo kaydedildi.")}});
const COST_KEY="tarla360_costs_v1",CATS=["Taban gübresi","Üst gübre","Yaprak gübresi","İlaç (genel)","Herbisit","Fungisit","İnsektisit","Tohum","Mazot / Yakıt","İşçilik","Sulama","Kira","Makine / Hizmet","Nakliye","Diğer"];
function getCosts(){try{return JSON.parse(localStorage.getItem(COST_KEY)||"[]")}catch(e){return[]}}
window.ekinvyaGetCosts=getCosts;
function setCosts(a){try{localStorage.setItem(COST_KEY,JSON.stringify(a));window.ekinvyaCloud?.queueSave();window.dispatchEvent(new CustomEvent("ekinvya:costs-updated"));return true}catch(e){toast("Maliyet kaydedilemedi. Tarayıcı depolamasını kontrol et.");return false}}
window.ekinvyaSetCosts=setCosts;
let curField=null,selYear="";
const yearOf=d=>parseInt(String(d).slice(0,4),10)||0;
const money=v=>`${fmt(v)} ₺`;
const todayStr=()=>new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
const fieldLabel=f=>[(f.ada||f.parsel)?`Ada ${f.ada||"-"} / Parsel ${f.parsel||"-"}`:"",f.crop].filter(Boolean).map(escapeHtml).join(" · ");
const SEASON_DATA_KEY="tarla360_season_data_v1";
const seasonModel=window.EkinvyaSeasonModel;
const OPERATION_KEY="tarla360_operations_v1";
function getSeasonData(){try{return JSON.parse(localStorage.getItem(SEASON_DATA_KEY)||"{}")}catch(e){return{}}}
function setSeasonData(o){try{localStorage.setItem(SEASON_DATA_KEY,JSON.stringify(o));window.ekinvyaCloud?.queueSave();return true}catch(e){toast("Sezon bilgileri kaydedilemedi.");return false}}
function getOperations(){try{return JSON.parse(localStorage.getItem(OPERATION_KEY)||"[]")}catch(e){return[]}}
function setOperations(a){try{localStorage.setItem(OPERATION_KEY,JSON.stringify(a));window.ekinvyaCloud?.queueSave();return true}catch(e){toast("İşlem kaydedilemedi.");return false}}
window.ekinvyaGetOperations=getOperations;
window.ekinvyaSetOperations=setOperations;
window.ekinvyaSyncCostLedgerChange=function(cost,deleted=false){
 const operations=getOperations(),linked=operations.filter(row=>String(row.costId)===String(cost?.id));
 if(!linked.length)return true;
 const next=operations.map(row=>String(row.costId)!==String(cost.id)?row:deleted
  ?{...row,cost:0,costId:null}
  :{...row,cost:num(cost.amount),date:cost.date||row.date,seasonId:normalizeSeasonId(cost.seasonId)||recordSeasonId(cost)});
 return setOperations(next);
};
function normalizeSeasonId(value){return seasonModel.normalizeSeasonId(value)}
function defaultSeasonId(date=new Date()){return seasonModel.defaultSeasonId(date)}
function seasonLabel(seasonId){return seasonModel.seasonLabel(seasonId)}
function seasonSortValue(seasonId){return seasonModel.seasonSortValue(seasonId)}
function seasonKey(fieldId,seasonId){return seasonModel.seasonKey(fieldId,seasonId)}
function fieldSeasonId(field){return seasonModel.fieldSeasonId(field)}
function recordSeasonId(record){return seasonModel.recordSeasonId(record,getFields())}
function getSeasonOptions(fieldId){return seasonModel.seasonOptions({fieldId,fields:getFields(),costs:getCosts(),operations:getOperations(),seasonData:getSeasonData()})}
function seasonDataFor(fieldId,seasonId){return seasonModel.seasonDataFor(fieldId,seasonId,getSeasonData())}
function saveSeasonData(fieldId,seasonId,data){
 const all=getSeasonData(),key=seasonKey(fieldId,seasonId),range=String(seasonId).match(/^(\d{4})\/(\d{4})$/);
 const legacy=range?all[seasonKey(fieldId,range[1])]||{}:{};
 all[key]={...legacy,...(all[key]||{}),...data};
 return setSeasonData(all);
}
function getSeasonCosts(fieldId,seasonId){return getCosts().filter(row=>String(row.fieldId??row.parcelId??row.parcel_id)===String(fieldId)&&recordSeasonId(row)===String(seasonId))}
function getSeasonOperations(fieldId,seasonId){return getOperations().filter(row=>String(row.fieldId??row.parcelId??row.parcel_id)===String(fieldId)&&recordSeasonId(row)===String(seasonId))}
const incomeTypes=seasonModel.incomeTypes;
function getSeasonSummary(fieldId,seasonId){
 return seasonModel.summarize({fieldId,seasonId,fields:getFields(),costs:getCosts(),operations:getOperations(),seasonData:getSeasonData()});
}window.ekinvyaGetSeasonOptions=getSeasonOptions;
window.ekinvyaRecordSeasonId=recordSeasonId;
window.ekinvyaSeasonLabel=seasonLabel;
window.ekinvyaGetSeasonSummary=getSeasonSummary;
window.ekinvyaGetSeasonData=()=>getSeasonData();
function selectedSeasonYear(){return normalizeSeasonId($("siYear").value)||selYear||defaultSeasonId()}
function openField(id){const field=getFields().find(row=>String(row.id)===String(id));curField=field?.id??id;const options=getSeasonOptions(curField);selYear=fieldSeasonId(field)||options[0]||defaultSeasonId();renderSeason();window.scrollTo({top:0})}
$("selectedFieldOverview").addEventListener("click",event=>{const button=event.target.closest("[data-selected-field-action]");if(!button||!curField)return;const action=button.dataset.selectedFieldAction;if(action==="boundary")drawFieldBoundary(curField);else if(action==="ndvi")showNdvi(curField);else if(action==="cost")window.ekinvyaOpenFarmCostDialog?.(curField);else if(action==="costs")showView("costs")});
function closeField(){curField=null;renderSeason()}
function pickYear(seasonId){selYear=normalizeSeasonId(seasonId)||String(seasonId);$("siYear").value=selYear;renderSeason()}
function delCost(id){const cost=getCosts().find(row=>String(row.id)===String(id)),previousOps=getOperations();if(setCosts(getCosts().filter(c=>String(c.id)!==String(id)))){if(cost&&!window.ekinvyaSyncCostLedgerChange(cost,true))setOperations(previousOps);renderSeason();window.ekinvyaRenderFarmCosts?.();renderFields()}}
function renderSeason(){
 const fields=getFields(),current=defaultSeasonId(),currentYearCosts=getCosts().filter(cost=>recordSeasonId(cost)===current);
 $("statCost").textContent=money(currentYearCosts.reduce((s,c)=>s+num(c.amount),0));
 $("statCostHint").textContent=currentYearCosts.length?`${seasonLabel(current)} · ${currentYearCosts.length} kayıtlı gider`:`${seasonLabel(current)} için gider kaydı yok`;
 if(curField&&!fields.some(f=>String(f.id)===String(curField)))curField=null;
 $("seasonList").hidden=!!curField;$("seasonDetail").hidden=!curField;
 if(!curField){
  $("seasonFields").innerHTML=fields.length?fields.map(f=>{const season=fieldSeasonId(f)||current,t=getSeasonCosts(f.id,season).reduce((s,c)=>s+num(c.amount),0);return `<button class="quickitem season-field-option" type="button" data-open-season-field="${escapeHtml(f.id)}"><span class="quickicon" aria-hidden="true">🌾</span><span class="season-field-copy"><strong>${escapeHtml(f.name)} · ${fmt(f.area)} da</strong><small>${fieldLabel(f)||"Ada / parsel girilmedi"} · ${seasonLabel(season)} gideri: ${money(t)}</small></span><span class="arrow" aria-hidden="true">›</span></button>`}).join(""):`<div class="emptyhint">Henüz tarla yok. Yukarıdan ilk tarlanı ekle.</div>`;
  return}
 const f=fields.find(x=>String(x.id)===String(curField));if(!f)return;
 const options=getSeasonOptions(curField);if(!options.includes(selYear))selYear=fieldSeasonId(f)||options[0]||current;
 const seasonId=selYear,seasonCosts=getSeasonCosts(curField,seasonId),summary=getSeasonSummary(curField,seasonId);
 $("sdTitle").textContent=f.name;$("sdSub").innerHTML=`${fieldLabel(f)||"Ada / parsel girilmedi"} · ${fmt(f.area)} da`;
 const activeCrop=seasonDataFor(curField,seasonId).crop||((fieldSeasonId(f)===seasonId)?f.crop:"");
 const latest=f.ndviHistory?.[0],latestObservation=latest?.observations?.at(-1),cropIcon={"Buğday":"🌾","Arpa":"🌿","Kanola":"🌼","Ayçiçeği":"🌻","Mısır":"🌽"}[activeCrop]||"🌱";
 $("selectedFieldOverview").innerHTML=`<div class="selected-field-map-wrap"><button type="button" class="selected-field-map" data-selected-field-action="boundary" aria-label="${escapeHtml(f.name)} sınırını düzenle">${fieldPreview(f.geometry)}</button><span class="field-state-pill ${f.geometry?"is-ready":"is-pending"}">${f.geometry?"GeoJSON sınırı kayıtlı":"Sınır henüz çizilmedi"}</span></div><div class="selected-field-info"><div class="eyebrow">PARSEL ÖZETİ · ${escapeHtml(seasonLabel(seasonId))}</div><h2>${escapeHtml(f.name)}</h2><p>${escapeHtml(f.location||"Konum eklenmedi")} · ${escapeHtml(fieldLabel(f)||"Ada / parsel bilgisi yok")}</p><div class="selected-field-facts"><div><span>ÜRETİM ALANI</span><strong>${fmt(f.area)} da</strong><small>${fmt(num(f.area)/10,2)} ha</small></div><div><span>ÜRÜN · ${escapeHtml(seasonLabel(seasonId))}</span><strong>${cropIcon} ${escapeHtml(activeCrop||"Ürün seçilmedi")}</strong><small>${escapeHtml(seasonId)}</small></div><div><span>SENTINEL‑2 NDVI</span><strong>${latestObservation&&Number.isFinite(Number(latestObservation.mean))?Number(latestObservation.mean).toFixed(3):"—"}</strong><small>${latest?`Son sorgu ${new Date(latest.queriedAt).toLocaleDateString("tr-TR")}`:"Gerçek analiz henüz yok"}</small></div></div>${f.notes?`<p class="selected-field-notes">${escapeHtml(f.notes)}</p>`:""}<div class="selected-field-actions"><button class="primary" type="button" data-selected-field-action="boundary">${f.geometry?"Sınırı düzenle":"Haritada sınır çiz"}</button><button class="secondary" type="button" data-selected-field-action="ndvi"${f.geometry?"":" disabled"}>NDVI analizi</button><button class="secondary" type="button" data-selected-field-action="cost">Bu parsele gider ekle</button><button class="secondary" type="button" data-selected-field-action="costs">Maliyet tablosu</button></div></div>`;
 $("seasonRecordScope").textContent=`Kayıt kapsamı: ${f.name} · ${seasonLabel(seasonId)}. Bu ekrandan eklenen işlem, gider ve gelirler bu tarlaya ve sezona bağlanır.`;
 $("sdYearTag").textContent=seasonLabel(seasonId).toLocaleUpperCase("tr-TR");
 $("sdTotal").textContent=money(summary.totalCost);$("sdPer").textContent=summary.costPerDa==null?"Alan eksik":fmt(summary.costPerDa);$("sdCount").textContent=seasonCosts.length;
 $("sdYears").innerHTML=options.map(id=>{const row=getSeasonSummary(curField,id);return `<tr${id===seasonId?` style="background:#f2f8f3"`:""}><td>${escapeHtml(seasonLabel(id))}</td><td>${fmt(row.totalCost)}</td><td>${row.costPerDa==null?"Alan eksik":`${fmt(row.costPerDa)} ₺/da`}</td><td><button class="secondary" type="button" data-pick-season="${escapeHtml(id)}" aria-label="${escapeHtml(seasonLabel(id))} sezonunu göster"${id===seasonId?" aria-current=\"true\"":""}>${id===seasonId?"Seçili":"Göster"}</button></td></tr>`}).join("");
 $("sdLedgerTitle").textContent=`${seasonLabel(seasonId)} gider kayıtları`;
 const rows=seasonCosts.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date)));
 $("sdRows").innerHTML=rows.length?rows.map(c=>`<tr><td>${c.date?new Date(`${c.date}T12:00:00`).toLocaleDateString("tr-TR"):"—"}</td><td>${escapeHtml(seasonLabel(recordSeasonId(c)))}</td><td>${escapeHtml(c.cat||"Diğer")}</td><td style="text-align:left">${escapeHtml(c.desc||"")}</td><td>${money(c.amount)}</td><td><button class="secondary" type="button" data-season-cost-edit="${escapeHtml(c.id)}" aria-label="${escapeHtml(c.cat||"Diğer")} giderini düzenle">Düzenle</button><button class="farm-cost-delete" type="button" data-season-cost-delete="${escapeHtml(c.id)}" aria-label="${escapeHtml(c.cat||"Diğer")} giderini sil">Sil</button></td></tr>`).join(""):`<tr><td colspan="6" class="emptyhint">Bu sezonda henüz gider kaydı yok.</td></tr>`;
 const by={};seasonCosts.forEach(c=>by[c.cat||"Diğer"]=(by[c.cat||"Diğer"]||0)+num(c.amount));
 $("sdCats").innerHTML=summary.totalCost>0?Object.entries(by).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;font-size:12px"><span>${escapeHtml(k)}</span><span>${money(v)} · ${summary.costPerDa==null?"Alan eksik":`${fmt(v/f.area)} ₺/da`} · %${fmt(v/summary.totalCost*100)}</span></div><div style="height:6px;border-radius:4px;background:var(--mint);margin-top:5px"><div style="height:6px;border-radius:4px;background:var(--green2);width:${v/summary.totalCost*100}%"></div></div></div>`).join(""):"";
 const seasonSelect=$("siYear");seasonSelect.innerHTML=options.map(id=>`<option value="${escapeHtml(id)}">${escapeHtml(seasonLabel(id))}</option>`).join("");seasonSelect.value=seasonId;
 $("operationSeasonTag").textContent=seasonLabel(seasonId).toLocaleUpperCase("tr-TR");
 loadSeasonInfo();
 renderOperations();
 renderProfitability();
}
$("seasonFields").addEventListener("click",event=>{const button=event.target.closest("[data-open-season-field]");if(button)openField(button.dataset.openSeasonField)});
$("sdYears").addEventListener("click",event=>{const button=event.target.closest("[data-pick-season]");if(button)pickYear(button.dataset.pickSeason)});
$("sdRows").addEventListener("click",event=>{const edit=event.target.closest("[data-season-cost-edit]"),remove=event.target.closest("[data-season-cost-delete]");if(edit)window.ekinvyaOpenFarmCostDialog?.(curField,edit.dataset.seasonCostEdit);if(remove)delCost(remove.dataset.seasonCostDelete)});
$("cCat").innerHTML=CATS.map(c=>`<option>${c}</option>`).join("");$("cDate").value=todayStr();
$("opDate").value=todayStr();
window.ekinvyaDeleteParcelData=async function(parcelId){
 const id=String(parcelId),previous={fields:getFields(),costs:getCosts(),operations:getOperations(),seasonData:getSeasonData(),curField};
 const nextFields=previous.fields.filter(field=>String(field.id)!==id);
 const nextCosts=previous.costs.filter(cost=>String(cost.fieldId??cost.parcelId??cost.parcel_id)!==id);
 const nextOperations=previous.operations.filter(operation=>String(operation.fieldId??operation.parcelId??operation.parcel_id)!==id);
 const nextSeasonData=Object.fromEntries(Object.entries(previous.seasonData).filter(([key])=>!key.startsWith(`${id}_`)&&key!==id));
 const saved=[setFields(nextFields),setCosts(nextCosts),setOperations(nextOperations),setSeasonData(nextSeasonData)].every(Boolean);
 if(!saved){setFields(previous.fields);setCosts(previous.costs);setOperations(previous.operations);setSeasonData(previous.seasonData);throw new Error("Parsel verileri cihazda güncellenemedi. Yeniden deneyin.")}
 if(String(curField)===id)curField=null;
 renderFields();renderSeason();
 try{
  await window.ekinvyaCloud?.flush();
 }catch(error){
  setFields(previous.fields);setCosts(previous.costs);setOperations(previous.operations);setSeasonData(previous.seasonData);curField=previous.curField;renderFields();renderSeason();
  try{await window.ekinvyaCloud?.flush()}catch{}
  throw new Error("Parsel buluta silinemedi; kayıt geri yüklendi. Bağlantıyı kontrol edip yeniden deneyin.");
 }
 return true;
};
const aiConversation=[];
const aiDisplayMessages=[];
let selectedAiImage=null;
function getAiParcels(){
 const current=window.ekinvyaGetParcels?.();
 const fields=Array.isArray(current)&&current.length?current:getFields();
 return Array.isArray(fields)?fields:[];
}
function renderAiParcelOptions(){
 const select=$("aiParcelSelect");if(!select)return;
 const selected=select.value,parcels=getAiParcels();
 select.replaceChildren(new Option("Genel danışma",""));
 parcels.forEach((parcel,index)=>{
  const id=String(parcel.id??parcel.parcel_id??parcel.uuid??`parcel-${index}`);
  const area=Number(String(parcel.areaDecare??parcel.area_decare??parcel.area_dekar??parcel.area??"").replace(",","."));
  const name=String(parcel.name||parcel.parcel_name||parcel.title||`Parsel ${index+1}`);
  select.add(new Option(`${name}${area>0?` · ${area.toLocaleString("tr-TR")} da`:""}`,id));
 });
 select.value=parcels.some(parcel=>String(parcel.id??parcel.parcel_id??parcel.uuid)==selected)?selected:"";
}
window.addEventListener("ekinvya:fields-updated",renderAiParcelOptions);
window.addEventListener("ekinvya:parcels-updated",renderAiParcelOptions);
renderAiParcelOptions();
function buildAiContext(parcelId){
 if(!parcelId)return null;
 const field=getAiParcels().find((parcel,index)=>String(parcel.id??parcel.parcel_id??parcel.uuid??`parcel-${index}`)===String(parcelId));
 if(!field)return null;
 const history=Array.isArray(field.ndviHistory)?field.ndviHistory:[];
 const observations=history.flatMap(batch=>Array.isArray(batch.observations)?batch.observations:[]);
 const lastObservation=observations.at(-1);
 const ndviValue=Number(lastObservation?.indices?.NDVI?.mean??lastObservation?.NDVI?.mean??lastObservation?.mean);
 return{
  parcel:{name:String(field.name||field.parcel_name||field.title||"Parsel").slice(0,80),areaDecare:Number(String(field.areaDecare??field.area_decare??field.area_dekar??field.area??"").replace(",","."))||null,crop:String(field.crop||field.crop_type||field.product||"").slice(0,60)||null,plantingDate:field.plantingDate||field.planting_date||field.sowing_date||null,location:String(field.location||field.village||field.neighborhood||field.mahalle||"").slice(0,100)||null,soilType:field.soilType||field.soil_type||null,farmingType:field.farmingType||field.farming_type||null,season:field.season||field.season_year||null},
  ndvi:Number.isFinite(ndviValue)?{value:ndviValue,source:lastObservation?.source||history.at(-1)?.source||"Sentinel-2 L2A",observedAt:lastObservation?.from||lastObservation?.date||lastObservation?.queriedAt||history.at(-1)?.queriedAt||null}:null
 };
}
function renderAiMessages(){
 const list=$("aiMessages");list.replaceChildren();
 if(!aiDisplayMessages.length){
  const welcome=document.createElement("div");welcome.className="ai-welcome";
  const mark=document.createElement("span");mark.className="ai-welcome-mark";mark.setAttribute("aria-hidden","true");mark.textContent="✦";
  const title=document.createElement("h3");title.textContent="Üretimini birlikte değerlendirelim";
  const copy=document.createElement("p");copy.textContent="Gerçek parsel ve sezon verilerinden yararlanabilirim. Soru gönderilmeden önce hangi verilerin paylaşılacağını aşağıdan seçebilirsin.";
  const suggestions=document.createElement("div");suggestions.className="ai-suggestions";
  [["Yaprak / saha fotoğrafı","Fotoğraf eklediysem görülebilir belirtileri değerlendir; eklemediysem önce bitkinin hangi açıdan fotoğraflanması gerektiğini söyle. Kesin teşhis koyma, olası nedenleri ve saha kontrollerini sırala."],["NDVI yorumu","Varsa seçili parselin son NDVI ölçümünü tarih ve ölçüm sınırlarıyla yorumla; tek başına verim veya hastalık sonucu çıkarma."],["Sulama ihtiyacı","Varsa seçili parsel için sulama kararını değerlendirmem için ürün, gelişme dönemi, son yağış ve eksik bilgileri sor; hava tahminini gerçek toprak nemi gibi sunma."],["Gübreleme planı","Varsa seçili parselin ürün ve sezon bilgisine göre gerekli toprak analizi ve bitki dönemi bilgilerini açıkla; analiz olmadan doz yazma."],["Haftalık işlerim","Parsellerime ve kayıtlı sezon bilgilerine göre bu hafta hangi işleri kontrol etmeliyim?"],["Maliyet özeti","Kayıtlı giderlerimi parsellerime göre özetle; eksik olabilecek maliyet kalemlerini sor."]].forEach(([label,prompt])=>{const button=document.createElement("button");button.type="button";button.className="ai-suggestion";button.dataset.aiPrompt=prompt;button.textContent=label;suggestions.append(button)});
  welcome.append(mark,title,copy,suggestions);list.append(welcome);return;
 }
 aiDisplayMessages.forEach(message=>{const article=document.createElement("article");article.className=`ai-message ${message.role}${message.pending?" pending":""}`;const label=document.createElement("span");label.className="ai-message-label";label.textContent=message.role==="user"?"Sen":"Ekinvya AI";const bubble=document.createElement("div");bubble.className="ai-message-bubble";bubble.textContent=message.pending?"Gemini yanıt hazırlıyor…":message.content;if(message.pending){const dots=document.createElement("span");dots.className="ai-loading-dots";dots.setAttribute("aria-hidden","true");dots.innerHTML="<i></i><i></i><i></i>";bubble.prepend(dots)}article.append(label,bubble);list.append(article)});
 list.scrollTop=list.scrollHeight;
}
function formatGeminiModelName(model){const name=String(model||"").replace(/^gemini-/i,"").replace(/-/g," ").trim().split(/\s+/).filter(Boolean).map(part=>part[0].toUpperCase()+part.slice(1)).join(" ");return name?`Gemini ${name}`:"Gemini Flash"}
async function fetchAiWithTimeout(url,options){const controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),25000);try{const response=await fetch(url,{...options,signal:controller.signal});let result;try{result=await response.json()}catch(error){if(controller.signal.aborted)throw error;result={}}return{response,result}}catch(error){if(error?.name==="AbortError")throw new Error("AI yanıtı 25 saniyede alınamadı. Yeniden deneyin.");throw error}finally{window.clearTimeout(timer)}}
function setAiStatus(message,state="ready"){$("aiStatus").textContent=message;$("aiStatus").dataset.state=state}
$("aiForm").addEventListener("submit",async event=>{
 event.preventDefault();const content=$("aiPrompt").value.trim()||(selectedAiImage?"Bu bitki veya yaprak fotoğrafında görülen belirtileri ihtiyatlı biçimde yorumla.":"");if(!content)return;
 const selectedParcelId=$("aiParcelSelect").value;
 const button=$("aiSendButton"),input=$("aiPrompt"),userMessage={role:"user",content},pendingMessage={role:"assistant",content:"Yanıt hazırlanıyor…",pending:true};
 aiDisplayMessages.push(userMessage,pendingMessage);renderAiMessages();setAiStatus("Gemini Flash modelleri deneniyor…","busy");button.disabled=true;input.disabled=true;$("aiParcelSelect").disabled=true;
 try{
  const client=window.ekinvyaSupabaseClient;if(!client)throw new Error("Ekinvya oturum bağlantısı bulunamadı. Yeniden giriş yap.");
  const {data:{session},error}=await client.auth.getSession();if(error||!session?.access_token)throw new Error("Oturum süresi dolmuş. Ekinvya hesabına yeniden giriş yap.");
  const messages=[...aiConversation.slice(-6),userMessage];
  const parcelContext=buildAiContext(selectedParcelId);
  const {response,result}=await fetchAiWithTimeout("/api/ai-assistant",{method:"POST",headers:{"Content-Type":"application/json","Authorization":`Bearer ${session.access_token}`},body:JSON.stringify({messages,parcelContext,image:selectedAiImage?{mimeType:selectedAiImage.mimeType,data:selectedAiImage.data}:null})});
  if(!response.ok)throw new Error(result.error||"AI yanıtı alınamadı.");
  const answer=String(result.answer||result.reply||"").trim();if(!answer)throw new Error("AI boş yanıt verdi. Yeniden dene.");
  const modelName=formatGeminiModelName(result.model);$("aiModelName").textContent=`${modelName} · Ücretsiz katman`;
  aiConversation.push(userMessage,{role:"assistant",content:answer});aiDisplayMessages[aiDisplayMessages.length-1]={role:"assistant",content:answer};input.value="";$("aiCharacterCount").textContent="0 / 3000";clearAiImage();renderAiMessages();setAiStatus(`Yanıt hazır · ${modelName} · Saha koşullarını doğrula.`);
 }catch(error){aiDisplayMessages[aiDisplayMessages.length-1]={role:"assistant",content:"Yanıt alınamadı. Hata ayrıntısı aşağıda."};renderAiMessages();setAiStatus(error.message||"AI servisine ulaşılamadı.","error")}
 finally{button.disabled=false;input.disabled=false;$("aiParcelSelect").disabled=false;input.focus()}
});
$("aiPrompt").addEventListener("input",()=>{$("aiCharacterCount").textContent=`${$("aiPrompt").value.length} / 3000`});
function clearAiImage(){if(selectedAiImage?.preview)URL.revokeObjectURL(selectedAiImage.preview);selectedAiImage=null;$("aiImageInput").value="";$("aiImagePreview").hidden=true;$("aiImageThumb").removeAttribute("src");$("aiImageName").textContent=""}
async function prepareAiImage(file){
 if(!file||!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Error("JPEG, PNG veya WebP fotoğrafı seç.");
 if(file.size>12_000_000)throw new Error("Fotoğraf 12 MB’tan küçük olmalı.");
 const bitmap=await createImageBitmap(file),scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement("canvas");
 canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",0.78));if(!blob||blob.size>1_000_000)throw new Error("Fotoğraf küçültülemedi. Daha küçük bir görsel seç.");
 const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]||"");reader.onerror=()=>reject(new Error("Fotoğraf okunamadı."));reader.readAsDataURL(blob)});
 if(selectedAiImage?.preview)URL.revokeObjectURL(selectedAiImage.preview);selectedAiImage={mimeType:"image/jpeg",data,name:file.name,preview:URL.createObjectURL(blob)};$("aiImageThumb").src=selectedAiImage.preview;$("aiImageName").textContent=`${file.name} · Gemini’ye gönderilecek`;$("aiImagePreview").hidden=false;
}
$("aiImageInput").addEventListener("change",async event=>{try{await prepareAiImage(event.target.files?.[0])}catch(error){clearAiImage();setAiStatus(error.message,"error")}});
$("aiImageRemove").addEventListener("click",clearAiImage);
$("aiMessages").addEventListener("click",event=>{const button=event.target.closest("[data-ai-prompt]");if(!button)return;$("aiPrompt").value=button.dataset.aiPrompt;$("aiCharacterCount").textContent=`${$("aiPrompt").value.length} / 3000`;$("aiPrompt").focus()});
$("aiClearChat").addEventListener("click",()=>{aiConversation.length=0;aiDisplayMessages.length=0;renderAiMessages();setAiStatus("Sohbet temizlendi. Yeni bir soru sorabilirsin.");$("aiPrompt").focus()});
renderAiMessages();
let activeCultivationFilter="all";
function filterCultivationCards(){
 const query=String($("cultivationSearch")?.value||"").trim().toLocaleLowerCase("tr-TR");let visible=0;
 document.querySelectorAll(".cultivation-card").forEach(card=>{const group=card.dataset.cropGroup|| (card.dataset.crop?.includes("buğday")?"grain":"oilseed");const matchesGroup=activeCultivationFilter==="all"||activeCultivationFilter===group;const matchesText=!query||`${card.dataset.crop||""} ${card.textContent}`.toLocaleLowerCase("tr-TR").includes(query);card.hidden=!(matchesGroup&&matchesText);if(!card.hidden)visible++});
 $("cultivationEmpty").hidden=visible>0;
}
$("cultivationSearch")?.addEventListener("input",filterCultivationCards);
document.querySelectorAll("[data-cultivation-filter]").forEach(button=>button.addEventListener("click",()=>{activeCultivationFilter=button.dataset.cultivationFilter;document.querySelectorAll("[data-cultivation-filter]").forEach(item=>{const active=item===button;item.classList.toggle("active",active);item.setAttribute("aria-pressed",String(active))});filterCultivationCards()}));
function focusDiary(){showView("season");if(curField){setTimeout(()=>{const el=$("operationPanel");if(el)el.scrollIntoView({behavior:"smooth",block:"start"})},80)}else{toast("Önce Sezon Takibi bölümünden bir tarla seç.")}}
function focusProfit(){showView("season");if(curField){setTimeout(()=>{const el=$("profitPanel");if(el)el.scrollIntoView({behavior:"smooth",block:"start"})},80)}else{toast("Önce Sezon Takibi bölümünden bir tarla seç.")}}
function focusSeasonHistory(){showView("season");if(curField){setTimeout(()=>{const el=$("seasonHistoryPanel");if(el)el.scrollIntoView({behavior:"smooth",block:"start"})},80)}else{toast("Önce Sezon Takibi bölümünden bir tarla seç.")}}
function loadSeasonInfo(){
 if(!curField)return;
 const seasonId=selectedSeasonYear(),d=seasonDataFor(curField,seasonId),f=getFields().find(x=>String(x.id)===String(curField));
 const crop=d.crop||((fieldSeasonId(f)===seasonId)?f?.crop:"");
 if(crop&&[...$("siCrop").options].some(o=>o.value===crop))$("siCrop").value=crop;else $("siCrop").selectedIndex=0;
 $("siYear").value=seasonId;
 $("siHarvest").value=d.harvestKg??(d.yieldKgDa&&num(f?.area)?num(d.yieldKgDa)*num(f.area):"");
}
function renderOperations(){
 if(!curField)return;
 const seasonId=selectedSeasonYear(),ops=getSeasonOperations(curField,seasonId).slice().sort((a,b)=>String(b.date).localeCompare(String(a.date)));
 $("operationRows").innerHTML=ops.length?ops.map(o=>{const income=Object.hasOwn(incomeTypes,o.type),value=income?num(o.income??o.cost):num(o.cost),context=`${o.type}: ${o.desc||"işlem"}`;return `<tr><td>${o.date?new Date(`${o.date}T12:00:00`).toLocaleDateString("tr-TR"):"—"}</td><td>${escapeHtml(seasonLabel(recordSeasonId(o)))}</td><td><span class="pill ${income?"income-pill":""}">${escapeHtml(o.type)}</span></td><td style="text-align:left;white-space:normal;min-width:150px">${escapeHtml(o.desc)}</td><td>${o.qty==null||o.qty===""?"—":`${fmt(o.qty)} ${escapeHtml(o.unit||"")}`}</td><td>${value>0?`${money(value)} · ${income?"gelir":"gider"}`:"—"}</td><td><button class="secondary" type="button" data-operation-edit="${escapeHtml(o.id)}" aria-label="${escapeHtml(context)} işlemini düzenle">Düzenle</button><button class="farm-cost-delete" type="button" data-operation-delete="${escapeHtml(o.id)}" aria-label="${escapeHtml(context)} işlemini sil">Sil</button></td></tr>`}).join(""):`<tr><td colspan="7" class="emptyhint">Bu sezonda henüz işlem kaydı yok.</td></tr>`;
}
let editingOperationId=null;
function resetOperationForm(){editingOperationId=null;$("operationForm").reset();$("opDate").value=todayStr();$("opType").value="Ekim";$("opUnit").value="kg/da";$("saveOperationButton").textContent="＋ İşlemi kaydet";$("cancelOperationEdit").hidden=true;updateOperationAmountLabel()}
function updateOperationAmountLabel(){const type=$("opType").value,isIncome=Object.hasOwn(incomeTypes,type);$("opCostLabel").textContent=isIncome?`${type} tutarı (₺, toplam)`:"İşlem gideri (₺, toplam)";$("opCost").placeholder=isIncome?"Örn. 25000":"Örn. 12500";$("opAmount").required=/hasat/i.test(type);if(/hasat/i.test(type))$("opUnit").value="kg toplam";else if(type==="Ürün satışı"||type==="Saman satışı")$("opUnit").value="kg toplam";else if(type==="Destek geliri"||type==="Diğer gelir")$("opUnit").value="—"}
function editOperation(id){const op=getOperations().find(row=>String(row.id)===String(id));if(!op)return;editingOperationId=op.id;$("opDate").value=op.date||todayStr();$("opType").value=op.type||"Diğer";$("opDesc").value=op.desc||"";$("opAmount").value=op.qty??"";$("opUnit").value=op.unit||"kg/da";$("opCost").value=op.income??op.cost??"";updateOperationAmountLabel();$("saveOperationButton").textContent="Değişikliği kaydet";$("cancelOperationEdit").hidden=false;$("opDate").focus()}
function deleteOperation(id){
 const op=getOperations().find(o=>String(o.id)===String(id));if(!op)return;
 const previousOps=getOperations(),previousCosts=getCosts(),nextOps=previousOps.filter(o=>String(o.id)!==String(id));
 const nextCosts=op.costId?previousCosts.filter(c=>String(c.id)!==String(op.costId)):previousCosts;
 if(!setOperations(nextOps)||!setCosts(nextCosts)){setOperations(previousOps);setCosts(previousCosts);toast("İşlem silinemedi; kayıtlar geri yüklendi.");return}
 if(String(editingOperationId)===String(id))resetOperationForm();renderSeason();window.ekinvyaRenderFarmCosts?.();renderFields();toast("İşlem ve bağlı gider güncellendi.");
}
function renderProfitability(){
 if(!curField)return;
 const summary=getSeasonSummary(curField,selectedSeasonYear()),areaReady=summary.area>0;
 $("profitCost").textContent=money(summary.totalCost);$("profitRevenue").textContent=money(summary.income);$("profitNet").textContent=money(summary.net);
 $("profitNetLabel").textContent=summary.hasRecordedIncome?(summary.net>=0?"Kaydedilen gelir ve gider farkı · pozitif":"Kaydedilen gelir ve gider farkı · negatif"):"Kaydedilen gelir ve gider farkı · satış kaydı eksik olabilir";
 $("profitBreakEven").textContent=summary.breakEvenPrice==null?"—":fmt(summary.breakEvenPrice);
 $("profitProductIncome").textContent=money(summary.productIncome);$("profitStrawIncome").textContent=money(summary.strawIncome);$("profitSupportIncome").textContent=money(summary.supportIncome);$("profitOtherIncome").textContent=money(summary.otherIncome);
 $("profitPerDa").textContent=`Dekara maliyet: ${areaReady?`${fmt(summary.totalCost/summary.area)} ₺/da`:"Alan girilmemiş; dekara hesap yapılamıyor"}`;
 $("profitYieldNote").textContent=areaReady?(summary.harvestKg>0?`Hasat ${fmt(summary.harvestKg)} kg · verim ${fmt(summary.yieldKgDa)} kg/da`:"Hasat kaydı yok; dekara verim hesaplanamıyor."):"Alan girilmemiş; dekara verim hesaplanamıyor.";
}

$("createNextSeason").addEventListener("click",()=>{
 if(!curField){toast("Önce bir tarla seç.");return}
 const options=getSeasonOptions(curField),endYears=options.map(id=>{const match=id.match(/^(\d{4})\/(\d{4})$/);return match?Number(match[2]):Number(id)}).filter(Number.isFinite);
 let start=Math.max(new Date().getFullYear(),...endYears),next=`${start}/${start+1}`;
 while(options.includes(next)){start++;next=`${start}/${start+1}`}
 if(!seasonDataFor(curField,next).createdAt&&!saveSeasonData(curField,next,{createdAt:new Date().toISOString(),crop:""})){toast("Yeni sezon cihazda kaydedilemedi.");return}
 selYear=next;renderSeason();toast(`${seasonLabel(next)} açıldı. Önce ürünü ve sezon bilgilerini kaydet.`);
});
$("seasonInfoForm").addEventListener("submit",e=>{
 e.preventDefault();if(!curField){toast("Önce bir tarla seç.");return}
 const seasonId=selectedSeasonYear(),crop=$("siCrop").value,harvestText=$("siHarvest").value,harvestKg=harvestText===""?null:num(harvestText);
 if(harvestKg!=null&&(!Number.isFinite(harvestKg)||harvestKg<0)){toast("Hasat miktarı sıfır veya pozitif olmalı.");return}
 const data={...seasonDataFor(curField,seasonId),crop,harvestKg,updatedAt:new Date().toISOString()};
 if(saveSeasonData(curField,seasonId,data)){
   const fields=getFields(),i=fields.findIndex(f=>f.id===curField);
   if(i>=0&&(!fieldSeasonId(fields[i])||seasonSortValue(seasonId)>=seasonSortValue(fieldSeasonId(fields[i])))){fields[i].crop=crop;fields[i].season=seasonId;setFields(fields);renderFields()}
   selYear=seasonId;renderSeason();window.ekinvyaRenderFarmCosts?.();toast("Sezon bilgileri kaydedildi.");
 }
});
$("siYear").addEventListener("change",()=>{if(!curField)return;selYear=selectedSeasonYear();renderSeason()});
$("opType").addEventListener("change",updateOperationAmountLabel);
$("cancelOperationEdit").addEventListener("click",resetOperationForm);
$("operationRows").addEventListener("click",event=>{const edit=event.target.closest("[data-operation-edit]"),remove=event.target.closest("[data-operation-delete]");if(edit)editOperation(edit.dataset.operationEdit);if(remove)deleteOperation(remove.dataset.operationDelete)});
$("operationForm").addEventListener("submit",e=>{
 e.preventDefault();if(!curField){toast("Önce bir tarla seç.");return}
 const date=$("opDate").value,desc=$("opDesc").value.trim(),amount=num($("opCost").value),type=$("opType").value,seasonId=selectedSeasonYear(),isIncome=Object.hasOwn(incomeTypes,type),qtyText=$("opAmount").value;
 if(!date||!desc){toast("İşlem tarihi ve açıklaması zorunludur.");return}
 if(isIncome&&!(amount>0)){toast("Gelir kaydı için sıfırdan büyük tutar gerekli.");return}
 if(/hasat/i.test(type)&&(!(num(qtyText)>0)||!["kg toplam","kg/da"].includes($("opUnit").value))){toast("Hasat verimi için miktarı kg toplam veya kg/da olarak gir.");return}
 const previousOps=getOperations(),previousCosts=getCosts(),previousSeasonData=getSeasonData(),existing=editingOperationId?previousOps.find(row=>String(row.id)===String(editingOperationId)):null;
 const id=existing?.id??Date.now(),costId=!isIncome&&amount>0?(existing?.costId??`${id}-gider`):null;
 const op={...(existing||{}),id,fieldId:curField,seasonId,date,type,desc,qty:qtyText===""?null:num(qtyText),unit:$("opUnit").value,cost:isIncome?0:amount,income:isIncome?amount:0,costId};
 const nextOps=existing?previousOps.map(row=>String(row.id)===String(id)?op:row):[...previousOps,op];
 const nextCosts=previousCosts.filter(row=>!existing?.costId||String(row.id)!==String(existing.costId));
 if(!isIncome&&amount>0){const cat=type==="Gübreleme"?"Üst gübre":type==="İlaçlama"?"İlaç (genel)":/hasat/i.test(type)?"Makine / Hizmet":type==="İşçilik"?"İşçilik":type==="Sulama"?"Sulama":type==="Nakliye"?"Nakliye":"Diğer";nextCosts.push({id:costId,fieldId:curField,seasonId,date,cat,desc:`İşlem defteri: ${desc}`,amount})}
 let nextSeasonData=previousSeasonData;
 if(isIncome){const key=seasonKey(curField,seasonId),saved=previousSeasonData[key]||{};nextSeasonData={...previousSeasonData,[key]:{...saved,incomeOverrides:{...(saved.incomeOverrides||{}),[type]:true}}}}
 const stored=(isIncome?setSeasonData(nextSeasonData):true)&&setCosts(nextCosts)&&setOperations(nextOps);
 if(!stored){setSeasonData(previousSeasonData);setCosts(previousCosts);setOperations(previousOps);toast("Kayıt kaydedilemedi; önceki veriler korundu.");return}
 selYear=seasonId;resetOperationForm();renderSeason();window.ekinvyaRenderFarmCosts?.();renderFields();toast(isIncome?"Gelir kaydı seçili sezonla kaydedildi.":amount>0?"İşlem ve gider seçili sezonla kaydedildi.":"İşlem seçili sezonla kaydedildi.");
});
$("seasonFieldForm").addEventListener("submit",e=>{e.preventDefault();const name=$("sfName").value.trim(),area=num($("sfArea").value);if(!name||!(area>0)){toast("Tarla adı ve dekar zorunludur.");return}const a=getFields(),id=Date.now();a.unshift({id,name,area,ada:$("sfAda").value.trim(),parsel:$("sfParsel").value.trim(),crop:"",location:"",season:"",notes:"",createdAt:new Date().toISOString()});if(setFields(a)){$("seasonFieldForm").reset();renderFields();openField(id);toast("Tarla kaydedildi. Şimdi maliyetleri girebilirsin.")}});
$("costForm").addEventListener("submit",e=>{e.preventDefault();const amount=num($("cAmt").value),date=$("cDate").value;if(!(amount>0)||!date||!curField){toast("Parsel, sezon, tarih ve geçerli tutar gerekli.");return}const a=getCosts();a.push({id:Date.now(),fieldId:curField,seasonId:selectedSeasonYear(),date,cat:$("cCat").value,desc:$("cDesc").value.trim(),amount});if(setCosts(a)){$("cAmt").value="";$("cDesc").value="";renderSeason();window.ekinvyaRenderFarmCosts?.();toast("Gider seçili tarla ve sezona kaydedildi.")}});
$("npkCostBtn").addEventListener("click",()=>{const f=getFields().find(x=>String(x.id)===String(curField)),c=costOf(calc());if(!f||c.per==null){toast("Önce NPK hesabı yap ve Maliyet & fiyatlar bölümünde gübre fiyatlarını gir.");return}const a=getCosts(),date=$("cDate").value||todayStr();a.push({id:Date.now(),fieldId:f.id,seasonId:selectedSeasonYear(),date,cat:"Gübre",desc:`NPK hesabı (${fmt(c.per)} ₺/da)`,amount:c.per*f.area});if(setCosts(a)){renderSeason();window.ekinvyaRenderFarmCosts?.();toast("NPK gideri seçili sezona eklendi.")}});
 window.ekinvyaRefreshData = function(){renderSaves();renderFields();renderCost();renderSeason();window.dispatchEvent(new CustomEvent("ekinvya:fields-updated"));window.dispatchEvent(new CustomEvent("ekinvya:costs-updated"))};
addFert(5,100);window.ekinvyaRefreshData();

// Installable offline shell. Location and weather APIs still need an internet connection.
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(error => {
      console.info("Ekinvya çevrimdışı önbelleği etkinleştirilemedi:", error);
    });
  });
}
