import type { ResourceItem } from '../types';
import { uploadTranscriptDocument } from './documentRagClient';
import { readPublicTextbookUrl, readYoutubePlaylist } from './textbook/jobClient';
import { youtubeVideoId, youtubeVideoUrl } from './youtubeUrls';

export interface PlaylistBindingProgress {
  completed: number;
  total: number;
  title: string;
}

export interface PlaylistBindingFailure {
  title: string;
  url: string;
  error: string;
}

export interface PlaylistBindingResult {
  playlistTitle: string;
  videos: number;
  items: ResourceItem[];
  skipped: number;
  failures: PlaylistBindingFailure[];
  truncated: boolean;
}

/** Import every public caption track in a playlist as a normal local material
 * document. Existing videos are skipped by canonical video id; one failed
 * video does not discard the other imports. */
export async function bindYoutubePlaylistVideos(input: {
  url: string;
  existingSourceUrls?: Iterable<string>;
  concurrency?: number;
  onProgress?: (progress: PlaylistBindingProgress) => void;
}): Promise<PlaylistBindingResult> {
  const playlist = await readYoutubePlaylist({ url: input.url });
  const existingIds = new Set<string>();
  for (const source of input.existingSourceUrls || []) {
    const videoId = youtubeVideoId(source);
    if (videoId) existingIds.add(videoId);
  }
  const videos = playlist.videos.filter(video => !existingIds.has(video.videoId));
  const skipped = playlist.videos.length - videos.length;
  const entries: Array<{ index: number; item: ResourceItem }> = [];
  const failures: PlaylistBindingFailure[] = [];
  let cursor = 0, completed = 0;
  const worker = async () => {
    while (true) {
      const index = cursor++;
      const video = videos[index];
      if (!video) return;
      const url = youtubeVideoUrl(video.videoId);
      const label = video.title || `视频 ${index + 1}`;
      try {
        const transcript = await readPublicTextbookUrl({ url, title: label, resourceType: 'video' });
        const document = await uploadTranscriptDocument({ title: transcript.title || label, text: transcript.text, sourceUrl: url });
        entries.push({ index, item: {
          title: transcript.title || label || document.fileName,
          url: `loginote-document://${document.id}`,
          platform: '视频字幕',
          kind: 'local',
          documentId: document.id,
          sourceUrl: url,
          fileType: 'text',
          resourceType: 'video',
          collectionOrigin: 'user',
        } });
      } catch (error) {
        failures.push({ title: label, url, error: error instanceof Error ? error.message : '字幕下载失败' });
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
