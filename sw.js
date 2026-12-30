const CACHE_NAME = "barcode-scanner-v13-offline";
const CACHE_PREFIX = "barcode-scanner-";

// كل ملفات التطبيق الأساسية ومكتبتي Excel والباركود تُحمّل وتُخزّن أثناء التهيئة الأولى.
const LOCAL_FILES_TO_CACHE = [
  "./",
  "./index.html",
  "./manifest.json",
  "./privacy.html",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
];

const EXTERNAL_LIBRARIES_TO_CACHE = [
  "https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js",
  "https://cdn.jsdelivr.net/npm/xlsx-js-style@1.2.0/dist/xlsx.min.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(LOCAL_FILES_TO_CACHE);

      // مكتبات CDN تُحفظ كاستجابات opaque؛ وبعدها يعيدها Service Worker محليًا دون اتصال.
      for (const url of EXTERNAL_LIBRARIES_TO_CACHE) {
        const request = new Request(url, { mode: "no-cors", cache: "reload" });
        const response = await fetch(request);
        if (!response || (!response.ok && response.type !== "opaque")) {
          throw new Error("تعذر تخزين مكتبة مطلوبة للعمل دون إنترنت: " + url);
        }
        await cache.put(request, response);
      }

      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const request = event.request;
  const url = new URL(request.url);
  const isCrossOrigin = url.origin !== self.location.origin;

  event.respondWith(
    (async () => {
      const cached = await caches.match(request, { ignoreVary: true });
      if (cached) return cached;

      // أي ملف خارجي غير محفوظ لا يُسمح بطلبه أثناء التشغيل دون اتصال.
      if (isCrossOrigin) {
        return new Response("المورد الخارجي غير محفوظ للعمل دون اتصال", {
          status: 503,
          statusText: "Offline resource unavailable",
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        });
      }

      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      } catch (error) {
        if (request.mode === "navigate") {
          return (
            (await caches.match(request)) ||
            (await caches.match("./index.html")) ||
            new Response(
              "التطبيق غير متاح دون اتصال. افتحه مرة واحدة بالإنترنت لإكمال التجهيز.",
              {
                status: 503,
                headers: { "Content-Type": "text/plain; charset=utf-8" },
              }
            )
          );
        }
        return new Response("المورد غير متاح دون اتصال", { status: 503 });
      }
    })()
  );
});
