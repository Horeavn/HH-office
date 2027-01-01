/** Khi phát hành: đổi VERSION cùng lúc với APP_VERSION trong js/core/version.js. */
const VERSION = '1.4.1';
const PREFIX = 'h-office-shell-';
const CACHE = `${PREFIX}${VERSION}`;
const NETWORK_TIMEOUT = 5000;
const ASSETS = [
  './', './index.html', './manifest.json', './css/style.css', './icons/icon-192.png', './icons/icon-512.png',
  './js/app.js',
  './js/core/DatabaseManager.js', './js/core/utils.js', './js/core/version.js',
  './js/domain/BillingManager.js', './js/domain/ConsumptionManager.js', './js/domain/OfficeManager.js',
  './js/domain/PaymentManager.js', './js/domain/RentalHistory.js', './js/domain/ReportManager.js', './js/domain/TariffManager.js', './js/domain/utilities.js', './js/domain/payments.js',
  './js/backup/BackupManager.js', './js/backup/BackupValidator.js', './js/backup/DriveManager.js', './js/backup/SyncManager.js',
  './js/ui/CatalogPage.js', './js/ui/InvoicePrinter.js', './js/ui/ReadingPage.js', './js/ui/ReportPage.js',
  './js/ui/SettingsPage.js', './js/ui/SyncBanner.js', './js/ui/dom.js', './js/ui/money.js', './js/ui/quantity.js',
];
const ASSET_URLS = new Set(ASSETS.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(ASSETS.map(path => new Request(path, { cache: 'reload' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  const names = await caches.keys();
  await Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== CACHE).map(name => caches.delete(name)));
  await self.clients.claim();
})()));

self.addEventListener('fetch', event => {
  const url = event.request.url.split(/[?#]/)[0];
  if (event.request.method === 'GET' && ASSET_URLS.has(url)) event.respondWith(respond(url));
});

/** Ưu tiên bản mới trên mạng; mất mạng, mạng chậm hoặc máy chủ lỗi thì dùng bản đã lưu. */
async function respond(url) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(NETWORK_TIMEOUT) });
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    await cache.put(url, response.clone());
    return response;
  } catch {
    return (await cache.match(url)) || Response.error();
  }
}
