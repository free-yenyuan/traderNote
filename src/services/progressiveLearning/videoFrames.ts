import type { ProgressiveSourceAsset, ProgressiveSourcePacket } from './types';
import { progressiveMaterialTerms } from './sourcePolicy';
import { sourceImageBlocks } from './sourceImages';

export const VIDEO_FRAME_FENCE = /(^|\n)(`{3,}|~{3,})textbook-image\s*\r?\n([\s\S]*?)\r?\n\2(?=\s*(?:\n|$))/gu;

export function formatVideoTime(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(total / 3600), minutes = Math.floor((total % 3600) / 60), rest = total % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export function transcriptTimestamps(text: string): Array<{ seconds: number; label: string; index: number }> {
  const result: Array<{ seconds: number; label: string; index: number }> = [];
  for (const match of text.matchAll(/\[(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\]/gu)) {
    const seconds = (match[1] ? Number(match[1]) * 3600 : 0) + Number(match[2]) * 60 + Number(match[3]);
    if (Number.isFinite(seconds)) result.push({ seconds, label: formatVideoTime(seconds), index: match.index || 0 });
  }
  return result;
}

/** Timestamps are stored as `[HH:MM:SS]` in the transcript text. `[MM:SS]`
 * is accepted too so older YouTube fallback documents can still be mapped. */
export function firstTranscriptTimestamp(text: string): { seconds: number; label: string } | undefined {
  const first = transcriptTimestamps(text)[0];
  return first ? { seconds: first.seconds, label: first.label } : undefined;
}

export function isYoutubeVideoUrl(raw: string): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase();
    return /(?:^|\.)youtube\.com$/u.test(host) || /(?:^|\.)youtu\.be$/u.test(host);
  } catch { return false; }
}

type FrameAsset = ProgressiveSourceAsset & { kind: 'video_frame'; sourceUrl: string; timeSeconds: number };

function frameCaption(asset: FrameAsset, seconds = asset.timeSeconds, label = asset.timeLabel): string {
  return `视频画面 ${label || formatVideoTime(seconds)}（仅供对照，未做识图）`;
}

/** Pick the timestamped transcript segment that best matches the paragraph the
 * screenshot is being attached to. This avoids pinning the first frame of a
 * long video when the cited paragraph occurs much later. */
function segmentForBlock(packetText: string, blockText: string): { seconds: number; label: string } | undefined {
  const markers = transcriptTimestamps(packetText);
  if (!markers.length) return undefined;
  const blockTerms = new Set(progressiveMaterialTerms(blockText));
  let best: { seconds: number; label: string; score: number } | undefined;
  for (const [index, marker] of markers.entries()) {
    const text = packetText.slice(marker.index, markers[index + 1]?.index ?? packetText.length);
    let score = 0;
    for (const term of progressiveMaterialTerms(text)) if (blockTerms.has(term)) score += Math.min(4, term.length);
    if (!best || score > best.score) best = { seconds: marker.seconds, label: marker.label, score };
  }
  return best && best.score >= 6 ? { seconds: best.seconds, label: best.label } : undefined;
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

/** Assets already placed anywhere in the rendered page. The reader renders
 * stable Markdown blocks one by one, so it must share this set across blocks;
 * otherwise the same still can be inserted after every matching block. */
export function videoFrameAssetIds(body: string): Set<string> {
  return existingFrameIds(body);
}

/** Deterministically attach one screenshot after the paragraph that cites its
 * source. This runs after source-image placement so video stills never compete
 * with, or suppress, the original material figures. */
export function withVideoFrames(body: string, packets: ProgressiveSourcePacket[], placedFrameIds?: Set<string>): string {
  if (body.length > 49_000) return body;
  const frames: FrameAsset[] = packets.flatMap(packet => (packet.assets || []).flatMap(asset => {
    if (asset.kind !== 'video_frame' || !asset.id || !Number.isFinite(asset.timeSeconds)) return [];
    return [{ ...asset, sourceId: packet.id, kind: 'video_frame' as const, sourceUrl: String(asset.sourceUrl || ''), timeSeconds: Number(asset.timeSeconds) }];
  })).filter(frame => Boolean(frame.sourceUrl));
  if (!frames.length) return body;
  const existing = existingFrameIds(body);
  for (const id of placedFrameIds || []) existing.add(id);
  const blocks = sourceImageBlocks(body).filter(block => !/^\s*#{1,6}\s/u.test(block.text));
  if (!blocks.length) return body;
  const usedBlocks = new Set<number>();
  const insertions: Array<{ at: number; fence: string }> = [];
  const repairs: Array<{ start: number; end: number; value: string }> = [];
  // Repair stills produced before per-paragraph time selection: use the block
  // immediately before the existing fence to pick the matching timestamp.
  for (const match of body.matchAll(VIDEO_FRAME_FENCE)) {
    let value: Record<string, unknown>;
    try { value = JSON.parse(match[3]); } catch { continue; }
    if (typeof value?.assetId !== 'string') continue;
    const frame = frames.find(item => item.id === value.assetId);
    if (!frame) continue;
    const currentSeconds = Number(value.timeSeconds);
    if (Number.isFinite(currentSeconds) && currentSeconds > 0) continue;
    const fenceStart = match.index || 0;
    const preceding = blocks.filter(block => block.end <= fenceStart).sort((left, right) => right.end - left.end)[0];
    const packet = packets.find(item => item.id === frame.sourceId);
    const chosen = preceding && packet ? segmentForBlock(packet.text, preceding.text) : undefined;
    if (!chosen) continue;
    repairs.push({ start: fenceStart, end: fenceStart + match[0].length, value: '```textbook-image\n'
      + JSON.stringify({ ...value, assetId: frame.id, caption: frameCaption(frame, chosen.seconds, chosen.label),
        timeSeconds: chosen.seconds, timeLabel: chosen.label }) + '\n```' });
  }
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
    const frameTime = packet ? segmentForBlock(packet.text, blocks[bestIndex].text) : undefined;
    const seconds = frameTime?.seconds ?? frame.timeSeconds;
    const label = frameTime?.label ?? frame.timeLabel;
    insertions.push({ at: blocks[bestIndex].end, fence: '```textbook-image\n'
      + JSON.stringify({ assetId: frame.id, caption: frameCaption(frame, seconds, label), timeSeconds: seconds, timeLabel: label }) + '\n```' });
    placedFrameIds?.add(frame.id);
  }
  if (!insertions.length && !repairs.length) return body;
  const changes = [
    ...repairs.map(repair => ({ start: repair.start, end: repair.end, value: repair.value })),
    ...insertions.map(insertion => ({ start: insertion.at, end: insertion.at, value: `\n\n${insertion.fence}\n` })),
  ].sort((left, right) => right.start - left.start);
  let result = body;
  for (const change of changes) result = result.slice(0, change.start) + change.value + result.slice(change.end);
  return result;
}
