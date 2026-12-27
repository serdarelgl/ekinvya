const TOKEN_URL = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token";
// Copernicus Data Space Statistical API endpoint (current path).
const STATISTICS_URL = "https://sh.dataspace.copernicus.eu/statistics/v1";
const CRS84 = "http://www.opengis.net/def/crs/OGC/1.3/CRS84";

let cachedToken = "";
let tokenExpiresAt = 0;

function respond(res, status, payload) {
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json(payload);
}

function validPolygon(geometry) {
  if (!geometry || !["Polygon", "MultiPolygon"].includes(geometry.type)) return false;
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  if (!Array.isArray(polygons) || !polygons.length) return false;
  const radius = 6378137;
  let area = 0, pointCount = 0;
  for (const polygon of polygons) {
    const ring = polygon?.[0];
    if (!Array.isArray(ring) || ring.length < 4) return false;
    pointCount += ring.length;
    if (!ring.every(point => Array.isArray(point) && point.length >= 2
      && Number.isFinite(point[0]) && Number.isFinite(point[1])
      && point[0] >= -180 && point[0] <= 180 && point[1] >= -90 && point[1] <= 90)) return false;
    const first = ring[0], last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) return false;
    let ringSum = 0;
    for (let index = 0; index < ring.length - 1; index += 1) {
      const [lon1, lat1] = ring[index];
      const [lon2, lat2] = ring[index + 1];
      ringSum += (lon2 - lon1) * Math.PI / 180
        * (2 + Math.sin(lat1 * Math.PI / 180) + Math.sin(lat2 * Math.PI / 180));
    }
    area += Math.abs(ringSum * radius * radius / 2);
  }
  return pointCount <= 2000 && area > 0 && area <= 50_000_000;
}

async function getAccessToken() {
  if (cachedToken && tokenExpiresAt > Date.now() + 60_000) return cachedToken;
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: process.env.COPERNICUS_CLIENT_ID,
    client_secret: process.env.COPERNICUS_CLIENT_SECRET
  });
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(10_000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error("Copernicus kimlik doğrulaması başarısız oldu.");
  cachedToken = data.access_token;
  tokenExpiresAt = Date.now() + Math.max(60, Number(data.expires_in) || 300) * 1000;
  return cachedToken;
}

const evalscript = `//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B02", "B03", "B04", "B05", "B08", "B8A", "B11", "SCL", "dataMask"] }],
    output: [
      { id: "ndvi", bands: ["NDVI"], sampleType: "FLOAT32" },
      { id: "ndwi", bands: ["NDWI"], sampleType: "FLOAT32" },
      { id: "ndre", bands: ["NDRE"], sampleType: "FLOAT32" },
      { id: "savi", bands: ["SAVI"], sampleType: "FLOAT32" },
      { id: "bsi", bands: ["BSI"], sampleType: "FLOAT32" },
      { id: "dataMask", bands: ["ndvi", "ndwi", "ndre", "savi", "bsi"] }
    ]
  };
}
function safeRatio(numerator, denominator) {
  return denominator === 0 ? 0 : numerator / denominator;
}
function evaluatePixel(sample) {
  const ndvi = safeRatio(sample.B08 - sample.B04, sample.B08 + sample.B04);
  const ndwi = safeRatio(sample.B03 - sample.B08, sample.B03 + sample.B08);
  const ndre = safeRatio(sample.B8A - sample.B05, sample.B8A + sample.B05);
  const savi = 1.5 * safeRatio(sample.B08 - sample.B04, sample.B08 + sample.B04 + 0.5);
  const bsi = safeRatio((sample.B11 + sample.B04) - (sample.B08 + sample.B02), (sample.B11 + sample.B04) + (sample.B08 + sample.B02));
  // Kış ve ince parseller için esnetilmiş SCL filtresi:
  // Yalnızca geçersiz (0, 1) ve orta/yoğun bulut (8, 9) elenir.
  // Gölge (3), ince sirüs (10) ve kar/buz (11) tamamen dışlanmaz.
  const clear = sample.dataMask === 1 && ![0, 1, 8, 9].includes(sample.SCL);
  const masks = [ndvi, ndwi, ndre, savi, bsi].map(value => clear && Number.isFinite(value) ? 1 : 0);
  return {
    ndvi: [Number.isFinite(ndvi) ? ndvi : 0],
    ndwi: [Number.isFinite(ndwi) ? ndwi : 0],
    ndre: [Number.isFinite(ndre) ? ndre : 0],
    savi: [Number.isFinite(savi) ? savi : 0],
    bsi: [Number.isFinite(bsi) ? bsi : 0],
    dataMask: masks
  };
}`;

export default async function handler(req, res) {
  if (req.method !== "POST") return respond(res, 405, { error: "Yalnızca POST isteği kabul edilir." });

  const supabaseUrl = process.env.EKINVYA_SUPABASE_URL;
  const publishableKey = process.env.EKINVYA_SUPABASE_PUBLISHABLE_KEY;
  const clientId = process.env.COPERNICUS_CLIENT_ID;
  const clientSecret = process.env.COPERNICUS_CLIENT_SECRET;
  if (!supabaseUrl || !publishableKey || !clientId || !clientSecret) {
    return respond(res, 503, { error: "Uydu servisi henüz yapılandırılmadı. Copernicus ve Vercel ayarları tamamlanmalı." });
  }

  const authorization = req.headers.authorization || "";
  if (!/^Bearer\s+\S+$/i.test(authorization)) return respond(res, 401, { error: "NDVI analizi için Ekinvya hesabına giriş yap." });
  try {
    const userResponse = await fetch(`${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`, {
      headers: { apikey: publishableKey, Authorization: authorization },
      signal: AbortSignal.timeout(10_000)
    });
    if (!userResponse.ok) return respond(res, 401, { error: "Oturum doğrulanamadı. Yeniden giriş yap." });
  } catch {
    return respond(res, 503, { error: "Ekinvya oturumu doğrulanamadı. Biraz sonra yeniden dene." });
  }

  const { geometry, from, to } = req.body || {};
  if (!validPolygon(geometry)) return respond(res, 400, { error: "Geçerli, kapalı ve 5.000 hektardan küçük bir parsel poligonu gönder." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from || "") || !/^\d{4}-\d{2}-\d{2}$/.test(to || "")) {
    return respond(res, 400, { error: "Başlangıç ve bitiş tarihlerini kontrol et." });
  }
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T23:59:59Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || end > Date.now() + 86_400_000 || end - start > 366 * 86_400_000) {
    return respond(res, 400, { error: "Tarih aralığı geçersiz; en fazla 366 günlük ve bugünü aşmayan aralık seç." });
  }

  try {
    const accessToken = await getAccessToken();
    const request = {
      input: {
        bounds: { geometry, properties: { crs: CRS84 } },
        data: [{ type: "sentinel-2-l2a", dataFilter: { maxCloudCoverage: 95, mosaickingOrder: "leastCC" } }]
      },
      aggregation: {
        timeRange: { from: `${from}T00:00:00Z`, to: `${to}T23:59:59Z` },
        aggregationInterval: { of: "P10D" },
        evalscript,
        // Dar/şerit parsellerde daha fazla piksel yakalamak için 5m örnekleme
        resx: 5,
        resy: 5
      },
      calculations: {
        ndvi: { histograms: { NDVI: { nBins: 110, lowEdge: -1.1, highEdge: 1.1 } } }
      }
    };
    const response = await fetch(STATISTICS_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(40_000)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || (data.status && data.status !== "OK")) {
      console.error("Copernicus Statistical API response:", JSON.stringify({
        httpStatus: response.status,
        requestId: response.headers.get("x-request-id") || response.headers.get("x-correlation-id") || undefined,
        status: data.status,
        error: data.error || data.message || data,
      }).slice(0, 2000));
      throw new Error(`Sentinel Hub analiz isteği tamamlanamadı (HTTP ${response.status}).`);
    }
    const observations = (data.data || []).flatMap(item => {
      const bandNames = { NDVI: "ndvi", NDWI: "ndwi", NDRE: "ndre", SAVI: "savi", BSI: "bsi" };
      const indices = {};
      for (const [index, output] of Object.entries(bandNames)) {
        const stats = item.outputs?.[output]?.bands?.[index]?.stats || item.outputs?.[output]?.bands?.B0?.stats;
        if (stats && Number.isFinite(stats.mean) && stats.sampleCount) {
          indices[index] = {
            mean: stats.mean,
            min: stats.min,
            max: stats.max,
            standardDeviation: stats.stDev,
            sampleCount: stats.sampleCount,
            noDataCount: stats.noDataCount || 0
          };
        }
      }
      const ndvi = indices.NDVI;
      if (!ndvi) return [];
      const ndviBand = item.outputs?.ndvi?.bands?.NDVI || item.outputs?.ndvi?.bands?.B0;
      const histogram = ndviBand?.histogram;
      const bins = Array.isArray(histogram?.bins) ? histogram.bins : [];
      const distribution = bins.length >= 3 ? {
        low: (Number(histogram.underflowCount) || 0) + bins.reduce((sum, bin) =>
          Number(bin.highEdge) <= 0.2 + 1e-9 ? sum + (Number(bin.count) || 0) : sum, 0),
        developing: bins.reduce((sum, bin) =>
          Number(bin.lowEdge) >= 0.2 - 1e-9 && Number(bin.highEdge) <= 0.5 + 1e-9
            ? sum + (Number(bin.count) || 0) : sum, 0),
        dense: (Number(histogram.overflowCount) || 0) + bins.reduce((sum, bin) =>
          Number(bin.lowEdge) >= 0.5 - 1e-9 ? sum + (Number(bin.count) || 0) : sum, 0),
        sampleCount: ndvi.sampleCount
      } : null;
      return [{
        from: item.interval?.from, to: item.interval?.to,
        mean: ndvi.mean, min: ndvi.min, max: ndvi.max,
        standardDeviation: ndvi.standardDeviation, sampleCount: ndvi.sampleCount,
        noDataCount: ndvi.noDataCount, indices, distribution
      }];
    });
    return respond(res, 200, {
      source: "Sentinel-2 L2A",
      resolutionMeters: { NDVI: 10, NDWI: 10, NDRE: 20, SAVI: 10, BSI: 20 },
      interval: "10 gün",
      observations
    });
  } catch (error) {
    console.error("Copernicus Sentinel-2 NDVI request failed:", error);
    return respond(res, 502, { error: "Sentinel‑2 servisi şu anda yanıt vermedi. Biraz sonra yeniden dene." });
  }
}
