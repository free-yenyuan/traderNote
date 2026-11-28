/** Internal material-image pointers tell the model where a figure belongs.
 * They are not part of the book's prose, so reading surfaces must not show
 * their asset IDs or "not recognized" instructions as if the author wrote them. */
export function hasMaterialImageMarker(text: string): boolean {
  return /\[(?:本地图片素材|本段来源页原图) /u.test(text);
}
export function displaySourceExcerpt(text: string): string {
  const cleaned = text
    .replace(/\[本地图片素材 [^\]]*?；[^\]]*\]/gu, '')
    .replace(/\[本段来源页原图 [^\]]*?（PDF 第 \d+ 页）：[^\]]*\]/gu, '')
    .replace(/[ \t]+\n/gu, '\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim();
  return cleaned || '（这段来源只包含原资料图片，没有可读正文。）';
}
