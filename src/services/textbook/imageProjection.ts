import { isLocalRasterDataUrl } from './localImages.ts';

interface MaterialImageSpan { alt: string; index: number; start: number; end: number }

/** Markdown image spans from parsed documents. Word stores a lightweight
 * `loginote-image:<ordinal>` pointer; other formats keep data URLs. */
function materialImages(block: string, allowImages: boolean): MaterialImageSpan[] {
  if (!allowImages) return [];
  const images: MaterialImageSpan[] = [];
  let fence = '', index = 0, offset = 0;
  for (const line of block.split(/(?<=\n)/u)) {
    const delimiter = /^\s*(`{3,}|~{3,})(.*)$/u.exec(line.trimEnd());
    if (!fence && delimiter) fence = delimiter[1];
    else if (fence && delimiter && delimiter[1][0] === fence[0] && delimiter[1].length >= fence.length && !delimiter[2].trim()) fence = '';
    else if (!fence) {
      for (const match of line.matchAll(/!\[([^\]\n]*)\]\((data:image\/[^)\s]+|loginote-image:(\d+))\)/gu)) {
        const matchIndex = index++;
        const pointer = match[3] === undefined ? undefined : Number(match[3]);
        if (pointer === undefined && !isLocalRasterDataUrl(match[2])) continue;
        images.push({ alt: match[1].slice(0, 300), index: pointer ?? matchIndex,
          start: offset + match.index!, end: offset + match.index! + match[0].length });
      }
    }
    offset += line.length;
  }
  return images;
}

/** Text pagination keeps original UTF-16 positions, but transports image pointers
 * instead of base64. Atomic image spans are never split across textual pages. */
export function projectMaterialImageText(block: string, start: number, maxChars: number, allowImages = true) {
  const images = materialImages(block, allowImages);
  const references: Array<{ imageIndex: number; alt: string }> = [];
  let text = '', cursor = start, omitted = false;
  const appendText = (end: number) => {
    let stop = Math.min(end, cursor + maxChars - text.length);
    if (stop < end && /[\uD800-\uDBFF]/u.test(block[stop - 1] || '')) stop--;
    text += block.slice(cursor, stop); cursor = stop;
  };
  for (const image of images) {
    if (image.end <= cursor) continue;
    appendText(Math.max(cursor, image.start));
    if (cursor < image.start || text.length >= maxChars) break;
    // Legacy cursors inside a base64 span restart its atomic pointer, not its bytes.
    const marker = `[本地图片素材 imageIndex=${image.index}；仅供显示，未做本地识别]`;
    if (text.length + marker.length > maxChars) break;
    text += marker; cursor = image.end; omitted = true;
    references.push({ imageIndex: image.index, alt: image.alt });
  }
  if (cursor < block.length && text.length < maxChars && !images.some(image => image.end > cursor)) appendText(block.length);
  return { text, rawEnd: cursor, imageDataOmitted: omitted, imageReferences: references };
}
