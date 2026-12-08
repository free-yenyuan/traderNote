import { net, session } from 'electron';
import { BILIBILI_PLAYLIST_MAX_VIDEOS, bilibiliCollectionId, bilibiliVideoId, bilibiliVideoUrl,
  type BilibiliPlaylistResult, type BilibiliPlaylistVideo } from '../services/bilibiliUrls';

const RESPONSE_LIMIT = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 20_000;
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function cleanTitle(value: unknown): string {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 300);
}

function requestJson(url: string, label: string): Promise<Record<string, any>> {
  return new Promise<Record<string, any>>((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error, value?: Record<string, any>) => {
      if (settled) return; settled = true; clearTimeout(timer);
      if (error) reject(error); else resolve(value!);
    };
    const biliSession = session.fromPartition('bilibili-playlist', { cache: false });
    const request = net.request({ method: 'GET', url, session: biliSession, redirect: 'follow',
      headers: { 'User-Agent': BROWSER_UA, Referer: 'https://www.bilibili.com/', Accept: 'application/json' } });
    const timer = setTimeout(() => { try { request.abort(); } catch { /* already finished */ } finish(new Error(`${label}读取超时`)); }, REQUEST_TIMEOUT_MS);
    request.on('response', response => {
      if (response.statusCode !== 200) {
        try { request.abort(); } catch { /* already finished */ }
        finish(new Error(`${label}接口返回 HTTP ${response.statusCode}`)); return;
      }
      const chunks: Buffer[] = [];
      let length = 0;
      response.on('data', (chunk: Buffer) => {
        length += chunk.length;
        if (length > RESPONSE_LIMIT) { try { request.abort(); } catch { /* already closed */ } finish(new Error(`${label}接口响应超过安全上限`)); return; }
        chunks.push(Buffer.from(chunk));
      });
      response.on('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error(`${label}接口响应格式无效`);
          if (parsed.code !== 0 || !parsed.data) throw new Error(`${label}不可公开读取：${cleanTitle(parsed.message) || parsed.code || '未知原因'}`);
          finish(undefined, parsed.data as Record<string, any>);
        } catch (error) { finish(error instanceof Error ? error : new Error(`${label}接口响应格式无效`)); }
      });
      response.on('error', error => finish(error instanceof Error ? error : new Error(`${label}传输失败`)));
    });
    request.on('error', error => finish(error instanceof Error ? error : new Error(`${label}请求失败`)));
    request.end();
  });
}

function requestView(videoId: string): Promise<Record<string, any>> {
  const query = videoId.startsWith('BV') ? `bvid=${encodeURIComponent(videoId)}` : `aid=${encodeURIComponent(videoId.slice(2))}`;
  return requestJson(`https://api.bilibili.com/x/web-interface/view?${query}`, 'B 站视频信息');
}

function pushVideo(videos: Map<string, BilibiliPlaylistVideo>, videoId: string, page: number, title: string): void {
  const safePage = Math.max(1, Math.min(10000, Math.round(page) || 1));
  const key = `${videoId}:${safePage}`;
  if (videos.has(key) || videos.size >= BILIBILI_PLAYLIST_MAX_VIDEOS) return;
  const label = cleanTitle(title) || (safePage > 1 ? `P${safePage}` : '未命名视频');
  videos.set(key, { key, videoId, page: safePage, title: label, url: bilibiliVideoUrl(videoId, safePage) });
}

async function readCollection(mid: string, seasonId: string): Promise<BilibiliPlaylistResult> {
  const videos = new Map<string, BilibiliPlaylistVideo>();
  let title = '', total = 0, pageNum = 1;
  while (pageNum <= 10 && videos.size < BILIBILI_PLAYLIST_MAX_VIDEOS) {
    const query = new URLSearchParams({ mid, season_id: seasonId, sort_reverse: 'false', page_num: String(pageNum), page_size: '30' });
    const data = await requestJson(`https://api.bilibili.com/x/polymer/web-space/seasons_archives_list?${query}`, 'B 站合集');
    title = cleanTitle(data.meta?.title) || cleanTitle(data.meta?.name) || title;
    total = Math.max(total, Number(data.page?.total) || 0);
    for (const archive of Array.isArray(data.archives) ? data.archives : []) {
      const videoId = typeof archive?.bvid === 'string' && /^BV[a-zA-Z0-9]{10}$/u.test(archive.bvid)
        ? archive.bvid
        : Number.isSafeInteger(Number(archive?.aid)) && Number(archive.aid) > 0 ? `av${Number(archive.aid)}` : '';
      if (videoId) pushVideo(videos, videoId, 1, archive.title);
      if (videos.size >= BILIBILI_PLAYLIST_MAX_VIDEOS) break;
    }
    const pageSize = Math.max(1, Number(data.page?.page_size) || 30);
    if (!total || pageNum * pageSize >= total) break;
    pageNum += 1;
  }
  if (!videos.size) throw new Error('B 站合集为空或不可公开读取');
  const result = [...videos.values()];
  return { title: title || 'Bilibili 合集', videos: result, truncated: total > result.length || result.length >= BILIBILI_PLAYLIST_MAX_VIDEOS };
}

/** Expand a public Bilibili video into its multi-part pages or its UP owner's
 * collection (`ugc_season`), or read a public UP collection page. Favorites,
 * bangumi and channel upload lists require different APIs and are not silently
 * treated as a video collection. */
export async function readBilibiliPlaylist(rawUrl: string): Promise<BilibiliPlaylistResult> {
  const collection = bilibiliCollectionId(rawUrl);
  if (collection) return readCollection(collection.mid, collection.seasonId);
  const videoId = bilibiliVideoId(rawUrl);
  if (!videoId) throw new Error('只支持公开的 B 站视频、分P、合集视频或合集页面链接');
  const data = await requestView(videoId);
  const title = cleanTitle(data.title) || 'Bilibili 视频';
  const videos = new Map<string, BilibiliPlaylistVideo>();
  const season = data.ugc_season;
  if (season && Array.isArray(season.sections)) {
    for (const section of season.sections) {
      for (const episode of Array.isArray(section?.episodes) ? section.episodes : []) {
        const episodeId = typeof episode?.bvid === 'string' && /^BV[a-zA-Z0-9]{10}$/u.test(episode.bvid)
          ? episode.bvid
          : Number.isSafeInteger(Number(episode?.aid)) && Number(episode.aid) > 0 ? `av${Number(episode.aid)}` : '';
        if (!episodeId) continue;
        const pages = Array.isArray(episode.pages) && episode.pages.length ? episode.pages : [episode.page].filter(Boolean);
        const episodeTitle = cleanTitle(episode.title) || cleanTitle(episode.arc?.title) || '未命名视频';
        if (pages.length > 1) {
          for (const part of pages) {
            const page = Number(part?.page) || 1;
            pushVideo(videos, episodeId, page, `${episodeTitle} · P${page} ${cleanTitle(part?.part)}`.trim());
          }
        } else {
          pushVideo(videos, episodeId, Number(pages[0]?.page) || 1, episodeTitle);
        }
        if (videos.size >= BILIBILI_PLAYLIST_MAX_VIDEOS) break;
      }
      if (videos.size >= BILIBILI_PLAYLIST_MAX_VIDEOS) break;
    }
  }
  if (!videos.size && Array.isArray(data.pages) && data.pages.length > 1) {
    for (const part of data.pages) {
      const page = Number(part?.page) || 1;
      pushVideo(videos, videoId, page, `${title} · P${page} ${cleanTitle(part?.part)}`.trim());
      if (videos.size >= BILIBILI_PLAYLIST_MAX_VIDEOS) break;
    }
  }
  if (!videos.size) pushVideo(videos, videoId, 1, title);
  const result = [...videos.values()];
  return { title: cleanTitle(season?.title) || title, videos: result, truncated: result.length >= BILIBILI_PLAYLIST_MAX_VIDEOS };
}
