import type { LlmImageInput } from '../../types';
import type { ProgressiveSourceAsset, ProgressiveSourcePacket } from './types';
import { readLocalMaterialImage } from '../documentRagClient';
import { callLLM } from '../llmService';
import { llmStreamSupportsImages } from '../llmStreamService';
import { validateLlmImages } from '../llmImages';

const CACHE_KEY = 'loginote:progressive-image-descriptions:v1';
const MAX_BATCH = 6;
const MAX_CACHE = 500;

const storage = (() => {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
})();

function assetKey(asset: ProgressiveSourceAsset): string {
  return `${asset.docId}@${asset.version}:${asset.blockId}:${asset.imageIndex}`;
}

function readCache(): Record<string, string> {
  try {
    const value = JSON.parse(storage?.getItem(CACHE_KEY) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}

function writeCache(cache: Record<string, string>): void {
  try {
    const keys = Object.keys(cache);
    if (keys.length > MAX_CACHE) for (const key of keys.slice(0, keys.length - MAX_CACHE)) delete cache[key];
    storage?.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch { /* quota or privacy mode: descriptions still live in this course */ }
}

function contextFor(packet: ProgressiveSourcePacket, asset: ProgressiveSourceAsset): string {
  const index = packet.text.indexOf(asset.id);
  return (index >= 0 ? packet.text.slice(Math.max(0, index - 160), index + 240) : packet.text).slice(0, 500);
}

function parseDescriptions(content: string | undefined): Map<string, string> {
  const text = (content || '').trim().replace(/^```(?:json)?\s*/u, '').replace(/\s*```$/u, '');
  try {
    const parsed = JSON.parse(text);
    const list = Array.isArray(parsed?.descriptions) ? parsed.descriptions : [];
    return new Map(list
      .filter((item: unknown): item is { assetId: string; description: string } => {
        const value = item as { assetId?: unknown; description?: unknown };
        return typeof value?.assetId === 'string' && typeof value?.description === 'string';
      })
      .map((item: { assetId: string; description: string }) => [item.assetId, item.description.slice(0, 600)]));
  } catch { return new Map(); }
}

/** Plan-time one-shot pass: a vision model writes a short, source-grounded
 * description per image. Generation can then match text to images without
 * reading pixels again. Failure is non-blocking and cached per exact version. */
export async function describeProgressiveSourceImages(packets: ProgressiveSourcePacket[], signal?: AbortSignal): Promise<ProgressiveSourcePacket[]> {
  if (!llmStreamSupportsImages('scene-model-experiment', '')) return packets;
  const cache = readCache();
  const enriched = packets.map(packet => ({ ...packet,
    assets: packet.assets?.map(asset => ({ ...asset, ...(!asset.description && cache[assetKey(asset)] ? { description: cache[assetKey(asset)] } : {}) })) }));
  const missing = enriched.flatMap(packet => (packet.assets || []).filter(asset => asset.kind !== 'video_frame' && !asset.description).map(asset => ({ packet, asset })));
  if (!missing.length) return enriched;
  signal?.throwIfAborted();
  const batch = missing.slice(0, MAX_BATCH);
  const images: LlmImageInput[] = [];
  const attached: Array<{ packet: ProgressiveSourcePacket; asset: ProgressiveSourceAsset }> = [];
  for (const item of batch) {
    const { asset } = item;
    signal?.throwIfAborted();
    try {
      const image = await readLocalMaterialImage({ allowedDocIds: [asset.docId], docId: asset.docId,
        version: asset.version, blockId: asset.blockId, imageIndex: asset.imageIndex });
      const input = { assetId: asset.id, dataUrl: image.dataUrl };
      validateLlmImages([...images, input]);
      images.push(input); attached.push(item);
    } catch { /* one unavailable image must not block the others */ }
  }
  if (!images.length) return enriched;
  const userInput = JSON.stringify({ images: attached.map(({ packet, asset }) => ({
    assetId: asset.id, alt: asset.alt, source: packet.title, context: contextFor(packet, asset),
  })) });
  try {
    const response = await callLLM({
      providerId: '', model: '', workflow: 'scene-model-experiment', userInput,
      systemPromptOverride: '你是教材图片编目员。看图片并结合给定原文片段，为每张图写一句可用于配图匹配的描述：'
        + '图表类型、坐标轴/时间范围、图例、图中标题、阶段或关键标注、趋势/结构、它支持或反驳的论点；技术分析图注明K线/形态/指标/成交量/POC/支撑压力等可见要素。'
        + '必须写出图中可区分这张图与其他图的标题、阶段名称或标注；只写图片可见内容和原文能支持的关系；不确定就写“不确定”，不编造数值、不把示意当实测。'
        + '只输出 JSON：{"descriptions":[{"assetId":"...","description":"..."}]}，每个 assetId 一条，description 不超过120字。',
      maxTokensOverride: 1200, temperatureOverride: 0,
      thinkingMode: 'disabled', skipMemoryInjection: true, skipProfileInjection: true, images,
    }, { signal });
    signal?.throwIfAborted();
    const descriptions = parseDescriptions(response.content);
    for (const { asset } of attached) {
      const description = descriptions.get(asset.id);
      if (description) cache[assetKey(asset)] = description;
    }
    writeCache(cache);
  } catch (error) {
    signal?.throwIfAborted();
    console.warn('[progressive] 图片描述未生成:', error instanceof Error ? error.message : error);
  }
  return enriched.map(packet => ({ ...packet,
    assets: packet.assets?.map(asset => ({ ...asset,
      ...(!asset.description && cache[assetKey(asset)] ? { description: cache[assetKey(asset)] } : {}) })) }));
}
