// Sourdine de CET appareil. Gardée dans un cache pour que le service worker (notifications) la lise aussi.
const CACHE = "onlyus-sourdine", CLE = "onlyus-sourdine";
export const finSourdine = () => { try { return Number(localStorage.getItem(CLE)) || 0; } catch { return 0; } };
export const enSourdine = () => finSourdine() > Date.now();
export async function regler(fin) {
  try { localStorage.setItem(CLE, String(fin)); } catch { /* non mémorisé */ }
  const cache = await caches.open(CACHE);
  await cache.put("etat", new Response(String(fin)));
}
