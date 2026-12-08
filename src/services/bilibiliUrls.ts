/** Shared Bilibili URL parsing. Only explicit /video/BV… or /video/av… pages
 * are expanded; favorites, bangumi seasons and channel upload lists have
 * different public APIs and are intentionally not guessed here. */

export interface BilibiliPlaylistVideo {
  /** Canonical dedupe key: bvid (or aid) plus a multi-part page number. */
  key: string;
  videoId: string;
  page: number;
  title: string;
  url: string;
}

export interface BilibiliPlaylistResult {
  title: string;
  videos: BilibiliPlaylistVideo[];
  truncated: boolean;
}

export const BILIBILI_PLAYLIST_MAX_VIDEOS = 200;

function parse(raw: string): { url: URL; id: string; page: number } | undefined {
  let url: URL;
  try { url = new URL(raw); } catch { return undefined; }
  const host = url.hostname.toLowerCase();
  if (!['bilibili.com', 'www.bilibili.com', 'm.bilibili.com'].includes(host)) return undefined;
  const id = /^\/video\/(BV[a-zA-Z0-9]{10}|av\d{1,20})(?:\/|$)/u.exec(url.pathname)?.[1];
  if (!id) return undefined;
  const page = Math.max(1, Math.min(10000, Number(url.searchParams.get('p') || '1') || 1));
  return { url, id, page };
}

/** UP-owner collection page: space.bilibili.com/<mid>/channel/collectiondetail?sid=<season>. */
export function bilibiliCollectionId(raw: string): { mid: string; seasonId: string } | undefined {
  let url: URL;
  try { url = new URL(raw); } catch { return undefined; }
  if (!['space.bilibili.com', 'www.bilibili.com', 'm.bilibili.com'].includes(url.hostname.toLowerCase())) return undefined;
  const mid = /^\/(\d{1,20})\/channel\/collectiondetail\/?$/u.exec(url.pathname)?.[1];
  const seasonId = url.searchParams.get('sid') || '';
  if (!mid || !/^\d{1,20}$/u.test(seasonId)) return undefined;
  return { mid, seasonId };
}

export function isBilibiliPlaylistUrl(raw: string): boolean {
  return Boolean(bilibiliVideoId(raw) || bilibiliCollectionId(raw));
}

export function bilibiliVideoId(raw: string): string | undefined {
  return parse(raw)?.id;
}

export function bilibiliVideoPage(raw: string): number {
  return parse(raw)?.page || 1;
}

export function isBilibiliVideoUrl(raw: string): boolean {
  return Boolean(parse(raw));
}

export function bilibiliVideoKey(raw: string): string | undefined {
  const parsed = parse(raw);
  return parsed ? `${parsed.id}:${parsed.page}` : undefined;
}

export function bilibiliVideoUrl(videoId: string, page = 1): string {
  if (!/^(?:BV[a-zA-Z0-9]{10}|av\d{1,20})$/u.test(videoId)) throw new Error('Bilibili 视频 ID 无效');
  const safePage = Math.max(1, Math.min(10000, Math.round(page) || 1));
  return `https://www.bilibili.com/video/${videoId}/${safePage > 1 ? `?p=${safePage}` : ''}`;
}
