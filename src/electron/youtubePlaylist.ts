import { net, session } from 'electron';
import { YOUTUBE_PLAYLIST_MAX_VIDEOS, youtubePlaylistId, youtubeVideoUrl,
  type YoutubePlaylistResult, type YoutubePlaylistVideo } from '../services/youtubeUrls';

const RESPONSE_LIMIT = 8 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 20_000;
const MAX_PLAYLIST_PAGES = 30;
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const CLIENT_CONTEXT = { client: { clientName: 'WEB', clientVersion: '2.20240101.00.00', hl: 'zh-CN', gl: 'US' } };

type JsonObject = Record<string, any>;

function walk(value: unknown, visit: (node: JsonObject) => void): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) { for (const item of value) walk(item, visit); return; }
  const node = value as JsonObject;
  visit(node);
  for (const child of Object.values(node)) walk(child, visit);
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (!value || typeof value !== 'object') return '';
  const node = value as JsonObject;
  if (typeof node.content === 'string') return node.content;
  if (typeof node.simpleText === 'string') return node.simpleText;
  if (Array.isArray(node.runs)) return node.runs.map((run: any) => typeof run?.text === 'string' ? run.text : '').join('');
  return '';
}

function cleanTitle(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 300);
}

function parsePage(data: JsonObject): { title: string; videos: YoutubePlaylistVideo[]; tokens: string[] } {
  const videos = new Map<string, YoutubePlaylistVideo>();
  const tokens = new Set<string>();
  let title = '';
  walk(data, (node) => {
    const lockup = node.lockupViewModel;
    const videoId = typeof lockup?.contentId === 'string' ? lockup.contentId : '';
    if (/^[A-Za-z0-9_-]{11}$/u.test(videoId) && !videos.has(videoId)) {
      const videoTitle = cleanTitle(textOf(lockup.metadata?.lockupMetadataViewModel?.title));
      videos.set(videoId, { videoId, title: videoTitle, url: youtubeVideoUrl(videoId) });
    }
    const legacy = node.playlistVideoRenderer;
    const legacyId = typeof legacy?.videoId === 'string' ? legacy.videoId : '';
    if (/^[A-Za-z0-9_-]{11}$/u.test(legacyId) && !videos.has(legacyId)) {
      videos.set(legacyId, { videoId: legacyId, title: cleanTitle(textOf(legacy.title)), url: youtubeVideoUrl(legacyId) });
    }
    const token = node.continuationCommand?.token;
    if (typeof token === 'string' && token.length <= 8_000) tokens.add(token);
    if (!title && node.playlistMetadataRenderer) title = cleanTitle(textOf(node.playlistMetadataRenderer.title));
    if (!title && node.playlistHeaderRenderer) title = cleanTitle(textOf(node.playlistHeaderRenderer.title));
    if (!title && node.pageHeaderRenderer) title = cleanTitle(textOf(node.pageHeaderRenderer.pageTitle));
  });
  return { title, videos: [...videos.values()], tokens: [...tokens] };
}

function postBrowse(payload: JsonObject): Promise<JsonObject> {
  return new Promise<JsonObject>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error, value?: JsonObject) => {
      if (settled) return; settled = true; clearTimeout(timer);
      if (error) reject(error); else resolve(value!);
    };
    const playlistSession = session.fromPartition('youtube-playlist', { cache: false });
    const request = net.request({ method: 'POST', url: 'https://www.youtube.com/youtubei/v1/browse?prettyPrint=false',
      session: playlistSession, redirect: 'follow', headers: { 'Content-Type': 'application/json', 'User-Agent': BROWSER_UA, 'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8' } });
    const timer = setTimeout(() => { try { request.abort(); } catch { /* already finished */ } finish(new Error('播放列表读取超时')); }, REQUEST_TIMEOUT_MS);
    request.on('response', response => {
      if (response.statusCode !== 200) {
        try { request.abort(); } catch { /* already finished */ }
        finish(new Error(`播放列表接口返回 HTTP ${response.statusCode}`)); return;
      }
      const chunks: Buffer[] = [];
      let length = 0;
      response.on('data', (chunk: Buffer) => {
        length += chunk.length;
        if (length > RESPONSE_LIMIT) { try { request.abort(); } catch { /* already closed */ } finish(new Error('播放列表响应超过安全上限')); return; }
        chunks.push(Buffer.from(chunk));
      });
      response.on('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('播放列表响应格式无效');
          finish(undefined, parsed as JsonObject);
        } catch (error) { finish(error instanceof Error ? error : new Error('播放列表响应格式无效')); }
      });
      response.on('error', error => finish(error instanceof Error ? error : new Error('播放列表传输失败')));
    });
    request.on('error', error => finish(error instanceof Error ? error : new Error('播放列表请求失败')));
    request.write(JSON.stringify(payload));
    request.end();
  });
}

/** Read public playlist entries through YouTube's own public browse endpoint.
 * Only the list id is accepted; no cookies, account context, arbitrary URL or
 * private playlist access is attempted. */
export async function readYouTubePlaylist(rawUrl: string): Promise<YoutubePlaylistResult> {
  const listId = youtubePlaylistId(rawUrl);
  if (!listId) throw new Error('只支持公开的 YouTube 播放列表链接（youtube.com/playlist?list=…）');
  let data = await postBrowse({ context: CLIENT_CONTEXT, browseId: `VL${listId}` });
  let page = parsePage(data);
  let title = page.title;
  const videos = new Map(page.videos.map(video => [video.videoId, video]));
  const pending = [...page.tokens];
  const used = new Set<string>();
  let pages = 1;
  while (pending.length && videos.size < YOUTUBE_PLAYLIST_MAX_VIDEOS && pages < MAX_PLAYLIST_PAGES) {
    const token = pending.shift()!;
    if (used.has(token)) continue;
    used.add(token);
    data = await postBrowse({ context: CLIENT_CONTEXT, continuation: token });
    pages += 1;
    page = parsePage(data);
    if (!title) title = page.title;
    for (const video of page.videos) if (!videos.has(video.videoId)) videos.set(video.videoId, video);
    for (const next of page.tokens) if (!used.has(next)) pending.push(next);
  }
  if (!videos.size) throw new Error('播放列表为空或不可公开读取');
  const result = [...videos.values()].slice(0, YOUTUBE_PLAYLIST_MAX_VIDEOS);
  return {
    title: title || 'YouTube 播放列表',
    videos: result,
    truncated: videos.size > result.length || pages >= MAX_PLAYLIST_PAGES,
  };
}
