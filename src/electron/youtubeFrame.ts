import { app, BrowserWindow, nativeImage, net, session } from 'electron';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { isLocalRasterDataUrl } from '../services/textbook/localImages';

/** High-resolution YouTube stills without cookies or a bundled downloader.
 * The public InnerTube response exposes direct adaptive streams with init and
 * sidx ranges; only the target segment is fetched, then Chromium paints and
 * captures one frame. This is intentionally a small, bounded implementation:
 * no playlist, live stream, cipher-only format, or arbitrary URL is accepted. */

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

export type YoutubeFrameQuality = '1080p' | 'highest';

export interface YoutubeFrameInput { sourceUrl: string; timeSeconds: number; quality?: YoutubeFrameQuality }
export interface YoutubeFrameResult { dataUrl: string; width: number; height: number; quality: string; timeSeconds: number }

const CACHE_DIR = () => path.join(app.getPath('userData'), 'video-frames');
const CACHE_MAX_BYTES = 200 * 1024 * 1024;
const MAX_FRAME_BYTES = 1024 * 1024;
const MAX_PAGE_BYTES = 8 * 1024 * 1024;
const MAX_SEGMENT_BYTES = 16 * 1024 * 1024;
const ANDROID_VERSION = '20.10.38';
const ANDROID_UA = `com.google.android.youtube/${ANDROID_VERSION} (Linux; U; Android 14)`;
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
/** Videos whose direct CDN segments were rejected; the public player is
 * preferred for later frames in the same app session. */
const watchOnlyVideos = new Set<string>();

type PlayerFormat = {
  itag?: number; mimeType?: string; width?: number; height?: number; fps?: number; bitrate?: number;
  contentLength?: string; url?: string; signatureCipher?: string; cipher?: string;
  initRange?: { start?: string; end?: string }; indexRange?: { start?: string; end?: string };
};
type PlayerData = {
  playabilityStatus?: { status?: string; reason?: string };
  videoDetails?: { title?: string; lengthSeconds?: string };
  streamingData?: { adaptiveFormats?: PlayerFormat[] };
};

export function youtubeVideoId(raw: string): string | undefined {
  let url: URL; try { url = new URL(raw); } catch { return undefined; }
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./u, '');
  if (!['youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(host)) return undefined;
  const candidate = host === 'youtu.be' ? url.pathname.split('/').filter(Boolean)[0]
    : url.searchParams.get('v') || /^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})/u.exec(url.pathname)?.[1];
  return candidate && /^[A-Za-z0-9_-]{11}$/u.test(candidate) ? candidate : undefined;
}

async function fetchPlayer(videoId: string, client: 'ANDROID' | 'IOS' = 'ANDROID'): Promise<PlayerData> {
  const clientVersion = client === 'IOS' ? '20.10.4' : ANDROID_VERSION;
  const userAgent = client === 'IOS' ? 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_0 like Mac OS X;)' : ANDROID_UA;
  const response = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': userAgent, Accept: 'application/json' },
    body: JSON.stringify({ context: { client: { clientName: client, clientVersion } }, videoId }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`高清画面接口返回 HTTP ${response.status}`);
  const data = await response.json() as PlayerData;
  if (data.playabilityStatus?.status !== 'OK') throw new Error(`该视频暂不可播放：${data.playabilityStatus?.reason || data.playabilityStatus?.status || '未知原因'}`);
  return data;
}

function isMp4(format: PlayerFormat): boolean { return /^video\/mp4/iu.test(format.mimeType || ''); }
function isAvc(format: PlayerFormat): boolean { return /avc1/iu.test(format.mimeType || ''); }
function validFormat(format: PlayerFormat): boolean {
  return Boolean(format.url && format.initRange && format.indexRange && format.width && format.height
    && Number(format.initRange.start) >= 0 && Number(format.initRange.end) > Number(format.initRange.start)
    && Number(format.indexRange.start) >= 0 && Number(format.indexRange.end) > Number(format.indexRange.start));
}

function chooseFormats(data: PlayerData, quality: YoutubeFrameQuality): PlayerFormat[] {
  const formats = (data.streamingData?.adaptiveFormats || []).filter(validFormat);
  if (!formats.length) return [];
  const ranked = formats.sort((left, right) => (right.height || 0) - (left.height || 0)
    || Number(isMp4(right)) - Number(isMp4(left)) || (right.bitrate || 0) - (left.bitrate || 0));
  const result: PlayerFormat[] = [];
  const add = (format: PlayerFormat | undefined) => { if (format && !result.includes(format)) result.push(format); };
  if (quality === '1080p') {
    add(formats.find(format => isAvc(format) && format.height === 1080));
    add(formats.find(format => isMp4(format) && format.height === 1080));
    add(formats.find(format => isAvc(format) && (format.height || 0) < 1080));
    add(formats.find(format => isMp4(format) && (format.height || 0) < 1080));
  }
  for (const format of ranked) add(format);
  return result.slice(0, 5);
}

type Sidx = { timescale: number; earliest: number; firstOffset: number; refs: Array<{ size: number; duration: number }> };

function parseSidx(buffer: Buffer): Sidx {
  let offset = 0;
  while (offset + 8 <= buffer.length) {
    let size = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    if (size === 1) size = Number(buffer.readBigUInt64BE(offset + 8));
    if (size === 0) size = buffer.length - offset;
    if (type === 'sidx') {
      if (size < 20 || offset + size > buffer.length) throw new Error('高清画面索引无效');
      let cursor = offset + 8;
      const version = buffer[cursor]; cursor += 4;
      cursor += 4; // reference_ID
      const timescale = buffer.readUInt32BE(cursor); cursor += 4;
      const earliest = version === 0 ? buffer.readUInt32BE(cursor) : Number(buffer.readBigUInt64BE(cursor)); cursor += version === 0 ? 4 : 8;
      const firstOffset = version === 0 ? buffer.readUInt32BE(cursor) : Number(buffer.readBigUInt64BE(cursor)); cursor += version === 0 ? 4 : 8;
      cursor += 2;
      const count = buffer.readUInt16BE(cursor); cursor += 2;
      if (!timescale || count < 1 || count > 2000 || cursor + count * 12 > offset + size) throw new Error('高清画面索引超出上限');
      const refs: Sidx['refs'] = [];
      for (let i = 0; i < count; i++) {
        const word = buffer.readUInt32BE(cursor); cursor += 4;
        const refSize = word & 0x7fffffff;
        const duration = buffer.readUInt32BE(cursor); cursor += 4;
        cursor += 4;
        if (!refSize || !duration || refSize > MAX_SEGMENT_BYTES) throw new Error('高清画面分片超出上限');
        refs.push({ size: refSize, duration });
      }
      return { timescale, earliest, firstOffset, refs };
    }
    offset += size;
  }
  throw new Error('高清画面缺少分片索引');
}

async function fetchRange(url: string, start: number, end: number, expected: number): Promise<Buffer> {
  if (end < start || end - start + 1 > expected) throw new Error('高清画面请求范围无效');
  return new Promise<Buffer>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error, value?: Buffer) => {
      if (settled) return; settled = true; clearTimeout(timer);
      if (error) reject(error); else resolve(value!);
    };
    const mediaSession = session.fromPartition('youtube-frame-media', { cache: false });
    const request = net.request({
      method: 'GET', url, redirect: 'follow', session: mediaSession,
      headers: { 'User-Agent': ANDROID_UA, Range: `bytes=${start}-${end}` },
    });
    const timer = setTimeout(() => { try { request.abort(); } catch { /* already finished */ } finish(new Error('高清画面分片超时')); }, 30_000);
    request.on('response', response => {
      const status = response.statusCode;
      if (status !== 206 && status !== 200) {
        try { request.abort(); } catch { /* already finished */ }
        finish(new Error(`高清画面分片返回 HTTP ${status}`)); return;
      }
      const chunks: Buffer[] = []; let length = 0;
      response.on('data', (chunk: Buffer) => {
        length += chunk.length;
        if (length > expected) { try { request.abort(); } catch { /* already closed */ } finish(new Error('高清画面分片超过安全上限')); return; }
        chunks.push(Buffer.from(chunk));
      });
      response.on('end', () => finish(undefined, Buffer.concat(chunks)));
      response.on('error', error => finish(error instanceof Error ? error : new Error('高清画面分片传输失败')));
    });
    request.on('error', error => finish(error instanceof Error ? error : new Error('高清画面分片请求失败')));
    request.end();
  });
}

function localVideoServer(media: Buffer): Promise<{ server: http.Server; url: string; close: () => Promise<void> }> {
  const server = http.createServer((request, response) => {
    const range = /^bytes=(\d*)-(\d*)$/u.exec(request.headers.range || '');
    if (range) {
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Math.min(Number(range[2]), media.length - 1) : media.length - 1;
      if (start >= media.length || end < start) { response.writeHead(416); response.end(); return; }
      response.writeHead(206, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${start}-${end}/${media.length}`, 'Content-Length': end - start + 1 });
      response.end(media.subarray(start, end + 1)); return;
    }
    response.writeHead(200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': media.length });
    response.end(media);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      const address = server.address();
      if (!address || typeof address === 'string') { server.close(); reject(new Error('高清画面本地服务启动失败')); return; }
      resolve({ server, url: `http://127.0.0.1:${address.port}/frame.mp4`, close: async () => {
        server.closeAllConnections();
        await new Promise<void>(done => { server.close(() => done()); setTimeout(done, 500); });
      } });
    });
  });
}

async function captureFrame(media: Buffer, targetSeconds: number, width: number, height: number): Promise<{ imageBytes: Buffer; width: number; height: number }> {
  const server = await localVideoServer(media);
  let window: BrowserWindow | undefined;
  try {
    window = new BrowserWindow({
      width, height, useContentSize: true, show: false, focusable: false, skipTaskbar: true, backgroundColor: '#000000',
      webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false,
        backgroundThrottling: false, webSecurity: true, images: true },
    });
    window.setContentSize(width, height);
    await window.loadURL('about:blank');
    const result = await window.webContents.executeJavaScript(`(async () => {
      try {
      const video = document.createElement('video');
      video.muted = true; video.playsInline = true; video.preload = 'auto';
      video.style.cssText = 'display:block;width:100vw;height:100vh;object-fit:contain;background:#000';
      document.body.style.cssText = 'margin:0;background:#000;overflow:hidden';
      document.body.appendChild(video);
      const wait = (event, timeout = 15_000) => new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout ' + event)), timeout);
        video.addEventListener(event, () => { clearTimeout(timer); resolve(); }, { once: true });
      });
      video.src = ${JSON.stringify(server.url)};
      await wait('loadedmetadata');
      const duration = Number.isFinite(video.duration) ? video.duration : ${targetSeconds};
      video.currentTime = Math.max(0, Math.min(${targetSeconds}, Math.max(0, duration - 0.05)));
      await wait('seeked');
      await Promise.race([
        new Promise(resolve => { if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(() => resolve()); else setTimeout(resolve, 300); }),
        new Promise(resolve => setTimeout(resolve, 1500)),
      ]);
      await new Promise(resolve => setTimeout(resolve, 300));
      return { ok: true, duration: video.duration, videoWidth: video.videoWidth, videoHeight: video.videoHeight,
        error: video.error ? { code: video.error.code, message: video.error.message } : null };
      } catch (error) { return { ok: false, error: String(error && error.message || error) }; }
    })()`) as { ok?: boolean; error?: string | { code?: number; message?: string }; duration?: number; videoWidth?: number; videoHeight?: number };
    if (!result.ok || result.error || !result.videoWidth || !result.videoHeight) {
      const message = typeof result.error === 'string' ? result.error : result.error?.message;
      throw new Error(message || '视频画面读取失败');
    }
    const image = await window.webContents.capturePage({ x: 0, y: 0, width, height });
    const size = image.getSize();
    if (!size.width || !size.height || image.isEmpty()) throw new Error('视频截图为空');
    // NativeImage may reference GPU resources owned by the hidden window. Encode
    // before the finally block destroys it; encoding afterwards can crash.
    let jpeg = image.toJPEG(92);
    for (const quality of [85, 75, 65]) if (jpeg.length > MAX_FRAME_BYTES) jpeg = image.toJPEG(quality);
    if (!jpeg.length || jpeg.length > MAX_FRAME_BYTES) throw new Error('视频截图超过安全大小上限');
    return { imageBytes: jpeg, width: size.width, height: size.height };
  } finally {
    if (window && !window.isDestroyed()) window.destroy();
    await server.close();
  }
}

async function withTimeout<T>(promise: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), milliseconds);
    })]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** The adaptive CDN occasionally rejects the segment range even though the
 * player loads the very same video. In that case the public watch page is the
 * source of truth: let YouTube pick a working stream, seek to the cited time,
 * and read the decoded frame from the page's own video element. The window is
 * hidden, muted, sandboxed and destroyed immediately after one frame. */
async function captureWatchFrame(videoId: string, seconds: number, quality: YoutubeFrameQuality): Promise<{ imageBytes: Buffer; width: number; height: number; quality: string }> {
  const frameSession = session.fromPartition('youtube-frame-watch', { cache: true });
  const window = new BrowserWindow({
    width: 1600, height: 900, useContentSize: true, show: false, focusable: false, skipTaskbar: true, backgroundColor: '#000000',
    webPreferences: { session: frameSession, sandbox: true, contextIsolation: true, nodeIntegration: false,
      backgroundThrottling: false, webSecurity: true, images: true, autoplayPolicy: 'no-user-gesture-required' },
  });
  try {
    window.webContents.setAudioMuted(true);
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    await withTimeout(window.loadURL(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${Math.floor(seconds)}&autoplay=1&mute=1`,
      { userAgent: BROWSER_UA }), 30_000, '视频页面加载超时');
    const result = await withTimeout(window.webContents.executeJavaScript(`(async () => {
      try {
        const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
        const targetQuality = ${JSON.stringify(quality === 'highest' ? 'highres' : 'hd1080')};
        const requestedTime = ${JSON.stringify(seconds)};
        const player = document.querySelector('#movie_player');
        let video = null;
        for (let i = 0; i < 160; i++) {
          video = document.querySelector('video');
          if (video && video.readyState >= 1 && Number.isFinite(video.duration) && video.duration > 0) break;
          await wait(250);
        }
        if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return { ok: false, error: '未找到视频画面' };
        let contentDuration = video.duration;
        try {
          const reported = player && player.getDuration ? Number(player.getDuration()) : 0;
          if (Number.isFinite(reported) && reported > 0) contentDuration = reported;
        } catch { /* use the element duration */ }
        let desired = targetQuality;
        try {
          const available = player && player.getAvailableQualityLevels ? player.getAvailableQualityLevels() : [];
          const rank = ['tiny', 'small', 'medium', 'large', 'hd720', 'hd1080', 'hd1440', 'hd2160', 'highres'];
          const ranked = available.filter(item => rank.includes(item));
          if (${JSON.stringify(quality)} === 'highest' && ranked.length) {
            desired = ranked.reduce((best, item) => rank.indexOf(item) > rank.indexOf(best) ? item : best, ranked[0]);
          }
        } catch { /* keep the default request */ }
        try { if (player && player.setPlaybackQualityRange) player.setPlaybackQualityRange(desired); } catch { /* quality stays adaptive */ }
        try { video.muted = true; await video.play().catch(() => {}); } catch { /* a paused frame is still valid */ }
        const isAdvertisement = () => contentDuration > 90 && Number.isFinite(video.duration) && video.duration > 0 && video.duration < contentDuration * 0.6;
        const target = () => Math.max(0, Math.min(requestedTime, Math.max(0, contentDuration - 0.1)));
        for (let i = 0; i < 160; i++) {
          if (!isAdvertisement() && video.readyState >= 2 && Math.abs(video.currentTime - target()) < 40) break;
          if (!isAdvertisement() && Math.abs(video.currentTime - target()) > 25) { try { video.currentTime = target(); } catch { /* retry below */ } }
          await wait(250);
        }
        const seekTarget = target();
        try {
          if (Math.abs(video.currentTime - seekTarget) > 0.5) video.currentTime = seekTarget;
          await new Promise(resolve => {
            const done = () => { clearTimeout(timer); video.removeEventListener('seeked', done); resolve(); };
            const timer = setTimeout(done, 6000);
            video.addEventListener('seeked', done, { once: true });
          });
          await Promise.race([
            new Promise(resolve => { if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(() => resolve()); else setTimeout(resolve, 500); }),
            wait(2000),
          ]);
          await wait(400);
        } catch { /* use the last decoded frame */ }
        if (!video.videoWidth || !video.videoHeight) return { ok: false, error: '视频画面尺寸无效' };
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        const context = canvas.getContext('2d');
        if (!context) return { ok: false, error: '无法读取视频画面' };
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        let brightness = 1;
        try {
          const probe = document.createElement('canvas'); probe.width = 32; probe.height = 18;
          const probeContext = probe.getContext('2d');
          if (probeContext) {
            probeContext.drawImage(canvas, 0, 0, 32, 18);
            const data = probeContext.getImageData(0, 0, 32, 18).data;
            let bright = 0;
            for (let i = 0; i + 3 < data.length; i += 4) if (data[i] + data[i + 1] + data[i + 2] > 24) bright++;
            brightness = bright / 576;
          }
        } catch { /* the decoded frame is still usable */ }
        const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
        let playedQuality = '';
        try { playedQuality = player && player.getPlaybackQuality ? String(player.getPlaybackQuality()) : ''; } catch { /* optional */ }
        return { ok: true, dataUrl, width: canvas.width, height: canvas.height, quality: playedQuality,
          currentTime: video.currentTime, duration: video.duration, brightness };
      } catch (error) { return { ok: false, error: String(error && error.message || error) }; }
    })()`), 90_000, '视频画面读取超时') as { ok?: boolean; error?: string; dataUrl?: string; width?: number; height?: number; quality?: string; currentTime?: number; duration?: number; brightness?: number };
    if (!result.ok || !result.dataUrl || !/^data:image\/jpeg;base64,/u.test(result.dataUrl)) throw new Error(result.error || '视频画面读取失败');
    if ((result.brightness ?? 1) < 0.005) throw new Error('视频画面尚未就绪');
    let imageBytes: Buffer = Buffer.from(result.dataUrl.slice(result.dataUrl.indexOf(',') + 1), 'base64');
    if (!imageBytes.length) throw new Error('视频截图为空');
    let width = Math.max(0, Math.round(result.width || 0));
    let height = Math.max(0, Math.round(result.height || 0));
    if (imageBytes.length > MAX_FRAME_BYTES) {
      const image = nativeImage.createFromBuffer(imageBytes);
      if (image.isEmpty()) throw new Error('视频截图无效');
      const size = image.getSize(); width = size.width; height = size.height;
      for (const jpegQuality of [85, 75, 65]) {
        imageBytes = image.toJPEG(jpegQuality);
        if (imageBytes.length <= MAX_FRAME_BYTES) break;
      }
    }
    if (!imageBytes.length || imageBytes.length > MAX_FRAME_BYTES) throw new Error('视频截图超过安全大小上限');
    return { imageBytes, width, height, quality: result.quality || `${height}p` };
  } finally {
    if (!window.isDestroyed()) window.destroy();
  }
}

function cacheKey(videoId: string, seconds: number, quality: string): string {
  return createHash('sha256').update(`${videoId}|${seconds.toFixed(3)}|${quality}`).digest('hex');
}

async function readCached(file: string): Promise<{ dataUrl: string; width: number; height: number } | undefined> {
  try {
    const stat = await fs.stat(file);
    if (!stat.isFile() || !stat.size || stat.size > MAX_FRAME_BYTES) return undefined;
    const image = nativeImage.createFromPath(file);
    const size = image.getSize();
    if (!size.width || !size.height || image.isEmpty()) return undefined;
    const dataUrl = `data:image/jpeg;base64,${(await fs.readFile(file)).toString('base64')}`;
    // Older builds could cache an oversized still (for example a 4K frame)
    // under the same key. The reader enforces the textbook raster bounds, so
    // hand back only a frame that the reader can actually display.
    if (!isLocalRasterDataUrl(dataUrl)) return undefined;
    return { dataUrl, width: size.width, height: size.height };
  } catch { return undefined; }
}

async function pruneCache(directory: string): Promise<void> {
  try {
    const entries = await Promise.all((await fs.readdir(directory)).filter(name => name.endsWith('.jpg'))
      .map(async name => ({ name, stat: await fs.stat(path.join(directory, name)) })));
    let total = entries.reduce((sum, entry) => sum + entry.stat.size, 0);
    for (const entry of entries.sort((left, right) => left.stat.mtimeMs - right.stat.mtimeMs)) {
      if (total <= CACHE_MAX_BYTES) break;
      await fs.rm(path.join(directory, entry.name), { force: true });
      total -= entry.stat.size;
    }
  } catch { /* cache cleanup is best effort */ }
}

export async function readYoutubeFrame(input: YoutubeFrameInput): Promise<YoutubeFrameResult> {
  const videoId = youtubeVideoId(input?.sourceUrl || '');
  if (!videoId) throw new Error('只支持公开 YouTube 视频截图');
  const requested = Number(input.timeSeconds);
  if (!Number.isFinite(requested) || requested < 0 || requested > 24 * 3600) throw new Error('视频截图时间无效');
  const quality: YoutubeFrameQuality = input.quality === 'highest' ? 'highest' : '1080p';
  const seconds = Math.round(requested * 1000) / 1000;
  const directory = CACHE_DIR();
  const key = cacheKey(videoId, seconds, quality);
  const file = path.join(directory, `${key}.jpg`);
  await fs.mkdir(directory, { recursive: true }).catch(() => {});
  const cached = await readCached(file);
  if (cached) return { ...cached, quality: `${cached.height}p`, timeSeconds: seconds };
  const renderWithFormat = async (format: PlayerFormat): Promise<YoutubeFrameResult> => {
    if (!format.url || !format.initRange || !format.indexRange) throw new Error('该视频暂不提供高清画面');
    const initStart = Number(format.initRange.start), initEnd = Number(format.initRange.end);
    const indexStart = Number(format.indexRange.start), indexEnd = Number(format.indexRange.end);
    const [init, index] = await Promise.all([
      fetchRange(format.url, initStart, initEnd, MAX_PAGE_BYTES),
      fetchRange(format.url, indexStart, indexEnd, MAX_PAGE_BYTES),
    ]);
    const sidx = parseSidx(index);
    let segmentStart = sidx.earliest / sidx.timescale;
    let offset = indexEnd + 1 + sidx.firstOffset;
    let chosen: { start: number; end: number; offset: number; size: number } | undefined;
    for (const ref of sidx.refs) {
      const duration = ref.duration / sidx.timescale;
      const end = segmentStart + duration;
      if (seconds >= segmentStart && seconds < end) { chosen = { start: segmentStart, end, offset, size: ref.size }; break; }
      segmentStart = end; offset += ref.size;
    }
    if (!chosen) {
      const last = sidx.refs.at(-1)!;
      segmentStart -= last.duration / sidx.timescale;
      offset -= last.size;
      chosen = { start: segmentStart, end: segmentStart + last.duration / sidx.timescale, offset, size: last.size };
    }
    const segment = await fetchRange(format.url, chosen.offset, chosen.offset + chosen.size - 1, MAX_SEGMENT_BYTES);
    const media = Buffer.concat([init, segment]);
    const width = Math.max(2, Math.min(3840, format.width || 1920));
    const height = Math.max(2, Math.min(2160, format.height || 1080));
    const captured = await captureFrame(media, seconds, width, height);
    const imageBytes = captured.imageBytes;
    if (!imageBytes.length || imageBytes.length > MAX_FRAME_BYTES) throw new Error('视频截图超过安全大小上限');
    await fs.writeFile(file, imageBytes).catch(() => {});
    await pruneCache(directory);
    return { dataUrl: `data:image/jpeg;base64,${imageBytes.toString('base64')}`, width: captured.width, height: captured.height,
      quality: `${captured.height}p`, timeSeconds: seconds };
  };
  let lastError: unknown;
  if (!watchOnlyVideos.has(videoId)) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const data = await fetchPlayer(videoId, attempt === 0 ? 'ANDROID' : 'IOS');
        const formats = chooseFormats(data, quality);
        if (!formats.length) throw new Error('该视频暂不提供高清画面');
        for (const format of formats) {
          try {
            return await renderWithFormat(format);
          } catch (error) {
            lastError = error;
            // A 1080p CDN URL can be rejected while another 1080p codec or a
            // lower rendition still works; try the remaining bounded formats.
          }
        }
      } catch (error) {
        lastError = error;
      }
      // Attempt 1 uses the iOS player response, which often has independent
      // signed CDN URLs when the Android stream is rejected.
    }
  }
  // Some videos reject every direct segment request (HTTP 403) while the
  // public player still decodes them. Use the player's frame as a fallback.
  try {
    const captured = await captureWatchFrame(videoId, seconds, quality);
    watchOnlyVideos.add(videoId);
    const imageBytes = captured.imageBytes;
    await fs.writeFile(file, imageBytes).catch(() => {});
    await pruneCache(directory);
    return { dataUrl: `data:image/jpeg;base64,${imageBytes.toString('base64')}`, width: captured.width, height: captured.height,
      quality: `${captured.height}p`, timeSeconds: seconds };
  } catch (watchError) {
    if (!(watchError instanceof Error)) throw lastError instanceof Error ? lastError : new Error('视频画面读取失败');
    // A definitive playability error from the API is more useful than a
    // generic "no frame" message from the page.
    if (lastError instanceof Error && /暂不可播放|不存在|私享|会员/u.test(lastError.message)) throw lastError;
    throw watchError;
  }
}
