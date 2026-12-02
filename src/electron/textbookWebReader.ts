import http from 'node:http';
import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { createGunzip, createInflate, createBrotliDecompress } from 'node:zlib';
import { extractStructuredDocument } from './documentParsers';
import { textbookPublicUrl } from '../services/textbook/boundUrls';
import type { TextbookBoundUrl, TextbookWebPointer } from '../services/textbook/webTypes';
import { assertReadableText, decodeTextbookBody, extractTextbookHtml, extractTextbookPageTitle, extractTextbookTranscript, extractPublicVideoData,
  extractYouTubeCaptionTracks, formatTranscriptTimestamp, isTextbookVideoPage, isTextbookCatalogPage, type HtmlContentKind } from './textbookWebContent';
import { extractTextbookImageLinks, extractTextbookMarkdownImages } from './textbookWebContent';
import { fetchTranscript as fetchYouTubeTranscript } from 'youtube-transcript';
export { extractTextbookHtml, extractTextbookTranscript, decodeTextbookBody } from './textbookWebContent';

export interface PublicBody { bytes: Buffer; url: string; contentType: string }
export interface ReadWebBody { text: string; title?: string; finalUrl: string; contentType: string; format: TextbookWebPointer['format']; transcriptUrl?: string; contentKind?: HtmlContentKind; acquisition?: 'anonymous_browser' | 'provider_api'; images?: Array<{ url: string; alt: string }> }
export interface PublicFetchDependencies { resolve: typeof lookup; request: typeof http.request }
const MAX_BYTES = 12_000_000;
/** Match Chromium's response-header ceiling. Node's 16 KB default rejects
 * ordinary sites that send many Set-Cookie/link headers before the body. */
export const MAX_PUBLIC_HEADER_BYTES = 256 * 1024;
async function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted(); let listener: () => void;
  try { return await Promise.race([work, new Promise<never>((_, reject) => {
    listener = () => reject(signal.reason); signal.addEventListener('abort', listener, { once: true });
  })]); } finally { signal.removeEventListener('abort', listener!); }
}
/** Positive public-address allowlist, including IPv4-mapped IPv6 and transition networks. */
export function isTextbookPublicIp(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && [0, 168].includes(b))
      || (a === 100 && b >= 64 && b <= 127) || (a === 198 && [18, 19, 51].includes(b)) || (a === 203 && b === 0));
  }
  if (isIP(address) !== 6) return false;
  // Global unicast only: excludes ::ffff mappings, local/link-local/multicast and NAT64.
  const first = parseInt(address.split(':')[0], 16);
  const second = parseInt(address.split(':')[1] || '0', 16);
  return first >= 0x2000 && first <= 0x3fff && first !== 0x2002
    && !(first === 0x2001 && (second === 0 || second === 2 || second === 0xdb8 || (second >= 0x10 && second <= 0x2f)));
}
/** Clash-style TUN/proxy DNS commonly maps public video hosts to this
 * benchmarking range. It is not a real destination; the local proxy routes
 * by the original Host header. Only known public video hosts may use it. */
function isVideoProxyFakeIp(address: string): boolean {
  if (isIP(address) === 6) {
    // Some Clash fake-IP DNS configurations also return this placeholder
    // alongside 198.18.0.0/15; it is never used as the pinned IPv4 target.
    return address === '2001::1' || address === '2001:0::1';
  }
  if (isIP(address) !== 4) return false;
  const [a, b] = address.split('.').map(Number);
  return a === 198 && (b === 18 || b === 19);
}
const VIDEO_PROXY_HOST = /(?:^|\.)(?:youtube\.com|youtu\.be|bilibili\.com|vimeo\.com|youku\.com|icourse163\.org|open\.163\.com|xuetangx\.com)$/iu;
/** Bilibili's subtitle CDN is not a page host, but Clash fake-IP commonly
 * rewrites it too. Only the public caption object paths may use that range. */
function isBilibiliCaptionUrl(url: URL): boolean {
  return /(?:^|\.)hdslb\.com$/iu.test(url.hostname) && /\/bfs\/(?:subtitle|ai_subtitle)\//u.test(url.pathname);
}
/** Shared by direct downloads and the browser's pinned network gateway. */
export async function resolveTextbookPublicTarget(raw: string, signal: AbortSignal, resolve = lookup) {
  signal.throwIfAborted(); const url = new URL(textbookPublicUrl(raw));
  const host = url.hostname.replace(/^\[|\]$/gu, '');
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.localhost')) throw new Error('不读取本机或内网资源');
  const addresses = await abortable(resolve(host, { all: true, verbatim: true }), signal);
  signal.throwIfAborted();
  const allowProxyFakeIp = VIDEO_PROXY_HOST.test(host) || isBilibiliCaptionUrl(url);
  if (!addresses.length || addresses.some(item => !isTextbookPublicIp(item.address)
    && !(allowProxyFakeIp && isVideoProxyFakeIp(item.address)))) throw new Error('资源域名指向内网、保留或不安全地址');
  return { url, addresses, pinned: addresses[0] };
}
export async function fetchTextbookPublicBody(raw: string, signal?: AbortSignal, dependencies?: PublicFetchDependencies): Promise<PublicBody> {
  // One deadline across DNS, all redirects and response body; never send cookies/auth/referrers.
  const deadline = AbortSignal.timeout(30_000);
  const abort = signal ? AbortSignal.any([signal, deadline]) : deadline;
  let current = textbookPublicUrl(raw);
  for (let redirect = 0; redirect <= 5; redirect++) {
    // Validate every returned address, then PIN that address in the actual socket lookup.
    const { url, addresses, pinned } = await resolveTextbookPublicTarget(current, abort, dependencies?.resolve);
    const result = await new Promise<PublicBody | { redirect: string }>((resolve, reject) => {
      let responseFailure: ((error: unknown) => void) | undefined;
      const request = (dependencies?.request || (url.protocol === 'https:' ? https : http).request)(url, {
        method: 'GET', signal: abort, maxHeaderSize: MAX_PUBLIC_HEADER_BYTES,
        headers: { 'User-Agent': 'TraderNote-Textbook/1.0', Accept: 'text/html,application/pdf,text/plain,*/*;q=0.5', 'Accept-Encoding': 'gzip, deflate, br' },
        lookup: (_name, options, callback) => {
          // Node's autoSelectFamily requests an array; still return only the pinned address.
          if (options.all) (callback as unknown as (error: null, values: typeof addresses) => void)(null, [pinned]);
          else callback(null, pinned.address, pinned.family);
        },
      }, (response) => {
        const status = response.statusCode || 0;
        if ([301, 302, 303, 307, 308].includes(status)) {
          const location = response.headers.location; response.destroy();
          if (!location) reject(new Error('网页跳转缺少目标地址'));
          else { try { resolve({ redirect: new URL(location, url).href }); } catch { reject(new Error('网页跳转目标地址无效')); } }
          return;
        }
        if (status < 200 || status >= 300) { response.destroy(); reject(new Error(`公开资源返回 HTTP ${status}`)); return; }
        const encoding = String(response.headers['content-encoding'] || 'identity').toLowerCase().trim();
        if (!['identity', 'gzip', 'deflate', 'br'].includes(encoding)) { response.destroy(); reject(new Error('在线资源压缩格式不受支持')); return; }
        if (Number(response.headers['content-length']) > MAX_BYTES) { response.destroy(); reject(new Error('在线资源超过 12 MB，请下载为本地资料')); return; }
        // Bound BOTH wire bytes and inflated bytes; abort/error destroys the whole pipeline.
        const decoded = encoding === 'gzip' ? createGunzip() : encoding === 'deflate' ? createInflate()
          : encoding === 'br' ? createBrotliDecompress() : new PassThrough();
        const chunks: Buffer[] = []; let wireLength = 0, length = 0, settled = false;
        const cleanup = () => abort.removeEventListener('abort', cancelled);
        const fail = (error: unknown) => {
          if (settled) return; settled = true; cleanup(); response.unpipe(decoded); response.destroy(); decoded.destroy(); reject(error);
        };
        responseFailure = fail;
        const cancelled = () => fail(abort.reason); abort.addEventListener('abort', cancelled, { once: true });
        response.on('error', fail); response.on('aborted', () => fail(new Error('网页正文传输中断')));
        decoded.on('error', () => fail(new Error('在线资源压缩正文损坏或解压失败，未作为教材证据')));
        response.on('data', (chunk: Buffer) => {
          wireLength += chunk.length; if (wireLength > MAX_BYTES) fail(new Error('在线资源超过 12 MB，请下载为本地资料'));
        });
        decoded.on('data', (chunk: Buffer) => {
          length += chunk.length;
          if (length > MAX_BYTES) { fail(new Error('在线资源解压后超过 12 MB，请下载为本地资料')); return; }
          chunks.push(chunk);
        });
        decoded.on('end', () => {
          if (settled) return; settled = true; cleanup();
          resolve({ bytes: Buffer.concat(chunks), url: url.href, contentType: String(response.headers['content-type'] || '') });
        });
        if (abort.aborted) cancelled(); else response.pipe(decoded);
      });
      request.on('error', error => responseFailure ? responseFailure(error) : reject(error)); request.end();
    });
    if (!('redirect' in result)) return result;
    current = textbookPublicUrl(result.redirect);
  }
  throw new Error('在线资源跳转次数过多');
}

/** Small public subtitle adapter. No sign-in cookies, signing bypass or speech
 * recognition. Bilibili hides the player subtitle list from anonymous callers,
 * but its public dm/view metadata still exposes the same public tracks; every
 * AI track is checked against the current aid+cid before it can be used. */
type BilibiliSubtitleTrack = { lan?: string; lan_doc?: string; subtitle_url?: string; type?: number; ai_type?: number };
function bilibiliPublicSubtitleUrl(track: BilibiliSubtitleTrack): string | undefined {
  if (typeof track.subtitle_url !== 'string' || !track.subtitle_url) return undefined;
  try { return textbookPublicUrl(track.subtitle_url.startsWith('//') ? `https:${track.subtitle_url}` : track.subtitle_url); }
  catch { return undefined; }
}
/** Lower is better. A path that names a different aid+cid is never accepted. */
function bilibiliSubtitleRank(track: BilibiliSubtitleTrack, url: string, aid: number, cid: number): number | undefined {
  let path: string; try { path = new URL(url).pathname; } catch { return undefined; }
  const lan = String(track.lan || '').toLowerCase();
  const chinese = lan === 'zh' || lan.startsWith('zh-') || /中文/u.test(String(track.lan_doc || ''));
  const aiPath = path.startsWith('/bfs/ai_subtitle/');
  if (aiPath) {
    const prefix = `/bfs/ai_subtitle/prod/${aid}${cid}`;
    if (path.startsWith(prefix)) {
      const digest = path.slice(prefix.length);
      // Original AI tracks embed aid+cid followed by a 32-char digest.
      return /^[0-9a-f]{32}$/iu.test(digest) ? (chinese ? 1 : 10) : undefined;
    }
    // Auto-translated tracks use a digest-only path; the request's oid binds them.
    if (/^\/bfs\/ai_subtitle\/prod\/[0-9a-f]{32}$/iu.test(path)) return chinese ? 2 : 11;
    return undefined;
  }
  if (path.startsWith('/bfs/subtitle/')) return chinese ? 0 : 9;
  return chinese ? 5 : 12;
}
async function bilibiliCaptionUrls(pageUrl: string, fetchBody: typeof fetchTextbookPublicBody, signal: AbortSignal): Promise<string[]> {
  const page = new URL(pageUrl);
  if (!/(?:^|\.)bilibili\.com$/iu.test(page.hostname)) return [];
  const id = /\/video\/(BV[a-zA-Z0-9]{10}|av\d{1,20})(?:\/|$)/u.exec(page.pathname)?.[1];
  if (!id) return [];
  const key = id.startsWith('BV') ? `bvid=${id}` : `aid=${id.slice(2)}`;
  const json = async (url: string): Promise<Record<string, any>> => {
    const body = await fetchBody(textbookPublicUrl(url), signal);
    if (body.bytes.length > 1_000_000) throw new Error('公开字幕接口响应超过上限');
    try {
      const value = JSON.parse(decodeTextbookBody(body.bytes, body.contentType));
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid'); return value;
    } catch { throw new Error('公开字幕接口未返回有效数据'); }
  };
  const view = await json(`https://api.bilibili.com/x/web-interface/view?${key}`);
  if (view.code !== 0 || !view.data) throw new Error('公开字幕接口不可访问，未使用登录态或绕过站点限制');
  const aid = Number(view.data.aid);
  const requestedPart = Number(page.searchParams.get('p') || '1');
  const part = (Array.isArray(view.data.pages) ? view.data.pages : []).find((item: { page?: number }) => item.page === requestedPart);
  const cid = Number(part?.cid ?? (requestedPart === 1 ? view.data.cid : undefined));
  if (!Number.isSafeInteger(aid) || aid <= 0 || !Number.isSafeInteger(cid) || cid <= 0) throw new Error('没有找到当前视频分集的公开字幕信息');
  const tracks: BilibiliSubtitleTrack[] = [];
  try {
    const dm = await json(`https://api.bilibili.com/x/v2/dm/view?aid=${aid}&oid=${cid}&type=1`);
    if (dm.code === 0 && dm.data) tracks.push(...(Array.isArray(dm.data.subtitle?.subtitles) ? dm.data.subtitle.subtitles : []));
  } catch (error) { signal.throwIfAborted(); }
  let loginRequired = false;
  if (!tracks.some(track => bilibiliPublicSubtitleUrl(track))) {
    const player = await json(`https://api.bilibili.com/x/player/wbi/v2?${key}&cid=${cid}`);
    if (player.code === 0 && player.data) {
      if (player.data.need_login_subtitle) loginRequired = true;
      else tracks.push(...(Array.isArray(player.data.subtitle?.subtitles) ? player.data.subtitle.subtitles : []));
    }
  }
  const urls = tracks.map(track => {
    const url = bilibiliPublicSubtitleUrl(track);
    const rank = url ? bilibiliSubtitleRank(track, url, aid, cid) : undefined;
    return url && rank !== undefined ? { url, rank } : undefined;
  }).filter((item): item is { url: string; rank: number } => Boolean(item))
    .sort((left, right) => left.rank - right.rank || left.url.localeCompare(right.url))
    .map(item => item.url);
  const hadUsableUrl = tracks.some(track => Boolean(bilibiliPublicSubtitleUrl(track)));
  if (!urls.length && loginRequired) throw new Error('该视频没有可匿名读取的公开字幕（B 站字幕需要登录，未使用登录 Cookie）；请绑定公开文字稿或本地字幕');
  if (!urls.length && hadUsableUrl) throw new Error('公开字幕与当前视频不匹配，未作为教材证据；请绑定公开文字稿或本地字幕');
  return [...new Set(urls)].slice(0, 3);
}
async function readVideoTranscript(pageUrl: string, html: string, tracks: string[], fetchBody: typeof fetchTextbookPublicBody,
  signal: AbortSignal): Promise<{ text: string; transcriptUrl: string }> {
  const published = extractPublicVideoData(html, pageUrl);
  if (published.transcript) return { text: published.transcript, transcriptUrl: pageUrl };
  let lastError: unknown;
  const candidates = [...tracks, ...published.captions,
    ...extractYouTubeCaptionTracks(html, pageUrl).map(track => track.url)];
  if (!candidates.length) {
    try { candidates.push(...await bilibiliCaptionUrls(pageUrl, fetchBody, signal)); }
    catch (error) { signal.throwIfAborted(); lastError = error; }
  }
  for (const raw of [...new Set(candidates)].slice(0, 3)) {
    try {
      const body = await fetchBody(textbookPublicUrl(new URL(raw, pageUrl).href), signal); signal.throwIfAborted();
      if (body.contentType.toLowerCase().includes('html')) throw new Error('字幕链接返回了网页，未取得真实字幕');
      const timed = /(?:^|\.)(?:youtube\.com|youtu\.be)$/iu.test(new URL(pageUrl).hostname);
      const text = extractTextbookTranscript(decodeTextbookBody(body.bytes, body.contentType), { timestamps: timed }); assertReadableText(text);
      return { text, transcriptUrl: body.url };
    } catch (error) { signal.throwIfAborted(); lastError = error; }
  }
  // Some networks/proxies return an empty document from the signed timedtext
  // URL. The public InnerTube caption adapter is a second, read-only path.
  try {
    const host = new URL(pageUrl).hostname;
    if (/(?:^|\.)youtube\.com$/iu.test(host) || /(?:^|\.)youtu\.be$/iu.test(host)) {
      const rows = await Promise.race([
        fetchYouTubeTranscript(pageUrl),
        new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })),
      ]);
      const stamp = (ms: number) => formatTranscriptTimestamp(ms / 1000);
      const text = rows.map(row => `${stamp(row.offset)} ${String(row.text || '').replace(/\s+/gu, ' ').trim()}`)
        .filter(line => line.replace(/^\[\d{2}:\d{2}:\d{2}\]\s*/u, '').trim()).join('\n\n');
      assertReadableText(text);
      return { text, transcriptUrl: pageUrl };
    }
  } catch (error) { signal.throwIfAborted(); lastError = error; }
  if (lastError) throw lastError;
  throw new Error('视频未取得公开字幕/文字稿；标题、课程简介和目录不会作为视频内容证据');
}
export async function readTextbookBoundBody(resource: TextbookBoundUrl, signal?: AbortSignal,
  fetchBody = fetchTextbookPublicBody): Promise<ReadWebBody> {
  // A single budget covers page, metadata and subtitle requests, not 30 seconds per subrequest.
  const deadline = AbortSignal.timeout(30_000), abort = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const body = await fetchBody(textbookPublicUrl(resource.url), abort); abort.throwIfAborted();
  const type = body.contentType.split(';')[0].toLowerCase(), extension = path.extname(new URL(body.url).pathname).toLowerCase();
  const decode = () => decodeTextbookBody(body.bytes, body.contentType);
  const prefix = body.bytes.subarray(0, 1024).toString('latin1');
  const pdfMagic = /^\s*%PDF-/u.test(prefix), htmlMagic = /^\s*(?:<!doctype html|<html\b)/iu.test(prefix);
  const declaredPdf = type === 'application/pdf' || extension === '.pdf';
  if (declaredPdf && !pdfMagic) throw new Error('资源未返回有效 PDF（可能是错误页或下载说明），未作为教材正文');
  let text: string; let title: string | undefined; let format: ReadWebBody['format']; let transcriptUrl: string | undefined; let contentKind: HtmlContentKind | undefined;
  let images: ReadWebBody['images'];
  const fileType = pdfMagic ? 'pdf'
    : type.includes('presentationml') || extension === '.pptx' ? 'pptx'
    : type.includes('wordprocessingml') || extension === '.docx' ? 'docx' : undefined;
  if (fileType) {
    const directory = await mkdtemp(path.join(tmpdir(), 'loginote-textbook-'));
    try {
      const file = path.join(directory, `source.${fileType}`); await writeFile(file, body.bytes);
      const parsed = await extractStructuredDocument(file, fileType, resource.id);
      // Keep page/slide/paragraph positions with the real extracted text.
      text = parsed.blocks.map((block) => `[位置 ${JSON.stringify(block.locator)}]\n${parsed.normalizedText.slice(block.textStart, block.textEnd)}`).join('\n\n');
      format = 'document';
    } finally { await rm(directory, { recursive: true, force: true }); }
  } else if (type === 'text/vtt' || type.includes('ttml') || type.includes('subrip') || ['.vtt', '.srt', '.ttml'].includes(extension)
    || (type.includes('json') && /"(?:body|events)"\s*:/u.test(prefix))) {
    text = extractTextbookTranscript(decode()); format = 'transcript';
  } else if (type.includes('html') || htmlMagic) {
    const raw = decode(), html = extractTextbookHtml(raw, false);
    title = extractTextbookPageTitle(raw);
    const isVideo = isTextbookVideoPage(body.url, resource.resourceType)
      || (!html.hasArticle && (html.hasVideo || html.tracks.length > 0 || extractPublicVideoData(raw, body.url).hasVideo));
    if (isVideo) {
      const transcript = await readVideoTranscript(body.url, raw, html.tracks, fetchBody, abort);
      text = transcript.text; transcriptUrl = transcript.transcriptUrl; format = 'transcript';
    } else {
      if (isTextbookCatalogPage(body.url)) throw new Error('该链接仅是课程/书籍介绍或目录页，未取得讲授正文；请绑定具体讲义、文章或公开字幕');
      const parsed = extractTextbookHtml(raw); text = parsed.text; contentKind = parsed.contentKind; format = 'html';
      images = extractTextbookImageLinks(raw, body.url);
    }
  } else if (type.startsWith('text/plain') || type.includes('markdown') || ['.txt', '.md'].includes(extension)) {
    text = decode(); format = 'text'; images = extractTextbookMarkdownImages(text, body.url);
  } else throw new Error('该链接不是可读取的正文、PDF/PPTX/DOCX 或文字字幕，请下载为本地资料');
  abort.throwIfAborted(); assertReadableText(text);
  return { text: text.trim(), ...(title ? { title } : {}), format, finalUrl: body.url, contentType: body.contentType.slice(0, 200),
    ...(transcriptUrl ? { transcriptUrl } : {}), ...(contentKind ? { contentKind } : {}), ...(images?.length ? { images } : {}) };
}
