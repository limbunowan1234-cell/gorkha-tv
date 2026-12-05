import { json } from '../../../shared/http.js';
import { resolveSessionKey, recordSessionActivity, checkRateLimit } from '../../../shared/db.js';

// Fired once per page load from gorkhatv2/js/auth.js's initAuthNav() — the
// one choke point that already runs on every public page. Powers the admin
// analytics dashboard's DAU/MAU/new-vs-returning numbers. Best-effort: never
// surfaces an error to the viewer, same spirit as videos/[id]/progress.js.
const MAX_PINGS_PER_WINDOW = 60; // one ping per page load — generous for a normal browsing session

// Crawlers, link previewers, monitors and scripted clients — never counted
// as visitors even if they reach this endpoint.
const BOT_UA = /bot\b|bot\/|crawl|spider|slurp|mediapartners|adsbot|google-inspectiontool|googleother|apis-google|feedfetcher|lighthouse|pagespeed|headless|phantom|puppeteer|playwright|selenium|preview|facebookexternalhit|embedly|whatsapp|telegram|discord|python|curl|wget|httpclient|okhttp|axios|node-fetch|undici|go-http|java\/|libwww|scrapy|monitor|uptime|pingdom/i;

export async function onRequestPost(context) {
  const { request, env } = context;
  const ua = request.headers.get('User-Agent') || '';
  if (!ua || BOT_UA.test(ua)) return json({ ok: true });
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';

  const { allowed } = await checkRateLimit(env.DB, `track-ping:${ip}`, MAX_PINGS_PER_WINDOW);
  if (!allowed) return json({ ok: false });

  try {
    const { sessionKey, setCookieHeader } = await resolveSessionKey(env.DB, request);
    await recordSessionActivity(env.DB, sessionKey);
    return json({ ok: true }, setCookieHeader ? { headers: { 'Set-Cookie': setCookieHeader } } : {});
  } catch {
    return json({ ok: false });
  }
}
