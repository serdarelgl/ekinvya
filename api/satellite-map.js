const TOKEN_URL = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token";
const PROCESS_URL = "https://sh.dataspace.copernicus.eu/api/v1/process";
const CRS84 = "http://www.opengis.net/def/crs/OGC/1.3/CRS84";
const INDICES = {
  NDVI: { bands: ["B04", "B08"], value: "ratio(s.B08 - s.B04, s.B08 + s.B04)", min: -0.2, max: 0.9, colors: [[139, 83, 49], [226, 194, 104], [174, 199, 108], [39, 132, 76]] },
  NDWI: { bands: ["B03", "B08"], value: "ratio(s.B03 - s.B08, s.B03 + s.B08)", min: -0.8, max: 0.6, colors: [[156, 115, 67], [215, 207, 143], [119, 187, 194], [30, 104, 163]] },
  NDRE: { bands: ["B05", "B8A"], value: "ratio(s.B8A - s.B05, s.B8A + s.B05)", min: -0.2, max: 0.7, colors: [[129, 86, 62], [219, 188, 108], [148, 190, 115], [33, 116, 70]] },
  SAVI: { bands: ["B04", "B08"], value: "1.5 * ratio(s.B08 - s.B04, s.B08 + s.B04 + 0.5)", min: -0.2, max: 1.2, colors: [[139, 83, 49], [226, 194, 104], [174, 199, 108], [39, 132, 76]] },
  BSI: { bands: ["B02", "B04", "B08", "B11"], value: "ratio((s.B11 + s.B04) - (s.B08 + s.B02), (s.B11 + s.B04) + (s.B08 + s.B02))", min: -0.5, max: 0.5, colors: [[44, 130, 114], [194, 204, 151], [184, 139, 84], [139, 77, 48]] }
};

function respond(res, status, payload) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.status(status).json(payload);
}

function validGeometry(geometry) {
  if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type)) return false;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  if (!Array.isArray(polygons) || !polygons.length) return false;
  let points = 0;
  for (const polygon of polygons) {
    const ring = polygon?.[0];
    if (!Array.isArray(ring) || ring.length < 4) return false;
    points += ring.length;
    if (!ring.every(point => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1])
      && point[0] >= -180 && point[0] <= 180 && point[1] >= -90 && point[1] <= 90)) return false;
    if (ring[0][0] !== ring.at(-1)[0] || ring[0][1] !== ring.at(-1)[1]) return false;
  }
  return points <= 2000;
}

function imageSize(geometry) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  const points = polygons.flatMap(polygon => polygon?.[0] || []);
  const longitudes = points.map(point => point[0]);
  const latitudes = points.map(point => point[1]);
  const lonSpan = Math.max(...longitudes) - Math.min(...longitudes);
  const latSpan = Math.max(...latitudes) - Math.min(...latitudes);
  const centerLatitude = (Math.max(...latitudes) + Math.min(...latitudes)) / 2;
  const ratio = Math.max(0.25, Math.min(4, (lonSpan * Math.cos(centerLatitude * Math.PI / 180)) / Math.max(latSpan, 0.00001)));
  return ratio >= 1
    ? { width: 512, height: Math.max(128, Math.round(512 / ratio)) }
    : { width: Math.max(128, Math.round(512 * ratio)), height: 512 };
}

function evalscript(index) {
  const bands = [...INDICES[index].bands, "SCL", "dataMask"];
  const definition = INDICES[index];
  return `//VERSION=3
function setup(){return{input:[{bands:${JSON.stringify(bands)}}],output:{bands:4,sampleType:"UINT8"}}}
function ratio(a,b){return b===0?0:a/b}
function color(value){const stops=${JSON.stringify(definition.colors)};const position=Math.max(0,Math.min(1,(value-(${definition.min}))/(${definition.max-definition.min})));const scaled=position*(stops.length-1);const segment=Math.min(stops.length-2,Math.floor(scaled));const mix=scaled-segment;return stops[segment].map((channel,i)=>Math.round(channel+(stops[segment+1][i]-channel)*mix))}
function evaluatePixel(s){const value=${definition.value};const clear=s.dataMask===1&&![0,1,3,8,9,10,11].includes(s.SCL);const rgb=color(value);return[rgb[0],rgb[1],rgb[2],clear&&Number.isFinite(value)?220:0]}`;
}

async function accessToken() {
  const form = new URLSearchParams({ grant_type: "client_credentials", client_id: process.env.COPERNICUS_CLIENT_ID, client_secret: process.env.COPERNICUS_CLIENT_SECRET });
  const response = await fetch(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form, signal: AbortSignal.timeout(10_000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error("Copernicus kimlik doğrulaması başarısız oldu.");
  return data.access_token;
}

export default async function handler(req, res) {
  if (req.method !== "POST") return respond(res, 405, { error: "Yalnızca POST isteği kabul edilir." });
  const supabaseUrl = process.env.EKINVYA_SUPABASE_URL;
  const publishableKey = process.env.EKINVYA_SUPABASE_PUBLISHABLE_KEY;
  const { geometry, index, from, to } = req.body || {};
  if (!supabaseUrl || !publishableKey || !process.env.COPERNICUS_CLIENT_ID || !process.env.COPERNICUS_CLIENT_SECRET) return respond(res, 503, { error: "Sentinel-2 harita servisi sunucuda yapılandırılmamış." });
  if (!validGeometry(geometry) || !INDICES[index]) return respond(res, 400, { error: "Parsel sınırı veya spektral indeks geçersiz." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || "") || !/^\d{4}-\d{2}-\d{2}$/.test(to || "") || Date.parse(`${to}T23:59:59Z`) > Date.now() + 86_400_000 || Date.parse(`${to}T23:59:59Z`) < Date.parse(`${from}T00:00:00Z`) || Date.parse(`${to}T23:59:59Z`) - Date.parse(`${from}T00:00:00Z`) > 14 * 86_400_000) return respond(res, 400, { error: "Harita görüntüsü için geçerli, en fazla 14 günlük uydu dönemi seç." });

  const authorization = req.headers.authorization || "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return respond(res, 401, { error: "Uydu haritası için Ekinvya hesabına giriş yap." });
  try {
    const userResponse = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, { headers: { apikey: publishableKey, Authorization: authorization }, signal: AbortSignal.timeout(10_000) });
    if (!userResponse.ok) return respond(res, 401, { error: "Oturum doğrulanamadı. Yeniden giriş yap." });
    const token = await accessToken();
    const size = imageSize(geometry);
    const upstream = await fetch(PROCESS_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "image/png" },
      body: JSON.stringify({
        input: { bounds: { geometry, properties: { crs: CRS84 } }, data: [{ type: "sentinel-2-l2a", dataFilter: { timeRange: { from: `${from}T00:00:00Z`, to: `${to}T23:59:59Z` }, maxCloudCoverage: 80, mosaickingOrder: "leastCC" } }] },
        output: { ...size, responses: [{ identifier: "default", format: { type: "image/png" } }] },
        evalscript: evalscript(index)
      }),
      signal: AbortSignal.timeout(40_000)
    });
    if (!upstream.ok) {
      console.error("Copernicus Process API failed:", upstream.status);
      return respond(res, upstream.status === 429 ? 429 : 502, { error: "Seçilen tarihte Sentinel-2 indeks haritası alınamadı." });
    }
    const image = Buffer.from(await upstream.arrayBuffer());
    if (image.length < 100 || image.length > 3_000_000) return respond(res, 502, { error: "Sentinel-2 harita görüntüsü geçersiz." });
    return respond(res, 200, { mimeType: "image/png", image: image.toString("base64"), index, from, to });
  } catch (error) {
    console.error("Sentinel-2 index map failed:", error?.name || "upstream_error");
    return respond(res, 502, { error: "Sentinel-2 harita katmanı şu anda üretilemedi." });
  }
}
