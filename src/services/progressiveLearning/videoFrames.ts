import type { ProgressiveSourceAsset, ProgressiveSourcePacket } from './types';
import { progressiveMaterialTerms } from './sourcePolicy';
import { sourceImageBlocks } from './sourceImages';

export const VIDEO_FRAME_FENCE = /(^|\n)(`{3,}|~{3,})textbook-image\s*\r?\n([\s\S]*?)\r?\n\2(?=\s*(?:\n|$))/gu;

export function formatVideoTime(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(total / 3600), minutes = Math.floor((total % 3600) / 60), rest = total % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

/** Timestamps are stored as `[HH:MM:SS]` in the transcript text. `[MM:SS]`
 * is accepted too so older YouTube fallback documents can still be mapped. */
export function firstTranscriptTimestamp(text: string): { seconds: number; label: string } | undefined {
  const match = /\[(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\]/u.exec(text);
  if (!match) return undefined;
  const seconds = (match[1] ? Number(match[1]) * 3600 : 0) + Number(match[2]) * 60 + Number(match[3]);
  return Number.isFinite(seconds) ? { seconds, label: formatVideoTime(seconds) } : undefined;
}

export function isYoutubeVideoUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return /(?:^|\.)youtube\.com$/u.test(host) || /(?:^|\.)youtu\.be$/u.test(host);
  } catch { return false; }
}

type FrameAsset = ProgressiveSourceAsset & { kind: 'video_frame'; sourceUrl: string; timeSeconds: number };

function frameCaption(asset: FrameAsset): string {
  return `视频画面 ${asset.timeLabel || formatVideoTime(asset.timeSeconds)}（仅供对照，未做识图）`;
}

function existingFrameIds(body: string): Set<string> {
  const ids = new Set<string>();
  for (const match of body.matchAll(VIDEO_FRAME_FENCE)) {
    try {
      const value = JSON.parse(match[3]);
      if (typeof value?.assetId === 'string') ids.add(value.assetId);
    } catch { /* malformed image fences are handled by the renderer */ }
  }
  return ids;
}

/** Deterministically attach one screenshot after the paragraph that cites its
 * source. This runs after source-image placement so video stills never compete
 * with, or suppress, the original material figures. */
export function withVideoFrames(body: string, packets: ProgressiveSourcePacket[]): string {
  if (body.length > 49_000) return body;
  const frames: FrameAsset[] = packets.flatMap(packet => (packet.assets || []).flatMap(asset => {
    if (asset.kind !== 'video_frame' || !asset.id || !Number.isFinite(asset.timeSeconds)) return [];
    return [{ ...asset, sourceId: packet.id, kind: 'video_frame' as const, sourceUrl: String(asset.sourceUrl || ''), timeSeconds: Number(asset.timeSeconds) }];
  })).filter(frame => Boolean(frame.sourceUrl));
  if (!frames.length) return body;
  const existing = existingFrameIds(body);
  const blocks = sourceImageBlocks(body).filter(block => !/^\s*#{1,6}\s/u.test(block.text));
  if (!blocks.length) return body;
  const usedBlocks = new Set<number>();
  const insertions: Array<{ at: number; fence: string }> = [];
  for (const frame of frames.slice(0, 2)) {
    if (existing.has(frame.id)) continue;
    const packet = packets.find(item => item.id === frame.sourceId);
    const citation = `[${frame.sourceId}]`;
    let bestIndex = -1, bestScore = 0;
    const terms = packet ? progressiveMaterialTerms(packet.text) : [];
    for (const [index, block] of blocks.entries()) {
      if (usedBlocks.has(index)) continue;
      const cited = block.text.includes(citation);
      let overlap = 0;
      for (const term of terms) if (term.length >= 2 && block.text.includes(term)) overlap += Math.min(4, term.length);
      const score = (cited ? 100 : 0) + overlap;
      if (score > bestScore) { bestIndex = index; bestScore = score; }
    }
    // A pure term overlap is not enough to place a screenshot; require either
    // the model's [Sx] citation or a reasonably strong textual match.
    if (bestIndex < 0 || (bestScore < 100 && bestScore < 8)) continue;
    usedBlocks.add(bestIndex);
    insertions.push({ at: blocks[bestIndex].end, fence: '```textbook-image\n'
      + JSON.stringify({ assetId: frame.id, caption: frameCaption(frame) }) + '\n```' });
  }
  if (!insertions.length) return body;
  let result = body;
  for (const insertion of insertions.sort((left, right) => right.at - left.at)) {
    result = result.slice(0, insertion.at) + `\n\n${insertion.fence}\n` + result.slice(insertion.at);
  }
  return result;
}
