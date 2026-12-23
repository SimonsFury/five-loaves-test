// Five Loaves on the device (0.34): after one whole start the game also starts without internet, from the
// browser or from the home screen. tools/project.py build-web fills in the list of files and puts this in the
// place of Godot's own worker, which asked for internet as soon as one single file was missing, and which could
// hand an old engine to a new game.
//
// Every file except the page carries its content in its name, so a kept file is never out of date. The page
// itself comes from the server whenever the server answers; the kept page stands in only when it does not.
// A new version is kept as a whole, page last, before the old one is dropped: there is always one that works.
const FILES = ["engine-0f3af33319ab.audio.position.worklet.js", "engine-0f3af33319ab.audio.worklet.js", "engine-0f3af33319ab.js", "engine-0f3af33319ab.wasm", "game-835157044c910568.pck", "later-24c717b272083341.pck", "pictures-ecd9bcfa473d5b42.pck", "music/finale-7b9f5fc5f82d.ogg", "music/market-1d88dfc6eedb.ogg", "music/table-a81ab9cb9ff9.ogg", "music/title-efd4692106ad.ogg", "loader/basket-4e707a57d81c.webp", "loader/fish-2b80a885eaee.webp", "loader/loaf-41f46a79716f.webp", "loader/logo-a4a681320f86.webp", "loader/tagline-de-b0ccf4b41497.png", "loader/tagline-en-a1a492187f1c.png", "loader/wood-b7c3b7ec76d7.webp"];
const PACK = "game-835157044c910568.pck";
const CACHE = 'Five Loaves-files';
const PATIENCE = 4000;  // a line that is there but brings nothing: after so many milliseconds the kept page comes

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => event.waitUntil((async () => {
	for (const name of await caches.keys()) {
		if (name.startsWith('Five Loaves-sw-cache-')) await caches.delete(name);  // Godot's worker, up to 0.33
	}
	if (self.registration.navigationPreload) await self.registration.navigationPreload.disable();
	await self.clients.claim();
})()));

self.addEventListener('fetch', (event) => {
	const request = event.request;
	if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
	if (request.mode === 'navigate') event.respondWith(page(request));
	else if (/-[0-9a-f]{12,16}\.[a-z.]+$/.test(request.url)) event.respondWith(file(request, event));
});

const writing = new Set();  // files that are being kept right now: keep() waits for them instead of fetching them again (0.36)
async function file(request, event) {
	const cache = await caches.open(CACHE);
	const kept = await cache.match(request.url);
	if (kept) return kept;
	const answer = await fetch(request);
	if (answer.status === 200) {
		const put = cache.put(request.url, answer.clone()).catch(() => 0).finally(() => writing.delete(put));
		writing.add(put);
		event.waitUntil(put);
	}
	return answer;
}

async function page(request) {
	const kept = await (await caches.open(CACHE)).match('./');
	const fresh = fetch(request, {cache: 'no-cache'}).catch(() => null);
	if (!kept) return (await fresh) || new Response(NOT_YET, {headers: {'Content-Type': 'text/html; charset=utf-8'}});
	const first = await Promise.race([fresh, new Promise((done) => setTimeout(done, PATIENCE, null))]);
	return first && (first.ok || first.type === 'opaqueredirect') ? first : kept;
}

// The page asks for this once everything it needs has come. Nearly all of it is kept by then: the page itself does
// that on the first visit (web/shell.html), file() above on every later one. So nothing big is sent twice.
let keeping = null;
self.addEventListener('message', (event) => {
	if (event.data !== 'keep') return;
	keeping = keeping || keep().catch((err) => 'failed ' + err).finally(() => { keeping = null; });
	event.waitUntil(keeping.then((how) => event.source && event.source.postMessage(how)));
});

async function keep() {
	await Promise.all(writing);
	const cache = await caches.open(CACHE);
	for (const name of FILES) {
		if (await cache.match(name)) continue;
		const answer = await fetch(name);
		if (!answer.ok) return 'failed ' + answer.status + ' ' + name;
		await cache.put(name, answer);
	}
	const answer = await fetch('./', {cache: 'no-cache'}).catch(() => null);
	if (!answer) return 'before, no internet now';
	const words = answer.ok ? await answer.clone().text() : '';
	if (!words.includes(PACK)) return 'later, a new version is on its way';
	await cache.put('./', answer);
	const wanted = ['./', ...FILES].map((name) => new URL(name, self.location).href);
	for (const old of await cache.keys()) {
		if (!wanted.includes(old.url)) await cache.delete(old);
	}
	return 'ok';
}

const NOT_YET = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Five Loaves</title><style>body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
background: #2a1d14; color: #f6ead2; font: 20px/1.5 Georgia, serif; text-align: center; } main { max-width: 22em; padding: 1.5em; }
button { font: inherit; padding: .6em 1.4em; border: 0; border-radius: .6em; background: #4f7a2e; color: #fff; }</style></head>
<body><main><p id="t"></p><button onclick="location.reload()" id="b"></button></main><script>
const de = (navigator.language || '').startsWith('de');
document.documentElement.lang = de ? 'de' : 'en';
document.getElementById('t').textContent = de ? 'Kein Internet. Five Loaves ist auf diesem Gerät noch nicht ganz gespeichert. Öffne es einmal mit Internet, danach spielst du auch ohne.'
	: 'No internet. Five Loaves is not fully saved on this device yet. Open it once with internet, after that it plays without.';
document.getElementById('b').textContent = de ? 'Noch einmal versuchen' : 'Try again';
</script></body></html>`;
