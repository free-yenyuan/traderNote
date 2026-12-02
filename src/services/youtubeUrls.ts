/** Shared YouTube URL parsing for renderer and Electron main. No network or
 * credential handling lives here; callers decide whether a URL is acceptable. */

export interface YoutubePlaylistVideo {
  videoId: string;
  title: string;
  url: string;
}

export interface YoutubePlaylistResult {
  title: string;
  videos: YoutubePlaylistVideo[];
  /** The list exceeded the bounded import size and was cut at that bound. */
  truncated: boolean;
}

/** Matches the public import bound used by the playlist reader. */
export const YOUTUBE_PLAYLIST_MAX_VIDEOS = 200;

function youtubeHost(raw: string): URL | undefined {
  let url: URL;
  try { url = new URL(raw); } catch { return undefined; }
  const host = url.hostname.toLowerCase();
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'youtu.be'].includes(host)) return undefined;
  return url;
}

export function youtubeVideoId(raw: string): string | undefined {
  const url = youtubeHost(raw);
  if (!url) return undefined;
  const host = url.hostname.toLowerCase();
  const candidate = host === 'youtu.be' ? url.pathname.split('/').filter(Boolean)[0]
    : url.searchParams.get('v') || /^\/(?:shorts|embed|live)\/([A-Za-z0-9_-]{11})/u.exec(url.pathname)?.[1];
  return candidate && /^[A-Za-z0-9_-]{11}$/u.test(candidate) ? candidate : undefined;
}

/** Playlist links are explicit `/playlist?list=...` URLs. A watch URL that
 * merely carries a `list` context still means the single requested video. */
export function youtubePlaylistId(raw: string): string | undefined {
  const url = youtubeHost(raw);
  if (!url) return undefined;
  const host = url.hostname.toLowerCase();
  if (!['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(host)) return undefined;
  if (url.pathname.replace(/\/+$/u, '') !== '/playlist') return undefined;
  const list = url.searchParams.get('list') || '';
  return /^[A-Za-z0-9_-]{10,150}$/u.test(list) ? list : undefined;
}

export function isYoutubePlaylistUrl(raw: string): boolean {
  return Boolean(youtubePlaylistId(raw));
}

export function youtubeVideoUrl(videoId: string): string {
  if (!/^[A-Za-z0-9_-]{11}$/u.test(videoId)) throw new Error('YouTube 视频 ID 无效');
  return `https://www.youtube.com/watch?v=${videoId}`;
}
