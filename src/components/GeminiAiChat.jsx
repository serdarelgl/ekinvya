import React, { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Send, Sparkles, Trash2, X } from "lucide-react";

const quickQuestions = [
  "Bu parseldeki ekili ürünü ve varsa gerçek NDVI ölçümünü nasıl yorumlamalıyım?",
  "Önümüzdeki 5 günlük parsel hava tahmini tarla işleri için ne söylüyor?",
  "Ekim tarihime göre bitkinin gelişiminde hangi saha kontrollerini yapmalıyım?",
  "Yüklediğim yaprak fotoğrafında görülen belirtileri ihtiyatlı biçimde yorumla.",
];

async function fetchAiWithTimeout(url, options) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    let result;
    try { result = await response.json(); }
    catch (error) {
      if (controller.signal.aborted) throw error;
      result = {};
    }
    return { response, result };
  } catch (error) {
    if (error?.name === "AbortError") throw new Error("AI yanıtı 25 saniyede alınamadı. Yeniden deneyin.");
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

function formatGeminiModelName(model) {
  const name = String(model || "").replace(/^gemini-/i, "").replace(/-/g, " ").trim()
    .split(/\s+/).filter(Boolean).map(part => part[0].toUpperCase() + part.slice(1)).join(" ");
  return name ? `Gemini ${name}` : "Gemini Flash";
}

function compactWeather(weather) {
  const current = weather?.current;
  if (!current) return null;
  const valueOrNull = value => value == null || !Number.isFinite(Number(value)) ? null : Number(value);
  const daily = weather?.daily;
  return {
    source: "Open-Meteo",
    forecastTime: current.time || null,
    temperatureC: valueOrNull(current.temperature_2m),
    humidityPercent: valueOrNull(current.relative_humidity_2m),
    windKmh: valueOrNull(current.wind_speed_10m),
    precipitationMm: valueOrNull(current.precipitation),
    weatherCode: valueOrNull(current.weather_code),
    nextDays: Array.isArray(daily?.time) ? daily.time.slice(0, 5).map((date, index) => ({
      date,
      minC: valueOrNull(daily.temperature_2m_min?.[index]),
      maxC: valueOrNull(daily.temperature_2m_max?.[index]),
      precipitationProbabilityPercent: valueOrNull(daily.precipitation_probability_max?.[index]),
      precipitationMm: valueOrNull(daily.precipitation_sum?.[index]),
    })) : [],
  };
}

function buildParcelContext(parcel, ndvi, weather) {
  const area = Number(String(parcel.areaDecare ?? parcel.area_decare ?? parcel.area_dekar ?? parcel.area ?? "").replace(",", "."));
  const ndviValue = Number(ndvi?.value);
  return {
    parcel: {
      name: parcel.name || parcel.parcel_name || "Parsel",
      areaDecare: Number.isFinite(area) && area > 0 ? area : null,
      crop: parcel.crop || parcel.crop_type || parcel.product || null,
      plantingDate: parcel.plantingDate || parcel.planting_date || parcel.sowing_date || null,
      location: parcel.location || parcel.village || parcel.neighborhood || parcel.mahalle || null,
      soilType: parcel.soilType || parcel.soil_type || null,
      farmingType: parcel.farmingType || parcel.farming_type || null,
      season: parcel.season || parcel.season_year || null,
    },
    ndvi: Number.isFinite(ndviValue) ? {
      value: ndviValue,
      source: ndvi.source || "Sentinel-2 L2A",
      observedAt: ndvi.observedAt || null,
    } : null,
    weather: compactWeather(weather),
  };
}

async function prepareImage(file) {
  if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("JPEG, PNG veya WebP biçiminde bir fotoğraf seç.");
  if (file.size > 12_000_000) throw new Error("Fotoğraf 12 MB’tan küçük olmalı.");
  if (typeof createImageBitmap !== "function") throw new Error("Bu tarayıcı fotoğrafı küçültemedi. Daha küçük bir JPEG seç.");
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Fotoğraf düzenlenemedi.");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.78));
  if (!blob || blob.size > 1_000_000) throw new Error("Küçültülmüş fotoğraf 1 MB sınırını aştı. Daha küçük bir görsel seç.");
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new Error("Fotoğraf okunamadı."));
    reader.readAsDataURL(blob);
  });
  return { mimeType: "image/jpeg", data, name: file.name, preview: URL.createObjectURL(blob) };
}

export default function GeminiAiChat({ parcel, ndvi = null, weather = null }) {
  const [draft, setDraft] = useState("");
  const [conversation, setConversation] = useState([]);
  const [display, setDisplay] = useState([]);
  const [image, setImage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [modelName, setModelName] = useState("");
  const [status, setStatus] = useState("Hazır · Yanıtları saha koşullarıyla doğrula.");
  const [statusIsError, setStatusIsError] = useState(false);
  const imageInput = useRef(null);
  const sendLock = useRef(false);
  const messageEnd = useRef(null);

  useEffect(() => {
    if (display.length) messageEnd.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [display, busy]);

  useEffect(() => () => {
    if (image?.preview) URL.revokeObjectURL(image.preview);
  }, [image]);

  const removeImage = () => {
    setImage(null);
    if (imageInput.current) imageInput.current.value = "";
  };

  const handleImage = async event => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const prepared = await prepareImage(file);
      setImage(prepared);
      setStatus("Fotoğraf küçültüldü. Yalnızca gönderdiğinde Google Gemini’ye iletilir.");
      setStatusIsError(false);
    } catch (error) {
      setStatus(error.message || "Fotoğraf hazırlanamadı.");
      setStatusIsError(true);
    }
  };

  const sendMessage = async (event, suggestedText = "") => {
    event?.preventDefault?.();
    if (sendLock.current) return;
    const content = (suggestedText || draft).trim() || (image ? "Bu bitki veya yaprak fotoğrafında görülen belirtileri ihtiyatlı biçimde yorumla." : "");
    if (!content) return;
    if (!image && window.ekinvyaDay?.ask(content, parcel.id, true)) {
      setDraft("");
      return;
    }
    sendLock.current = true;
    setBusy(true);
    setStatus("Gemini Flash modelleri deneniyor…");
    setStatusIsError(false);
    const userMessage = { role: "user", content };
    setDisplay(current => [...current, userMessage, { role: "assistant", content: "Yanıt hazırlanıyor…", pending: true }]);

    try {
      const client = window.ekinvyaSupabaseClient;
      if (!client) throw new Error("Ekinvya oturum bağlantısı bulunamadı. Yeniden giriş yap.");
      const { data, error } = await client.auth.getSession();
      const accessToken = data?.session?.access_token;
      if (error || !accessToken) throw new Error("Oturum süresi dolmuş. Ekinvya hesabına yeniden giriş yap.");
      const messages = [...conversation.slice(-6), userMessage];
      const { response, result } = await fetchAiWithTimeout("/api/ai-assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          messages,
          parcelContext: buildParcelContext(parcel, ndvi, weather),
          image: image ? { mimeType: image.mimeType, data: image.data } : null,
        }),
      });
      if (!response.ok) throw new Error(result.error || "AI yanıtı alınamadı.");
      const answer = String(result.answer || result.reply || "").trim();
      if (!answer) throw new Error("AI boş yanıt verdi. Soruyu kısaltıp yeniden dene.");
      const assistantMessage = { role: "assistant", content: answer };
      setConversation(current => [...current, userMessage, assistantMessage]);
      setDisplay(current => [...current.slice(0, -1), assistantMessage]);
      setDraft("");
      removeImage();
      const resolvedModelName = formatGeminiModelName(result.model);
      setModelName(resolvedModelName);
      setStatus(`Yanıt hazır · ${resolvedModelName} · Ürün etiketi ve saha koşullarını doğrula.`);
      setStatusIsError(false);
    } catch (error) {
      setDisplay(current => [...current.slice(0, -1), { role: "assistant", content: error.message || "AI yanıtı alınamadı." }]);
      setStatus(error.message || "AI servisine ulaşılamadı.");
      setStatusIsError(true);
    } finally {
      sendLock.current = false;
      setBusy(false);
    }
  };

  const clearConversation = () => {
    if (busy) return;
    setConversation([]);
    setDisplay([]);
    setStatus("Sohbet temizlendi. Bu görüşme Ekinvya hesabına kaydedilmez.");
    setStatusIsError(false);
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6" aria-labelledby="parcelAiTitle">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800"><Sparkles className="h-5 w-5" aria-hidden="true" /></span>
          <div><p className="text-[11px] font-bold tracking-wider text-emerald-700">PARSELE ÖZEL DANIŞMANLIK</p><h2 id="parcelAiTitle" className="mt-1 text-lg font-extrabold text-slate-900">Bu Parsele Özel Ziraat AI Asistanı</h2><p className="mt-1 text-xs text-slate-500">{parcel.name || "Seçili parsel"} · {modelName || "Gemini Flash · otomatik seçim"}</p></div>
        </div>
        <button type="button" onClick={clearConversation} disabled={!display.length || busy} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Sohbeti temizle</button>
      </div>

      <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950" role="note">Gönderdiğinde soru, bu parselin kayıtlı özeti, mevcutsa gerçek NDVI ölçümü ve Open-Meteo hava tahmini Google Gemini API’ye iletilir. Fotoğraf yalnızca eklendiğinde ve gönderildiğinde iletilir. Ücretsiz katman içerikleri Google ürünlerini geliştirmek için kullanabilir; hassas bilgi paylaşma. Yanıtlar ziraat mühendisi değerlendirmesinin yerine geçmez.</p>

      <div className="mt-4 grid gap-2 sm:grid-cols-2" aria-label="Hızlı danışma konuları">
        {quickQuestions.map(question => <button key={question} type="button" disabled={busy} onClick={() => void sendMessage(null, question)} className="min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs font-medium leading-relaxed text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 disabled:opacity-50">{question}</button>)}
      </div>

      <div className="mt-4 grid max-h-[26rem] min-h-36 content-start gap-3 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 sm:p-4" role="log" aria-label="Bu parsel için sohbet" aria-live="polite" aria-relevant="additions text">
        {!display.length && <p className="m-auto max-w-md py-8 text-center text-sm leading-relaxed text-slate-500">Bu parselin ekili ürünü, dekarı, ekim tarihi, mevcutsa gerçek NDVI ölçümü ve parsel hava tahminiyle ilgili soru sorabilir ya da yaprak fotoğrafı ekleyebilirsin.</p>}
        {display.map((message, index) => <article key={`${index}-${message.role}`} className={`max-w-[96%] rounded-2xl border px-3.5 py-3 sm:max-w-[88%] ${message.role === "user" ? "ml-auto border-emerald-800 bg-emerald-800 text-white" : "border-slate-200 bg-white text-slate-800"}`}>
          <div className={`mb-1 text-[10px] font-bold ${message.role === "user" ? "text-emerald-100" : "text-slate-500"}`}>{message.role === "user" ? "Sen" : "Ekinvya AI"}</div>
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{message.pending && <Loader2 className="mr-2 inline-block h-4 w-4 animate-spin align-[-3px]" aria-hidden="true" />}{message.content}</p>
        </article>)}
        <div ref={messageEnd} />
      </div>

      <p className={`mt-3 min-h-5 text-xs ${statusIsError ? "text-rose-700" : "text-slate-500"}`} role="status" aria-live="polite">{status}</p>
      <form onSubmit={event => void sendMessage(event)} className="mt-1 rounded-2xl border border-slate-200 bg-white p-3 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-100">
        <label className="sr-only" htmlFor="parcelGeminiPrompt">Bu parsel hakkında asistana soru sor</label>
        <textarea id="parcelGeminiPrompt" value={draft} onChange={event => setDraft(event.target.value)} disabled={busy} maxLength={3000} rows={3} placeholder="Bu parsel ve ekili ürün hakkında soru yaz…" className="w-full resize-y border-0 bg-transparent p-1 text-sm leading-relaxed text-slate-900 outline-none placeholder:text-slate-400 disabled:opacity-60" />
        {image && <div className="mt-2 flex items-center gap-3 rounded-xl bg-slate-50 p-2.5">
          <img src={image.preview} alt="Gönderilmeyi bekleyen bitki fotoğrafı önizlemesi" className="h-14 w-14 rounded-lg object-cover" />
          <span className="min-w-0 flex-1 truncate text-xs text-slate-600">{image.name} · gönderimde küçültülmüş JPEG</span>
          <button type="button" onClick={removeImage} aria-label="Ekli fotoğrafı kaldır" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-200"><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>}
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-emerald-600">
            <ImagePlus className="h-4 w-4 text-emerald-700" aria-hidden="true" /> Galeri / fotoğraf ekle
            <input ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImage} disabled={busy} className="sr-only" aria-label="Bitki veya yaprak fotoğrafı seç" />
          </label>
          <span className="ml-auto text-[11px] text-slate-400">{draft.length} / 3000</span>
          <button type="submit" disabled={busy || (!draft.trim() && !image)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
            {busy ? "Yanıt hazırlanıyor" : "Asistana sor"}
          </button>
        </div>
      </form>
    </section>
  );
}
