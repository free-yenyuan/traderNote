import assert from 'node:assert/strict';
import { bindYoutubePlaylistVideos } from '../src/services/youtubePlaylistBinding';
import { isYoutubePlaylistUrl, youtubePlaylistId, youtubeVideoId } from '../src/services/youtubeUrls';

const listId = 'PL1234567890abcdef';
assert.equal(youtubePlaylistId(`https://www.youtube.com/playlist?list=${listId}`), listId);
assert.equal(youtubePlaylistId(`https://music.youtube.com/playlist?list=${listId}&si=x`), listId);
assert.equal(youtubePlaylistId(`https://www.youtube.com/watch?v=aaaaaaaaaaa&list=${listId}`), undefined);
assert.equal(isYoutubePlaylistUrl(`https://www.youtube.com/playlist?list=${listId}`), true);
assert.equal(isYoutubePlaylistUrl(`https://example.com/playlist?list=${listId}`), false);
assert.equal(youtubeVideoId('https://www.youtube.com/watch?v=bbbbbbbbbbb&t=10'), 'bbbbbbbbbbb');
assert.equal(youtubeVideoId('https://youtu.be/ccccccccccc'), 'ccccccccccc');

let reads = 0;
const progress: number[] = [];
(globalThis as any).window = { electronAPI: {
  textbook: {
    readYoutubePlaylist: async () => ({ title: '测试播放列表', truncated: false, videos: [
      { videoId: 'aaaaaaaaaaa', title: '已绑定视频', url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' },
      { videoId: 'bbbbbbbbbbb', title: '有字幕视频', url: 'https://www.youtube.com/watch?v=bbbbbbbbbbb' },
      { videoId: 'ccccccccccc', title: '无字幕视频', url: 'https://www.youtube.com/watch?v=ccccccccccc' },
    ] }),
    readPublicUrl: async (input: { url: string; title?: string }) => {
      reads += 1;
      if (input.url.includes('ccccccccccc')) throw new Error('该视频没有公开字幕');
      return { text: '字幕正文', title: input.title || '视频', format: 'text', finalUrl: input.url };
    },
  },
  ragDocs: { uploadText: async (input: { title: string; text: string; sourceUrl?: string }) => ({ ok: true, documents: [{
    id: `doc-${input.sourceUrl?.slice(-11)}`, fileName: input.title, indexable: true,
  }] }) },
} };
const result = await bindYoutubePlaylistVideos({
  url: `https://www.youtube.com/playlist?list=${listId}`,
  existingSourceUrls: ['https://www.youtube.com/watch?v=aaaaaaaaaaa&t=30'],
  concurrency: 2,
  onProgress: value => progress.push(value.completed),
});
assert.equal(result.videos, 3);
assert.equal(result.skipped, 1);
assert.equal(result.items.length, 1, 'one available caption is imported');
assert.equal(result.failures.length, 1, 'one unavailable caption is reported but does not block the playlist');
assert.equal(reads, 2, 'already-bound videos are not fetched again');
assert.equal(progress.at(-1), 2);
assert.ok(result.items[0].sourceUrl?.includes('bbbbbbbbbbb'));
assert.ok(result.items[0].url.startsWith('loginote-document://doc-'));

console.log('youtube playlist checks passed: URL detection, all-video binding, dedupe and partial failures');
