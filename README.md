# Susam Kapital

Expo ve React Native ile geliştirilen restoran işletme oyunu. Müşteriler sokak arabasında siparişlerini kendileri alır. Daha büyük işletmelerde garsonlar masalara servis yapar. Şefler, tezgâhlardaki makine kapasitesine göre siparişleri paylaşır.

## Kurulum

Git ve Node.js kurulu olmalı. Bu sürüm Node.js 22.17.0 ve npm 10.9.2 ile test edildi. Aşağıdaki komutlar Windows PowerShell, macOS ve Linux terminallerinde kullanılabilir.

```sh
git clone https://github.com/batuankaya/susam-kapital.git
cd susam-kapital/app
npm ci
```

## Oyunu açma

```sh
npm start
```

Telefonla bilgisayarı aynı ağa bağla. Expo SDK 58 ile uyumlu Expo Go üzerinden terminaldeki QR kodunu aç. Yerel Android emülatörü için Android Studio, iOS simülatörü için macOS ve Xcode gerekir. Hazır görseller depoda olduğu için oyunu açmadan önce 3B model üretmen gerekmez.

## Bilgisayarda simülasyon

Simülasyonu telefonsuz çalıştırabilirsin. Kurulumdan sonra `app` klasöründe önce kısa bir deneme yap.

```sh
npm run balance -- 1 rapor-deneme.json
```

İlk sayı, her senaryoda kaç farklı rastgelelik tohumu kullanılacağını belirler. Daha uzun bir deney için aşağıdaki komut 22 senaryonun her birini 1.000 tohumla çalıştırır. Çıktı dosyası varsa üzerine yazılır.

```sh
npm run balance -- 1000 rapor-a.json
```

JSON raporundaki `configs` dizisi senaryo bazında sonuçları içerir. `p50` medyanı, `p10` ve `p90` dağılımın alt ve üst yüzdeliklerini gösterir.

| Alan | Anlamı |
| --- | --- |
| firstPurchase_s | İlk satın almaya kadar geçen saniye |
| firstTravelActive_min | İlk taşınmaya kadar geçen aktif dakika |
| totalActive_min | Toplam aktif oyun süresi |
| totalWall_h | Beklemeler dahil geçen saat |
| deadlocks | İlerlemenin durduğu koşu sayısı |
| perStop | Durak başına süre, bekleme ve satın alma özeti |

**Deneyin kapsamı**  
Bu araç sabit satın alma stratejileri ve tahmini gelir hızlarıyla çalışan bir ekonomi modelidir. İki turda altışar şehir ve şehir başına altı tarif varsayar. Oyundaki ara dükkânları ve karakter hareketlerini tek tek oynatmaz. Gerçek oyuncu bağlılığı veya D1/D7/D30 ölçmez. İki oyunu karşılaştırırken aynı tohum aralığını, davranış kurallarını ve senaryoları kullan. Raporla birlikte `git rev-parse HEAD` çıktısını sakla.

## Kod ve testler

Aşağıdaki komutları `app` klasöründe çalıştır.

```sh
npm run typecheck
npm run lint
npm test
```

- [Simülasyon modeli](app/src/engine/balance/sim.ts) ve [rapor üretimi](app/scripts/balance.js)
- [Canlı servis motoru](app/src/engine/service.ts) ve [ekonomi](app/src/engine/economy.ts)
- [Denge parametreleri](app/src/config/world.ts) ve [restoran rotaları](app/src/config/restaurants.ts)
- [Oyun sahnesi](app/src/room) ve [arayüz](app/src/components)

## İsteğe bağlı görsel araçları

Depo kökünden başlayarak görselleri doğrula.

```sh
cd araclar/render3d
npm ci
npm test
```

Yeniden üretim için Google Chrome gerekir. Mac dışındaki sistemlerde `CHROME_PATH` ortam değişkenine Chrome çalıştırılabilir dosyasının tam yolunu ver. Aşağıdaki komut yeni bir çıktı dizini kullanır.

```sh
node render.mjs jobs/wave2_all.json --out-dir atlas-yeni
node verify.mjs --job jobs/wave2_all.json --out-dir atlas-yeni
```

Karakter kaynakları [Kenney Mini Characters](https://kenney.nl/assets/mini-characters) (CC0). Expo başlangıç şablonunun lisans bildirimi [app/LICENSE](app/LICENSE) dosyasındadır.
