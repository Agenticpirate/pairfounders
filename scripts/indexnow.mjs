// After a deploy, tells Bing, Yandex and other IndexNow engines that every page in the sitemap changed,
// so they re-crawl within minutes. Bing's index also feeds ChatGPT search, Copilot and DuckDuckGo.
import { readFileSync } from 'node:fs';
const host = 'pairfounders.com', key = '7530ae3bad93c0ff84fa550fbf9372e5'; // public on purpose: the engines check it at /<key>.txt
const urlList = [...readFileSync(new URL('../public/sitemap.xml', import.meta.url), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host, key, keyLocation: `https://${host}/${key}.txt`, urlList }),
}).catch((e) => ({ status: 'failed', statusText: e.message }));
console.log(`IndexNow: ${urlList.length} URLs, ${res.status} ${res.statusText || ''}`); // 200/202 = accepted; never fails the deploy
