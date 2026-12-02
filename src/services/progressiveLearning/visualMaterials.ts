import type { LlmImageInput } from '../../types';
import type { ProgressiveCourse } from './types';
import { collectTextbookVisualInput } from '../textbook/visualMaterials';
import { readLocalMaterialImage } from '../documentRagClient';

/** Read a bounded set of authorized source images so the model can see the
 * actual figures before choosing one for a paragraph. No OCR or new stage. */
export async function collectProgressiveSourceImages(course: ProgressiveCourse, signal?: AbortSignal): Promise<LlmImageInput[]> {
  const seenAssets = new Set<string>();
  const sources = course.sourcePackets.flatMap(packet => (packet.assets || []).filter(asset => asset.kind !== 'video_frame').map(asset => ({
    id: asset.docId,
    sourceId: packet.id,
    kind: 'document' as const,
    title: packet.title,
    text: '',
    version: asset.version,
    blockId: asset.blockId,
    assets: [asset],
  }))).filter(source => {
    const assetId = source.assets[0]?.id;
    if (!assetId || seenAssets.has(assetId)) return false;
    seenAssets.add(assetId);
    return true;
  });
  if (!sources.length) return [];
  const allowedDocIds = [...new Set(sources.map(source => source.id))];
  try {
    const result = await collectTextbookVisualInput(sources, allowedDocIds, true, readLocalMaterialImage, signal);
    return result.images;
  } catch (error) {
    signal?.throwIfAborted();
    return [];
  }
}
