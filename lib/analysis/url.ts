import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Agent, fetch } from 'undici';
import * as cheerio from 'cheerio';
import { urlInputSchema } from '@/lib/schemas/input';

export function isPublicIp(address: string): boolean {
  const normalized = address.toLowerCase();
  if (normalized.startsWith('::ffff:')) return isPublicIp(normalized.slice(7));
  if (isIP(address) === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && c === 0) || (a === 198 && (b === 18 || b === 19)) || (a === 192 && b === 0 && c === 2) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113));
  }
  if (isIP(address) === 6) return !(normalized === '::1' || normalized === '::' || normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('ff') || normalized.startsWith('2001:db8:'));
  return false;
}

export async function validatePublicUrl(raw: string): Promise<URL> {
  const parsed = new URL(urlInputSchema.parse(raw));
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('Use a public http or https page without embedded credentials.');
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('Local or private URLs cannot be checked.');
  if (parsed.port && !['80', '443'].includes(parsed.port)) throw new Error('Use a public page without a custom port.');
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await resolveHost(host);
  if (!addresses.length || addresses.some(({ address }) => !isPublicIp(address))) throw new Error('This URL resolves to a private or reserved network address.');
  return parsed;
}

export async function fetchReadablePage(raw: string): Promise<{ text: string; url: string; redirectChain: string[] }> {
  let current = raw;
  const redirectChain: string[] = [];
  for (let redirects = 0; redirects < 4; redirects++) {
    const url = await validatePublicUrl(current);
    redirectChain.push(url.toString());
    const addresses = isIP(url.hostname) ? [{ address: url.hostname, family: isIP(url.hostname) }] : await resolveHost(url.hostname);
    if (!addresses.length || addresses.some(({ address }) => !isPublicIp(address))) throw new Error('This URL resolves to a private or reserved network address.');
    const chosen = addresses[0];
    const agent = new Agent({ connect: { lookup: (_host, opts, callback) => {
      if (opts.all) callback(null, [chosen]);
      else callback(null, chosen.address, chosen.family);
    } } });
    try {
      let response;
      try { response = await fetch(url.toString(), { dispatcher: agent, redirect: 'manual', headers: { 'user-agent': 'FIN-SIGHT/0.1 educational content reader', accept: 'text/html,text/plain' }, signal: AbortSignal.timeout(8000) }); }
      catch (error) { throw new Error(error instanceof Error && error.name === 'TimeoutError' ? 'The page timed out. Paste the post text or upload a screenshot.' : 'The page could not be reached or blocked automated reading. Paste the post text or upload a screenshot.'); }
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) throw new Error('The page redirected without a destination. Paste its text or upload a screenshot.');
        current = new URL(location, url).toString();
        continue;
      }
      if (!response.ok) throw new Error(`The page returned HTTP ${response.status}. Paste its text or upload a screenshot.`);
      const type = response.headers.get('content-type') || '';
      if (!/text\/html|text\/plain/i.test(type)) throw new Error('The URL did not return readable text. Paste the post text or upload a screenshot.');
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      if (!response.body) throw new Error('The page had no readable body.');
      for await (const chunk of response.body) {
        bytes += chunk.length;
        if (bytes > 1024 * 1024) throw new Error('The page is too large to read. Paste the relevant text instead.');
        chunks.push(chunk);
      }
      const html = Buffer.concat(chunks).toString('utf8');
      const $ = cheerio.load(html);
      $('script,style,noscript,svg,nav,footer').remove();
      const text = ($('main').text() || $('article').text() || $('body').text() || html).replace(/\s+/g, ' ').trim().slice(0, 20000);
      if (text.length < 15) throw new Error('The page could not be read. Instagram, YouTube, and similar sites often block automated access. Upload a screenshot or paste the text instead.');
      return { text, url: url.toString(), redirectChain };
    } finally { await agent.close(); }
  }
  throw new Error('The page redirected too many times. Paste the text or upload a screenshot.');
}

async function resolveHost(host: string) {
  try { return await lookup(host, { all: true }); }
  catch { throw new Error('The URL could not be reached. Check the address, or paste the text or upload a screenshot instead.'); }
}

/** Best-effort redirect walk for a link inside a message. Never downloads the page body. */
export async function resolveFinalUrl(raw: string): Promise<{ finalUrl: string; redirectChain: string[] }> {
  let current = raw;
  const redirectChain: string[] = [];
  for (let redirects = 0; redirects < 5; redirects++) {
    const url = await validatePublicUrl(current);
    redirectChain.push(url.toString());
    const addresses = isIP(url.hostname) ? [{ address: url.hostname, family: isIP(url.hostname) }] : await resolveHost(url.hostname);
    if (!addresses.length || addresses.some(({ address }) => !isPublicIp(address))) throw new Error('This URL resolves to a private or reserved network address.');
    const chosen = addresses[0];
    const agent = new Agent({ connect: { lookup: (_host, opts, callback) => {
      if (opts.all) callback(null, [chosen]);
      else callback(null, chosen.address, chosen.family);
    } } });
    try {
      const response = await fetch(url.toString(), { dispatcher: agent, redirect: 'manual', method: 'GET', headers: { 'user-agent': 'FIN-SIGHT/0.1 link checker', accept: 'text/html' }, signal: AbortSignal.timeout(5000) });
      await response.body?.cancel().catch(() => undefined);
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) break;
        current = new URL(location, url).toString();
        continue;
      }
      break;
    } finally { await agent.close(); }
  }
  return { finalUrl: redirectChain[redirectChain.length - 1] ?? raw, redirectChain };
}
