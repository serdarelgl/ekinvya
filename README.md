# Ekinvya

Ekinvya; parsel kayıtları, Sentinel‑2 tarla analizleri, tarımsal hesaplar ve konuma dayalı hava tahminlerini tek ekranda sunan mobil web uygulamasıdır.

## Proje yapısı

- `index.html` — uygulamanın ana sayfası
- `aydinlatma.html` — üyelik sırasında bağlantı verilen KVKK aydınlatma metni
- `styles.css` — masaüstü ve mobil arayüz stilleri
- `app.js` — arayüz, bulut kayıtları, GPS, Open-Meteo ve Windy bağlantıları
- `farm-costs.js` — parsel bazlı gider kayıtları, kategori dağılımı ve kârlılık tahmini
- `field-map.js` — haritada parsel sınırı çizimi ve alan hesabı
- `parcel-detail.js` — parsel detayları, Open-Meteo saha tahmini, gerçek Sentinel-2 gözlem geçmişi ve parsele özel AI
- `api/ndvi.js` — kullanıcı oturumunu doğrulayıp Sentinel Hub Statistical API’den NDVI/NDWI/NDRE/SAVI/BSI dönem istatistikleri ve NDVI histogramı alan Vercel Function
- `api/satellite-map.js` — seçili gerçek gözlem dönemi için Sentinel-2 indeks rasteri üreten, oturum korumalı Vercel Function
- `api/ai-assistant.js` — kullanıcı oturumunu doğrulayıp Gemini generateContent API üzerinden AI yanıtı üreten Vercel Function
- `auth.js` ve `supabase-config.js` — e-posta üyeliği, giriş, doğrulama, şifre sıfırlama ve oturum yönetimi
- `cloud-storage.js` — parsel, maliyet, sezon ve hesap kayıtlarını kullanıcı hesabına göre Supabase ile eşitler
- `supabase/migrations/202611200001_ekinvya_user_data.sql` — kişisel bulut tablosu ve kullanıcı başına satır güvenliği (RLS)
- `manifest.webmanifest` ve `service-worker.js` — HTTPS üzerinde ana ekrana ekleme ve uygulama kabuğunu çevrimdışı açma desteği
- `favicon.svg` — Ekinvya uygulama simgesi
- `vercel.json` — güvenlik ve konum izni yanıt başlıkları
- `scripts/` — yerel geliştirme sunucusu ve proje kontrolü

## Yerelde çalıştırma

Node.js 18 veya daha yeni bir sürüm kurulu olmalı. Proje klasöründe:

```sh
npm run dev
```

Ardından `http://localhost:4173` adresini aç. `localhost`, tarayıcının GPS izni isteyebildiği güvenli bağlamlardan biridir. Uygulamayı telefonda kullanmak için HTTPS üzerinden yayınla.

## Bugün, asistan ve ücretsiz deneme

- Bugün paneli ve yerel iş takvimi today.js ile today.css dosyalarındadır. Manuel işler mevcut kullanıcı kaydında tarla360_tasks_v1 dizisi olarak saklanır. Yeni tablo gerekmez.
- farm-insights.js kayıtlı gider, hasat, uydu ve iş sorularını cihazda yanıtlar. Yedi günlük dönem bugünden başlar. Yetersiz veriyle fiyat ve uydu değişimi hesaplanmaz.
- assistant-expense.js yalnızca bir taslak üretir. Kaydı kişi formdan onayladığında farm-costs.js kaydeder. Konuşma tanıma tarayıcı desteğine bağlıdır.
- /deneme.html#tarla, #npk ve #rehber oturum ve bulut verisine erişmez. Tanıtım görüntüleri kurgusal bir işletmenin kayıtlarıyla alınmıştır.
- npm test komutu proje kontrolünü ve uygulama testlerini çalıştırır.

## Kontrol

```sh
npm run check
```

Bu komut temel proje dosyalarını, HTML kimliklerini, uygulama dosyası bağlantılarını ve JavaScript sözdizimini kontrol eder.

## Üyelik ve bulut kayıtları

Kayıt/giriş ekranı Supabase Auth kullanır. Proje URL'si ve istemcide kullanılabilen publishable key `supabase-config.js` içinde tanımlıdır. Gizli `secret` veya `service_role` anahtarları istemci dosyalarına eklenmemelidir.

Yayın ortamını yapılandırırken:

1. **Authentication → Sign In / Providers** içinde e-posta/şifre girişini etkinleştir.
2. **Authentication → URL Configuration** içinde Site URL olarak `https://www.ekinvya.com` ayarla. Redirect URL listesinde `https://www.ekinvya.com/**`, `https://ekinvya.com/**` ve yerel geliştirme için `http://localhost:4173/**` bulunsun.
3. E-posta doğrulaması ve şifre sıfırlama için özel SMTP kullan. SMTP parolasını yalnızca Supabase panelinde tut; kaynak koduna veya GitHub'a ekleme.
4. `public.ekinvya_user_data` tablosu henüz yoksa `supabase/migrations/202611200001_ekinvya_user_data.sql` migration'ını Supabase SQL Editor'da bir kez uygula. Tablo ve RLS politikaları mevcutsa tekrar çalıştırmaya gerek yoktur.
5. Değişiklikleri göndermeden önce `npm run check` çalıştır.

Hesaplar Supabase Auth tarafından; uygulama kayıtları ise tek bir JSONB satırında hesap başına saklanır. İlk girişte o tarayıcıdaki eski kayıtlar oturum açan hesaba taşınır. Sonraki cihazlarda aynı hesapla giriş yapılınca bulut verileri indirilir. Aynı tarayıcıda farklı hesaplar kullanılırsa yerel önbellekler hesap kimliğine göre ayrılır. Uygulama, tablo kurulana kadar yerel kayıtları korur ve durum alanında bulut eşitleme sorununu gösterir.

## GitHub ve Vercel dağıtımı

Kaynak depo `serdarelgl/ekinvya`, üretim dalı `main`'dir. Depo Vercel projesine bağlıysa `main` dalına gönderilen commit otomatik üretim dağıtımı başlatır. Uygulama kökteki `index.html` üzerinden statik olarak sunulur; özel build komutu gerekmez. Eski tek dosyalı `ekinvya_v4_Tarla_Sezon_Islem_Karlilik.html` kopyası kaynak depodan çıkarılmıştır; modüler uygulama dosyaları kullanılmaya devam eder.

## Parsel envanteri ve Sentinel‑2

Parsellerim ekranında parsel araması, ürün filtresi, aktif sezon filtresi, SVG sınır önizlemesi ve alan özeti bulunur. Harita modalı Leaflet kullanır; Esri World Imagery varsayılan katmandır ve OpenStreetMap katman kontrolünde ayrıca seçilebilir. Poligon çizimi yaklaşık alanı hesaplar; kullanıcı GPS/köşe noktası, KML veya GeoJSON da kullanabilir. Parsel kaydı ürün, toprak tipi, kuru/sulu tarım, ekim tarihi ve GeoJSON sınırıyla mevcut kullanıcı JSONB kaydına eklenir.

Parsel detayında koordinat merkezine göre gerçek Open-Meteo anlık ve beş günlük tahmin gösterilir. “İlaçlamaya uygun” rozeti yalnızca kısa vadeli rüzgâr ve yağış olasılığı için ön değerlendirmedir; ilaçlama kararı veya ruhsat etiketinin yerini tutmaz.

Son altı ayın Sentinel Hub Statistical API ölçümleri 10 günlük dönemler halinde istenir. B04/B08 NDVI, B03/B08 NDWI ve B04/B08 SAVI 10 m bantlarını; B8A/B05 NDRE ve B11 içeren BSI hesapları 20 m yerel bantlarını kullanır ve istek 10 m gridde örneklenir. SCL bulut, gölge, sirüs, kar ve geçersiz pikselleri dışarıda bırakır. NDVI histogramı piksel dağılımını hesaplar; geçmiş satırına tıklandığında seçilen dönemin ölçümü ve o dönem için gerçek Process API rasteri gösterilir. Bulutsuz geçiş yoksa tahminî/sentetik seri üretilmez. Spektral indeks tek başına verim, hastalık veya besin noksanlığı teşhisi değildir.

Canlı NDVI sorgularını etkinleştirmek için:

1. [Copernicus Data Space](https://dataspace.copernicus.eu/) hesabında Dashboard → User Settings → OAuth clients bölümünden bir OAuth client oluştur. Client ID ve secret değerlerini güvenli bir yerde sakla.
2. Vercel → Ekinvya projesi → Settings → Environment Variables bölümünde şu değişkenleri Production (ve istersen Preview) için tanımla: `COPERNICUS_CLIENT_ID`, `COPERNICUS_CLIENT_SECRET`, `EKINVYA_SUPABASE_URL`, `EKINVYA_SUPABASE_PUBLISHABLE_KEY`. Son iki değer, `supabase-config.js` içindeki URL ve publishable key ile aynıdır. Secret değerlerini GitHub’a veya tarayıcı koduna ekleme.
3. Vercel’de yeni deployment başlat. API yalnızca geçerli Supabase oturumuyla çağrılır; parsel geometrisi ve uydu sorgu geçmişi hesabın kullanıcı verisi satırında saklanır.

Bu OAuth istemcisi henüz Vercel ortam değişkenlerinde tanımlı değilse uydu analizi doğru yapılandırma mesajı verir; canlı uydu analizi credential kurulana kadar çalışmaz.

## AI Asistan

AI Asistan, oturum açmış kullanıcının mesajını Vercel sunucu işlevinden Gemini API'ye gönderir. Önce ücretsiz `gemini-3.5-flash-lite` denenir; 404, yoğunluk/kota yanıtı (429/503), geçici sağlayıcı hatası veya 7 saniyelik zaman aşımında `gemini-3.8-flash` ve `gemini-3.1-flash-lite` yedekleri sırayla denenir. Gemini 3.5 Flash-Lite için uyumlu istek biçimini korumak üzere özel örnekleme sıcaklığı gönderilmez. Sunucu isteği toplamda 24 saniyeyle, tarayıcı isteği 25 saniyeyle sınırlıdır; arayüz yanıt veren modelin adını gösterir. Google AI Studio'dan API anahtarı oluşturup Vercel → Ekinvya projesi → Settings → Environment Variables bölümünde `GEMINI_API_KEY` adıyla Production ortamına ekle; yeni deployment'ın bu değeri alması gerekir. API anahtarını URL'ye, tarayıcı koduna, localStorage'a, GitHub'a veya sohbet mesajlarına koyma. Yerelde `npm run dev` kullanırken anahtarı yalnızca sunucu sürecinin ortamında tanımla; Vite/`VITE_GEMINI_API_KEY` istemci fallback'i kullanılmaz.

İstekler geçerli Supabase kullanıcı oturumu gerektirir; her sunucu sürecinde kullanıcı başına dakikada 10 mesajlık en iyi gayret sınırı uygulanır. Ekinvya sohbet geçmişini bulut hesabına kaydetmez. Genel asistanda parsel listesi hesap kayıtlarından yüklenir; “Genel danışma” seçilirse parsel özeti gönderilmez, tek bir parsel seçilirse yalnızca o parselin adı, alanı, ürünü, ekim tarihi, varsa gerçek NDVI ölçümü ve diğer girilmiş saha bilgileri eklenir. Parsel detayındaki asistana ayrıca mevcut Open-Meteo hava tahmini ile gerçek Sentinel-2 NDVI ölçümü verilir; olmayan değerler gönderilmez veya uydurulmaz. Fotoğraf eklendiğinde küçültülmüş JPEG kopyası Gemini'ye iletilir. Ücretsiz API katmanında mesaj, fotoğraf, bağlam ve model yanıtları Google ürün geliştirmesinde kullanılabilir; hassas/kişisel bilgi veya resmi belge paylaşma. Asistan ilaç dozu/karışımı önermez ve NDVI'yi tek başına teşhis saymaz.

## Veri, konum ve servis sınırları

- Parsel, NPK kayıtları, fiyatlar, maliyetler, senaryolar, sezon ve operasyon kayıtları giriş yapan kullanıcının Supabase satırında saklanır; tarayıcı çevrimdışı/ilk yükleme için yerel önbellek kullanır. RLS, farklı hesapların satırlarını ayırır. Bulut eşitlemesi için yukarıdaki SQL migration'ın Supabase projesine uygulanması ve uygulamanın yeni sürümünün dağıtılması gerekir.
- GPS yalnızca kullanıcı konum düğmesine bastığında istenir. Koordinatlar Open-Meteo hava tahmini isteğine ve Windy haritası bağlantısına gönderilir.
- Parsel sınırı ve Sentinel‑2 NDVI sorgu geçmişi, diğer tarla alanlarıyla birlikte Supabase kullanıcı satırında saklanır. Sentinel Hub OAuth secret anahtarı yalnızca Vercel sunucu ortamında bulunur.
- Ana sayfa ve ayrıntılı sayısal rapor Open-Meteo verisini kullanır. Open-Meteo ücretsiz API'si ticari olmayan kullanım içindir; ürün ticari amaçla sunulacaksa uygun lisans/API planı gerekir. Veriler CC BY 4.0 atfı ile gösterilir.
- Windy gömülü haritası kendi katman ve zaman kontrollerini sağlar. Windy Point Forecast sayısal API'si bu projede yapılandırılmadı; makinece okunabilir Windy tahmini için ayrı API erişimi ve sunucu tarafında anahtar yönetimi gerekir. Gizli anahtarları `app.js` içine koyma.
- Service worker yalnızca uygulamanın aynı kaynaktaki dosyalarını önbelleğe alır. Hava verileri ve Windy haritası internet bağlantısı gerektirir.
- Üyelikteki zorunlu kutu, aydınlatma metninin okunduğunu kaydeder; açık rıza değildir. Sürüm ve zaman damgası Supabase `user_metadata` alanına yazılır ve değiştirilemez denetim kaydı sayılmaz.

### KVKK metni yayıma hazırlama

20 Aralık 2026 sürümünde veri sorumlusu adı yer alır. Adres ve başvuru iletişim bilgileri yayımlanmamıştır. İşletmeci, başvuru kanalını, işleme şartlarını, sağlayıcıların veri konumlarını, saklama sürelerini ve gerekiyorsa yurt dışı aktarım mekanizmalarını ayrıca doğrulamalıdır. Metin sürümünü değiştirirken auth.js içindeki privacy_notice_version değerini de güncelleyin.

Bulut saklama tek JSONB satırına dayanır; aynı hesabın iki cihazda aynı anda yaptığı düzenlemelerde ayrıntılı alan bazlı birleştirme sağlamaz. Düzenli veritabanı yedeği Supabase projesinin yedekleme ayarlarından ayrıca yönetilmelidir.
