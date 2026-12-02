import assert from 'node:assert/strict';
import { bindBilibiliPlaylistVideos } from '../src/services/bilibiliPlaylistBinding';
import { bilibiliCollectionId, bilibiliVideoId, bilibiliVideoKey, bilibiliVideoPage, bilibiliVideoUrl, isBilibiliPlaylistUrl, isBilibiliVideoUrl } from '../src/services/bilibiliUrls';

assert.equal(bilibiliVideoId('https://www.bilibili.com/video/BV1Qx1rzvEK8/?p=2'), 'BV1Qx1rzvEK8');
assert.equal(bilibiliVideoPage('https://www.bilibili.com/video/BV1Qx1rzvEK8/?p=2'), 2);
assert.equal(bilibiliVideoKey('https://www.bilibili.com/video/BV1Qx1rzvEK8/?p=2&spm=x'), 'BV1Qx1rzvEK8:2');
assert.equal(isBilibiliVideoUrl('https://www.bilibili.com/video/av170001'), true);
assert.equal(isBilibiliVideoUrl('https://www.bilibili.com/medialist/play/123'), false);
assert.deepEqual(bilibiliCollectionId('https://space.bilibili.com/435144321/channel/collectiondetail?sid=8737442'), { mid: '435144321', seasonId: '8737442' });
assert.equal(isBilibiliPlaylistUrl('https://space.bilibili.com/435144321/channel/collectiondetail?sid=8737442'), true);
assert.equal(bilibiliVideoUrl('BV1Qx1rzvEK8', 3), 'https://www.bilibili.com/video/BV1Qx1rzvEK8/?p=3');

let reads = 0;
const progress: number[] = [];
(globalThis as any).window = { electronAPI: {
  textbook: {
    readBilibiliPlaylist: async () => ({ title: '测试合集', truncated: false, videos: [
      { key: 'BV1Qx1rzvEK8:1', videoId: 'BV1Qx1rzvEK8', page: 1, title: 'P1 已绑定', url: 'https://www.bilibili.com/video/BV1Qx1rzvEK8/' },
      { key: 'BV1Qx1rzvEK8:2', videoId: 'BV1Qx1rzvEK8', page: 2, title: 'P2 有字幕', url: 'https://www.bilibili.com/video/BV1Qx1rzvEK8/?p=2' },
      { key: 'BV1Qx1rzvEK8:3', videoId: 'BV1Qx1rzvEK8', page: 3, title: 'P3 无字幕', url: 'https://www.bilibili.com/video/BV1Qx1rzvEK8/?p=3' },
    ] }),
    readPublicUrl: async (input: { url: string; title?: string }) => {
      reads += 1;
      if (input.url.includes('p=3')) throw new Error('该视频没有可匿名读取的公开字幕');
      return { text: '字幕正文', title: input.title || '视频', format: 'text', finalUrl: input.url };
    },
  },
  ragDocs: { uploadText: async (input: { title: string; text: string; sourceUrl?: string }) => ({ ok: true, documents: [{
    id: `doc-${input.sourceUrl?.slice(-8)}`, fileName: input.title, indexable: true,
  }] }) },
} };
const result = await bindBilibiliPlaylistVideos({
  url: 'https://www.bilibili.com/video/BV1Qx1rzvEK8/',
  existingSourceUrls: ['https://www.bilibili.com/video/BV1Qx1rzvEK8/?p=1'],
  concurrency: 2,
  onProgress: value => progress.push(value.completed),
});
assert.equal(result.videos, 3);
assert.equal(result.skipped, 1, 'existing part is skipped by bvid+page');
assert.equal(result.items.length, 1, 'one available caption is imported');
assert.equal(result.failures.length, 1, 'one unavailable caption is reported without blocking the rest');
assert.equal(reads, 2, 'already-bound parts are not fetched again');
assert.equal(progress.at(-1), 2);
assert.ok(result.items[0].sourceUrl?.includes('p=2'));
assert.ok(result.items[0].url.startsWith('loginote-document://doc-'));

console.log('bilibili playlist checks passed: URL parsing, multi-part expansion, dedupe and partial failures');
