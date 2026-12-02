import type { ResourceItem } from '../types';
import { uploadTranscriptDocument } from './documentRagClient';
import { readPublicTextbookUrl } from './textbook/jobClient';
import { readBilibiliPlaylist } from './textbook/jobClient';
import { bilibiliVideoKey } from './bilibiliUrls';

export interface BilibiliBindingProgress {
  completed: number;
  total: number;
  title: string;
}

export interface BilibiliBindingFailure {
  title: string;
  url: string;
  error: string;
}

export interface BilibiliBindingResult {
  playlistTitle: string;
  videos: number;
  items: ResourceItem[];
  skipped: number;
  failures: BilibiliBindingFailure[];
  truncated: boolean;
}

/** Import every public caption track in a Bilibili multi-part video or UP
 * collection. Existing parts are skipped by canonical bvid+page key; one
 * failed caption does not discard the other imports. */
export async function bindBilibiliPlaylistVideos(input: {
  url: string;
  existingSourceUrls?: Iterable<string>;
  concurrency?: number;
  onProgress?: (progress: BilibiliBindingProgress) => void;
}): Promise<BilibiliBindingResult> {
  const playlist = await readBilibiliPlaylist({ url: input.url });
  const existingKeys = new Set<string>();
  for (const source of input.existingSourceUrls || []) {
    const key = bilibiliVideoKey(source);
    if (key) existingKeys.add(key);
  }
  const videos = playlist.videos.filter(video => !existingKeys.has(video.key));
  const skipped = playlist.videos.length - videos.length;
  const entries: Array<{ index: number; item: ResourceItem }> = [];
  const failures: BilibiliBindingFailure[] = [];
  let cursor = 0, completed = 0;
  const worker = async () => {
    while (true) {
      const index = cursor++;
      const video = videos[index];
      if (!video) return;
      const label = video.title || `视频 ${index + 1}`;
      try {
        const transcript = await readPublicTextbookUrl({ url: video.url, title: label, resourceType: 'video' });
        const document = await uploadTranscriptDocument({ title: transcript.title || label, text: transcript.text, sourceUrl: video.url });
        entries.push({ index, item: {
          title: transcript.title || label || document.fileName,
          url: `loginote-document://${document.id}`,
          platform: '视频字幕',
          kind: 'local',
          documentId: document.id,
          sourceUrl: video.url,
          fileType: 'text',
          resourceType: 'video',
          collectionOrigin: 'user',
        } });
      } catch (error) {
        failures.push({ title: label, url: video.url, error: error instanceof Error ? error.message : '字幕下载失败' });
      } finally {
        completed += 1;
        input.onProgress?.({ completed, total: videos.length, title: label });
      }
    }
  };
  const workers = Math.max(1, Math.min(input.concurrency || 3, videos.length || 1));
  await Promise.all(Array.from({ length: workers }, () => worker()));
  entries.sort((left, right) => left.index - right.index);
  return {
    playlistTitle: playlist.title,
    videos: playlist.videos.length,
    items: entries.map(entry => entry.item),
    skipped,
    failures,
    truncated: playlist.truncated,
  };
}
