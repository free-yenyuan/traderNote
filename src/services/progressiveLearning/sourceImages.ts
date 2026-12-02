import type { ProgressiveSourceAsset, ProgressiveSourcePacket } from './types';
import { progressiveMaterialTerms } from './sourcePolicy';

const IMAGE_FENCE = /(^|\n)(`{3,}|~{3,})textbook-image\s*\r?\n([\s\S]*?)\r?\n\2(?=\s*(?:\n|$))/gu;
const MAX_PAGE_IMAGES = 4;
const MIN_MATCH = 3;

interface MarkdownBlock { start: number; end: number; text: string }

/** Paragraph offsets outside fenced code; blank lines terminate a block. */
export function sourceImageBlocks(body: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let offset = 0;
  let start = -1;
  let fence = '';
  const lines = body.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    const delimiter = /^(`{3,}|~{3,})/u.exec(trimmed)?.[1];
    if (delimiter) {
      if (!fence) {
        if (start >= 0) { blocks.push({ start, end: offset, text: body.slice(start, offset) }); start = -1; }
        fence = delimiter[0];
      } else if (delimiter[0] === fence) {
        fence = '';
      }
      offset += line.length + 1;
      continue;
    }
    if (fence) { offset += line.length + 1; continue; }
    if (!trimmed) {
      if (start >= 0) { blocks.push({ start, end: offset, text: body.slice(start, offset) }); start = -1; }
    } else if (start < 0) {
      start = offset;
    }
    offset += line.length + 1;
  }
  if (start >= 0) blocks.push({ start, end: body.length, text: body.slice(start) });
  return blocks;
}

function imageFence(asset: ProgressiveSourceAsset, caption: string | undefined): string {
  const source = (asset.description || asset.alt).replace(/\s+/gu, ' ').trim();
  const text = caption?.trim() || `资料原图：${source.slice(0, 120)}（请对照原文核对）`;
  return '```textbook-image\n' + JSON.stringify({ assetId: asset.id, caption: text }) + '\n```';
}

/** A figure number in the source caption is a grounded anchor even when no
 * vision description is available. Generic Word alt text is not. */
const GROUNDED_CAPTION=/(?:图|圖|figure|fig\.?|table|exhibit|chart|plate|scheme)\s*\d+|PDF\s*第\s*\d+\s*页原图/iu;

/** Removing fences must not leave growing blank runs between retries. */
function collapseBlankLines(text: string): string {
  const output: string[] = [];
  let fence = '', blanks = 0;
  for (const line of text.split('\n')) {
    const delimiter = /^(`{3,}|~{3,})/u.exec(line.trim())?.[1];
    if (delimiter) {
      if (!fence) fence = delimiter[0];
      else if (delimiter[0] === fence) fence = '';
      output.push(line); blanks = 0; continue;
    }
    if (!fence && !line.trim()) {
      blanks += 1;
      if (blanks > 1) continue;
    } else {
      blanks = 0;
    }
    output.push(line);
  }
  return output.join('\n');
}

/** Remove every image fence, but keep the model's captions for authorized ids. */
function stripImageFences(body: string): { cleaned: string; captions: Map<string, string> } {
  const captions = new Map<string, string>();
  const cleaned = body.replace(IMAGE_FENCE, (match, prefix: string, _fence: string, json: string) => {
    try {
      const value = JSON.parse(json);
      if (typeof value?.assetId === 'string') captions.set(value.assetId, typeof value.caption === 'string' ? value.caption : '');
    } catch { /* discard malformed fences; the source assets remain authoritative */ }
    return prefix;
  });
  return { cleaned: collapseBlankLines(cleaned), captions };
}

/** Text around the authorized marker is the only context available without
 * claiming to understand the pixels. It is already private source text. */
function assetContext(asset: ProgressiveSourceAsset, packets: ProgressiveSourcePacket[]): string {
  const text = packets.find(packet => packet.id === asset.sourceId)?.text || '';
  const index = text.indexOf(asset.id);
  const context = index >= 0 ? text.slice(Math.max(0, index - 180), index + 220) : text.slice(0, 400);
  return asset.description ? `${asset.description}\n${context}` : context;
}

const CUE = /(?:案例|图中|如图|下图|上图|走势|形态|K线|支撑|压力|成交量|指标|趋势线|入场|出场|止损|突破)/u;

function matchScore(asset: ProgressiveSourceAsset, context: string, blockText: string): { score: number; descriptionOverlap: number } {
  const blockTerms = new Set(progressiveMaterialTerms(blockText));
  const descriptionTerms = progressiveMaterialTerms(asset.description || asset.alt || '');
  let descriptionOverlap = 0;
  for (const term of descriptionTerms) if (blockTerms.has(term)) descriptionOverlap += Math.min(4, term.length);
  const contextTerms = progressiveMaterialTerms(context);
  let overlap = 0;
  for (const term of contextTerms) if (blockTerms.has(term)) overlap += Math.min(4, term.length);
  // The description is the only trustworthy content signal when the model did
  // not place the image itself. Citation gets a block to the right section, but
  // it cannot override a description that does not match the paragraph.
  const citation = blockText.includes(`[${asset.sourceId}]`) ? 1 : 0;
  const cue = CUE.test(blockText) ? 1 : 0;
  return { score: descriptionOverlap * 8 + citation * 100 + cue * 40 + overlap, descriptionOverlap };
}

/** Reposition authorized images next to the paragraph whose terms match the
 * source block. The model may omit or misplace fences; captions are preserved
 * when it did use an authorized asset. Weak matches are skipped, not forced. */
export function withSourceImages(body: string, packets: ProgressiveSourcePacket[]): string {
  // Keep a margin below the stored 50k body cap for the injected fences.
  if (body.length > 49_000) return body;
  const seen = new Set<string>();
  const assets: ProgressiveSourceAsset[] = packets.flatMap(packet => (packet.assets || []).map(asset => ({ ...asset, sourceId: packet.id })))
    .filter(asset => asset.kind !== 'video_frame')
    .filter(asset => !seen.has(asset.id) && Boolean(seen.add(asset.id)));
  if (!assets.length) return body;
  const authorized = new Set(assets.map(asset => asset.id));
  const describedAssets = assets.filter(asset => Boolean(asset.description?.trim()) || GROUNDED_CAPTION.test(asset.alt || ''));
  if (!describedAssets.length) return body;
  // A vision-capable model already saw the pixels and placed its own images.
  // Do not move them; only fill pages where the model produced no image.
  let existingAuthorized = 0;
  for (const match of body.matchAll(IMAGE_FENCE)) {
    try {
      const value = JSON.parse(match[3]);
      if (typeof value?.assetId === 'string' && authorized.has(value.assetId)) existingAuthorized += 1;
    } catch { /* malformed fences are handled below */ }
  }
  if (existingAuthorized > 0) return body;
  const { cleaned, captions } = stripImageFences(body);
  const blocks = sourceImageBlocks(cleaned).filter(block => !/^\s*#{1,6}\s/u.test(block.text));
  if (!blocks.length) return body;
  const captionOrder = [...captions.keys()];
  const ordered = [...describedAssets].sort((left, right) => {
    const leftIndex = captionOrder.indexOf(left.id), rightIndex = captionOrder.indexOf(right.id);
    return (leftIndex < 0 ? 999 : leftIndex) - (rightIndex < 0 ? 999 : rightIndex);
  });
  const usedBlocks = new Set<number>();
  const insertions: Array<{ at: number; fence: string }> = [];
  for (const asset of ordered) {
    if (insertions.length >= MAX_PAGE_IMAGES) break;
    const context = assetContext(asset, packets);
    let bestIndex = -1, bestScore = 0;
    for (const [index, block] of blocks.entries()) {
      const match = matchScore(asset, context, block.text);
      if (match.descriptionOverlap < 3) continue;
      if (match.score > bestScore || (match.score === bestScore && match.score >= MIN_MATCH && !usedBlocks.has(index) && usedBlocks.has(bestIndex))) {
        bestIndex = index; bestScore = match.score;
      }
    }
    if (bestIndex < 0 || bestScore < MIN_MATCH) continue;
    usedBlocks.add(bestIndex);
    insertions.push({ at: blocks[bestIndex].end, fence: imageFence(asset, captions.get(asset.id)) });
  }
  if (!insertions.length) return body;
  const grouped = new Map<number, string[]>();
  for (const insertion of insertions) {
    const list = grouped.get(insertion.at) || [];
    list.push(insertion.fence);
    grouped.set(insertion.at, list);
  }
  let result = cleaned;
  for (const [at, fences] of [...grouped].sort((left, right) => right[0] - left[0])) {
    result = result.slice(0, at) + `\n\n${fences.join('\n\n')}\n` + result.slice(at);
  }
  return result;
}
