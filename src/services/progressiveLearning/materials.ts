import type { NoteItem } from '../../types';
import { projectAncestors, projectDocumentBindings } from '../projectResourceScope';
import { readLocalMaterialCatalog, readLocalMaterialPage, searchLocalMaterial } from '../documentRagClient';
import type { MaterialSearch, MaterialSearchRequest, MaterialReadRequest, MaterialExcerpt, MaterialSection } from '../textbook/materialTypes';
import { PDF_PAGE_IMAGE_INDEX } from '../textbook/localImages';
import type { ProgressiveSourceAsset, ProgressiveSourcePacket } from './types';
import { isMaterialFrontMatter, progressiveMaterialTerms, tradingMaterialQuery, usableProgressiveSource } from './sourcePolicy';
import { isYoutubeVideoUrl, transcriptTimestamps } from './videoFrames';
import { isTradingProjectLike } from '../tradingDomain';
import type { ProgressiveExistingConcept } from './conceptPolicy';

interface Reader {
  search(request:MaterialSearchRequest):Promise<MaterialSearch>;
  page: typeof readLocalMaterialPage;
  catalog: typeof readLocalMaterialCatalog;
  web?(noteId:string):Promise<ProgressiveSourcePacket[]>;
}
const defaults:Reader={search:searchLocalMaterial,page:readLocalMaterialPage,catalog:readLocalMaterialCatalog,
  web:async id=>typeof window!=='undefined'&&window.electronAPI?.learningPreparation?.materials?window.electronAPI.learningPreparation.materials(id):[]};

/** Auto routing needs the upcoming mainline and the current gap, without one
 * consuming the other's context budget. IDs belong to this page only. */
export function mergeProgressiveMaterials(primary:ProgressiveSourcePacket[],secondary:ProgressiveSourcePacket[]):ProgressiveSourcePacket[]{
  if(!secondary.length)return primary;
  const result:ProgressiveSourcePacket[]=[],seen=new Set<string>();
  const groups=[primary,secondary].filter(g=>g.length);let remaining=24_000;
  for(const group of groups){let budget=Math.min(remaining,Math.floor(24_000/groups.length));
    for(const source of group){
      if(budget<128||result.length>=12)break;
      const key=source.kind+'\n'+source.locator+'\n'+source.text;if(seen.has(key))continue;seen.add(key);
      let end=Math.min(source.text.length,budget);if(/[\uD800-\uDBFF]/u.test(source.text[end-1]||''))end--;
      const id=`S${result.length+1}`;
      let text=source.text.slice(0,end);
      const assets=source.assets?.map((asset,index)=>{
        const suffix=asset.id.startsWith(`${source.id}-`)?asset.id.slice(source.id.length):`-asset-${index}`;
        const assetId=`${id}${suffix}`.slice(0,80);
        if(assetId!==asset.id)text=text.split(asset.id).join(assetId);
        return {...asset,id:assetId,sourceId:id};
      });
      result.push({...source,id,text,...(assets?.length?{assets}:{})});budget-=text.length;remaining-=text.length;
    }
  }
  return result;
}

/** Replace one excerpt's own markers. Image indices restart per source block,
 * so annotation must never run across a joined multi-block packet. */
function annotateExcerptImages(text:string,assets:ProgressiveSourceAsset[]):string{
  let result=text;
  for(const asset of assets){
    const marker=`[本地图片素材 imageIndex=${asset.imageIndex}；仅供显示，未做本地识别]`;
    result=result.split(marker).join(`[本地图片素材 ${asset.id}：${(asset.alt||'原图').slice(0,60)}；仅供显示，未做本地识别]`);
  }
  return result;
}

function excerptFigureCaption(excerpts:MaterialExcerpt[]):string|undefined{
  for(const excerpt of excerpts){
    const match=FIGURE_REF.exec(excerpt.text);if(!match)continue;
    return excerpt.text.slice(Math.max(0,match.index-40),match.index+220).replace(/\s+/gu,' ').trim().slice(0,240);
  }
  return undefined;
}
/** Only pointers for the exact read version. Inline images stay anchored to
 * their block; every PDF page in the read range becomes its own page pointer
 * with a local marker, so the model can place it next to the right paragraph. */
function projectProgressiveSource(id:string,excerpts:MaterialExcerpt[],docId:string,version:string,fallbackCaption?:string,sourceUrl?:string,preferredOffset?:number):{text:string;assets:ProgressiveSourceAsset[]}{
  const caption=excerptFigureCaption(excerpts)||fallbackCaption;
  const assets:ProgressiveSourceAsset[]=[],parts:string[]=[],pages=new Set<number>(),seenImages=new Set<string>();
  for(const excerpt of excerpts){
    const local:ProgressiveSourceAsset[]=[];
    for(const image of excerpt.imageReferences||[]){
      const key=`${excerpt.blockId}:${image.imageIndex}`;
      if(seenImages.has(key)||assets.length>=8)continue;
      seenImages.add(key);
      const asset={id:`${id}-image-${assets.length}`,sourceId:id,docId,version,blockId:excerpt.blockId,
        imageIndex:image.imageIndex,alt:(caption||image.alt).slice(0,300)};
      local.push(asset);assets.push(asset);
    }
    let text=annotateExcerptImages(excerpt.text,local);
    if(excerpt.locator.kind==='pdf'&&!pages.has(excerpt.locator.page)&&assets.length<8){
      const page=excerpt.locator.page;
      pages.add(page);
      const asset={id:`${id}-pdf-page-${page}`,sourceId:id,docId,version,blockId:excerpt.blockId,
        imageIndex:PDF_PAGE_IMAGE_INDEX,alt:`PDF 第 ${page} 页原图（仅供对照，未做本地识别）`};
      assets.push(asset);
      text+=`\n\n[本段来源页原图 ${asset.id}（PDF 第 ${page} 页）：讲解本页图表或走势时，请在这一段之后插入]`;
    }
    parts.push(text);
    if(assets.length>=8)break;
  }
  if (sourceUrl && isYoutubeVideoUrl(sourceUrl)) {
    let closest: { seconds: number; label: string; distance: number } | undefined;
    for (const excerpt of excerpts) {
      for (const marker of transcriptTimestamps(excerpt.text)) {
        const absolute = excerpt.textStart + marker.index;
        const distance = preferredOffset === undefined ? absolute : Math.abs(absolute - preferredOffset);
        if (!closest || distance < closest.distance) closest = { ...marker, distance };
      }
    }
    if (closest) assets.push({ id: `${id}-video-frame`, sourceId: id, docId, version,
      blockId: `${docId}:video-frame:${Math.floor(closest.seconds)}`, imageIndex: 0,
      alt: `视频画面 ${closest.label}（仅供对照，未做识图）`, kind: 'video_frame',
      sourceUrl, timeSeconds: closest.seconds, timeLabel: closest.label });
  }
  return {text:parts.join('\n\n'),assets};
}

/** One citation target must own its images: PDF pages by page, other formats by source block.
 * An image-only Word paragraph is grouped with its adjacent figure caption, never with
 * unrelated prose. Uncaptioned decorative photos are not teaching sources. */
const FIGURE_CAPTION=/^\s*(?:图|圖|figure|fig\.?|table|exhibit|chart|plate|scheme)\s*\d+(?:[-—.]\d+)?/iu;
const FIGURE_REF=/(?:图|圖|figure|fig\.?|table|exhibit|chart|plate|scheme)\s*\d+(?:[-—.]\d+)?/iu;
function progressiveExcerptGroups(excerpts:MaterialExcerpt[]):MaterialExcerpt[][]{
  const groups:MaterialExcerpt[][]=[],byKey=new Map<string,number>();
  const caption=FIGURE_CAPTION;
  let figureSection='';
  const visualOnly=(excerpt:MaterialExcerpt)=>{
    if(!excerpt.imageReferences?.length)return false;
    const text=excerpt.text.replace(/\[本地图片素材 imageIndex=\d+；[^\]]*\]/gu,'').replace(/!\[[^\]]*\]\((?:data:image\/[^)]+|loginote-image:\d+)\)/gu,'').trim();
    return text.length===0;
  };
  for(let i=0;i<excerpts.length;i++){
    const excerpt=excerpts[i];
    if(FIGURE_REF.test(excerpt.text))figureSection=excerpt.sectionPath;
    if(excerpt.locator.kind!=='pdf'&&visualOnly(excerpt)){
      const next=excerpts[i+1],previous=groups.at(-1);
      const captionText=next&&!visualOnly(next)&&caption.test(next.text)?next.text.trim():'';
      if(captionText){
        // The image + caption belongs to the preceding paragraph when that
        // paragraph actually cites the same figure number (e.g. 图4-10).
        if(previous&&previous.at(-1)?.text.includes(captionText.match(/^图\s*\d+(?:[-—.]\d+)?/u)?.[0]||'\u0000')){
          previous.push(excerpt,next);i++;continue;
        }
        groups.push([excerpt,next]);i++;continue;
      }
      if(previous&&(FIGURE_REF.test(previous.map(item=>item.text).join('\n'))||figureSection===excerpt.sectionPath)){previous.push(excerpt);continue;}
      // No adjacent caption and no figure reference: a decorative photo or logo.
      continue;
    }
    const key=excerpt.locator.kind==='pdf'?`pdf:${excerpt.locator.page}`:`block:${excerpt.blockId}`;
    let index=byKey.get(key);
    if(index===undefined){index=groups.length;groups.push([]);byKey.set(key,index);}
    groups[index].push(excerpt);
  }
  return groups;
}

/** Only bounded, versioned excerpts enter the renderer/model. Full-text search
 * reads parsed originals in the host, independently of chunk/embed readiness. */
export async function loadProgressiveMaterials(note:NoteItem,notes:NoteItem[],pageFocus?:string,signal?:AbortSignal,reader:Reader=defaults):Promise<ProgressiveSourcePacket[]>{
  const rawQuery=(pageFocus||note.title).slice(0,2000);
  const query=isTradingProjectLike(note,notes)?tradingMaterialQuery(rawQuery):rawQuery;
  const terms=progressiveMaterialTerms(query+' '+note.title),owners=new Map(notes.map(item=>[item.id,item]));
  const sourceUrls=new Map<string,string>();
  for(const owner of notes)for(const resource of owner.resources||[])if(resource.documentId&&resource.sourceUrl)sourceUrls.set(resource.documentId,resource.sourceUrl);
  const score=(text:string)=>terms.reduce((n,t)=>n+(text.toLowerCase().includes(t)?Math.min(4,t.length):0),0);
  const bindings=projectDocumentBindings(note,notes).map(binding=>({...binding,
    score:score(owners.get(binding.projectNoteId)?.resources?.find(r=>r.documentId===binding.documentId)?.title||'')}))
    .sort((a,b)=>b.score-a.score||Number(a.inherited)-Number(b.inherited));
  const allowedDocIds=bindings.map(b=>b.documentId);
  const hits:Array<{request:MaterialReadRequest;score:number;section:string;textStart:number;matchStart?:number}>=[];
  for(const binding of bindings){
    signal?.throwIfAborted();
    try{
      const result=await reader.search({allowedDocIds,docId:binding.documentId,query,subject:note.title.slice(0,600),topic:(pageFocus?.split('\n')[0]||note.title).slice(0,600),limit:12});
      signal?.throwIfAborted();
      if(result.document.docId!==binding.documentId||result.document.parseStatus!=='ready'||!result.document.version)continue;
      for(const hit of result.hits){
        if(isMaterialFrontMatter(hit.sectionPath)||!hit.blockId.startsWith(binding.documentId+':block:')||!Number.isFinite(hit.score)||hit.score<=0)continue;
        hits.push({request:{allowedDocIds,docId:binding.documentId,version:result.document.version,target:{kind:'block',blockId:hit.blockId,neighbors:10},
          ...(Number.isSafeInteger(hit.matchStart)?{cursor:Math.max(hit.textStart,hit.matchStart!-600)}:{}),omitImageData:true},score:hit.score,section:hit.sectionPath,textStart:hit.textStart,...(Number.isSafeInteger(hit.matchStart)?{matchStart:hit.matchStart}:{})});
      }
    }catch{
      signal?.throwIfAborted();
      // Older bridges can still paginate the complete catalog. Require a
      // positive topical match instead of blindly taking its first entry.
      try{
        let offset=0,version:string|undefined;
        for(let page=0;page<200;page++){
          signal?.throwIfAborted();
          const catalog=await reader.catalog({allowedDocIds,docId:binding.documentId,version,offset,limit:100});
          if(catalog.document.docId!==binding.documentId||catalog.document.parseStatus!=='ready'||!catalog.document.version||version&&version!==catalog.document.version)break;
          version=catalog.document.version;
          for(const section of catalog.sections){const weight=score(section.sectionPath||section.title);if(weight>0&&!isMaterialFrontMatter(section.sectionPath||section.title))hits.push({request:{allowedDocIds,docId:binding.documentId,version,target:{kind:'section',sectionId:section.id},omitImageData:true},score:weight,section:section.sectionPath||section.title,textStart:section.textStart});}
          if(catalog.nextOffset===undefined||catalog.nextOffset<=offset||!catalog.sections.length)break;offset=catalog.nextOffset;
        }
      }catch{signal?.throwIfAborted();}
    }
  }
  hits.sort((a,b)=>b.score-a.score);
  // A bilingual/broad query may still miss a short English title. Bound
  // materials must never become "unavailable" merely because keyword recall
  // returned zero; take one bounded opening section per document instead.
  if (!hits.length) {
    for (const binding of bindings.slice(0, 4)) {
      signal?.throwIfAborted();
      try {
        const catalog=await reader.catalog({allowedDocIds,docId:binding.documentId,offset:0,limit:100});
        if(catalog.document.docId!==binding.documentId||catalog.document.parseStatus!=='ready'||!catalog.document.version)continue;
        const section=catalog.sections.find(item=>!isMaterialFrontMatter(item.sectionPath||item.title));
        if(section)hits.push({request:{allowedDocIds,docId:binding.documentId,version:catalog.document.version,
          target:{kind:'section',sectionId:section.id},omitImageData:true},score:1,section:section.sectionPath||section.title,textStart:section.textStart});
      } catch { signal?.throwIfAborted(); }
    }
  }
  // One workbook can otherwise own every slot because its blocks mention the
  // broad term more often. Interleave per document so each bound source is
  // represented before a second section from the same document.
  const byDoc=new Map<string,typeof hits>();
  for(const hit of hits){const rows=byDoc.get(hit.request.docId)||[];rows.push(hit);byDoc.set(hit.request.docId,rows);}
  const orderedHits:typeof hits=[];
  for(let rank=0;orderedHits.length<hits.length;rank++){
    let added=false;
    for(const rows of byDoc.values())if(rank<rows.length){orderedHits.push(rows[rank]);added=true;}
    if(!added)break;
  }
  const packets:ProgressiveSourcePacket[]=[],seen=new Set<string>(),seenGroups=new Set<string>();let remaining=24_000;
  const usedImageBlocks=new Set<string>();
  const assetKey=(docId:string,blockId:string,imageIndex:number)=>`${docId}|${blockId}|${imageIndex}`;
  for(const hit of orderedHits){
    signal?.throwIfAborted();if(remaining<256||packets.length>=10)break;
    try{
      let cursor:number|undefined=hit.request.cursor;
      for(let page=0;page<3;page++){
        let result;
        try{
          result=await reader.page({...hit.request,cursor,maxChars:Math.min(6000,remaining)});
        }catch(error){
          signal?.throwIfAborted();
          // A lead-in cursor can fall before the page's six-block window. Retry
          // from the window start instead of dropping an otherwise valid hit.
          if(cursor===undefined)throw error;
          cursor=undefined;
          result=await reader.page({...hit.request,maxChars:Math.min(6000,remaining)});
        }
        signal?.throwIfAborted();
        if(result.docId!==hit.request.docId||result.version!==hit.request.version)break;
        const chosen=result.excerpts.filter(e=>!isMaterialFrontMatter(e.sectionPath)&&e.kind!=='heading'&&!seen.has(`${result.docId}@${result.version}:${e.blockId}:${e.textStart}:${e.textEnd}`));
        const groups=progressiveExcerptGroups(chosen);
        if(!groups.length)break;
        // One citation target per hit: the matched paragraph plus one nearby
        // image group. Keeping every paragraph as its own packet let text-only
        // fragments consume all slots before image-rich sections were reached.
        const targetId='blockId' in hit.request.target?hit.request.target.blockId:undefined;
        const anchor=targetId?groups.find(group=>group.some(e=>e.blockId===targetId)):undefined;
        const imageGroup=groups.find(group=>{
          const images=group.flatMap(e=>(e.imageReferences||[]).map(image=>({e,image})));
          return images.length>0&&images.every(({e,image})=>!usedImageBlocks.has(assetKey(result.docId,e.blockId,image.imageIndex)));
        });
        const base=anchor||imageGroup||groups[0];
        const combined=anchor&&imageGroup&&anchor!==imageGroup
          ? [...base,...imageGroup].sort((a,b)=>a.textStart-b.textStart) : base;
        const selected=combined.filter((e,index)=>combined.findIndex(other=>other.blockId===e.blockId&&other.textStart===e.textStart)===index);
        const groupKey=`${result.docId}@${result.version}:${targetId||selected[0].blockId}`;
        if(!seenGroups.has(groupKey)){
          const id=`S${packets.length+1}`,projection=projectProgressiveSource(id,selected,result.docId,result.version,excerptFigureCaption(chosen),sourceUrls.get(result.docId),hit.matchStart??hit.textStart);
          const assets=projection.assets,text=projection.text.slice(0,Math.min(6000,remaining));
          const packet:ProgressiveSourcePacket={id,title:result.fileName,kind:'document',text,
            locator:`${result.docId}@${result.version} / ${selected.find(e=>e.sectionPath)?.sectionPath||hit.section}`.slice(0,1000),
            ...(assets.length?{assets}:{})};
          if(text.trim()&&(score(text)>0||assets.length>0)&&usableProgressiveSource(packet)){
            packets.push(packet);remaining-=text.length;seenGroups.add(groupKey);
            assets.forEach(asset=>usedImageBlocks.add(assetKey(asset.docId,asset.blockId,asset.imageIndex)));
            selected.forEach(e=>seen.add(`${result.docId}@${result.version}:${e.blockId}:${e.textStart}:${e.textEnd}`));
            break;
          }
        }
        if(result.nextCursor===undefined||result.nextCursor===(cursor??result.targetStart))break;
        cursor=result.nextCursor;
      }
    }catch{signal?.throwIfAborted();}
  }
  // Bound English books often place the figure several blocks after the text
  // that cites it, outside a hit's local window. If the page still has fewer
  // than two images, read the matched sections themselves and attach one
  // image-bearing excerpt per section. No arbitrary decorative image is added.
  let addedSectionImages=0;
  if(packets.length<12&&remaining>512){
    const catalogCache=new Map<string,MaterialSection[]>(),scanned=new Set<string>();
    for(const hit of orderedHits){
      if(addedSectionImages>=2||packets.length>=12||remaining<256)break;
      const sectionTitle=hit.section.split(' > ').pop()?.trim();
      const sectionKey=`${hit.request.docId}\n${sectionTitle||''}`;
      if(!sectionTitle||scanned.has(sectionKey))continue;
      scanned.add(sectionKey);
      try{
        let sections=catalogCache.get(hit.request.docId);
        if(!sections){
          sections=[];let offset=0,version:string|undefined=hit.request.version;
          for(let page=0;page<50;page++){
            signal?.throwIfAborted();
            const catalog=await reader.catalog({allowedDocIds,docId:hit.request.docId,version,offset,limit:100});
            if(catalog.document.docId!==hit.request.docId||catalog.document.parseStatus!=='ready'||!catalog.document.version||version&&version!==catalog.document.version)break;
            version=catalog.document.version;sections.push(...catalog.sections);
            if(catalog.nextOffset===undefined||catalog.nextOffset<=offset||!catalog.sections.length)break;offset=catalog.nextOffset;
          }
          catalogCache.set(hit.request.docId,sections);
        }
        const candidates=sections.filter(section=>section.title.trim()===sectionTitle);
        const section=candidates.find(item=>item.textStart<=hit.textStart&&item.textEnd>=hit.textStart)||candidates[0];
        if(!section)continue;
        let cursor:number|undefined;
        for(let page=0;page<3;page++){
          signal?.throwIfAborted();
          const result=await reader.page({...hit.request,target:{kind:'section',sectionId:section.id},
            ...(cursor===undefined?{}:{cursor}),omitImageData:true,maxChars:Math.min(6000,remaining)});
          signal?.throwIfAborted();
          if(result.docId!==hit.request.docId||result.version!==hit.request.version)break;
          const chosen=result.excerpts.filter(e=>!isMaterialFrontMatter(e.sectionPath)&&e.kind!=='heading');
          const imageGroup=progressiveExcerptGroups(chosen).find(group=>{
            const images=group.flatMap(e=>(e.imageReferences||[]).map(image=>({e,image})));
            return images.length>0&&images.every(({e,image})=>!usedImageBlocks.has(assetKey(result.docId,e.blockId,image.imageIndex)));
          });
          if(imageGroup){
            const groupKey=`${result.docId}@${result.version}:${imageGroup[0].blockId}`;
            if(!seenGroups.has(groupKey)){
              const id=`S${packets.length+1}`,projection=projectProgressiveSource(id,imageGroup,result.docId,result.version,excerptFigureCaption(chosen),sourceUrls.get(result.docId),hit.matchStart??hit.textStart);
              const assets=projection.assets,text=projection.text.slice(0,Math.min(6000,remaining));
              const packet:ProgressiveSourcePacket={id,title:result.fileName,kind:'document',text,
                locator:`${result.docId}@${result.version} / ${sectionTitle}`.slice(0,1000),...(assets.length?{assets}:{})};
              if(text.trim()&&assets.length&&usableProgressiveSource(packet)){
                packets.push(packet);remaining-=text.length;seenGroups.add(groupKey);addedSectionImages++;
                assets.forEach(asset=>usedImageBlocks.add(assetKey(asset.docId,asset.blockId,asset.imageIndex)));
              }
            }
            break;
          }
          if(result.nextCursor===undefined||result.nextCursor===(cursor??result.targetStart))break;
          cursor=result.nextCursor;
        }
      }catch{signal?.throwIfAborted();}
    }
  }
  if(remaining>256&&packets.length<10&&reader.web){
    try{
      for(const source of (await reader.web(note.id)).slice(0,2)){
        signal?.throwIfAborted();if(remaining<256||packets.length>=12)break;
        const text=source.text.slice(0,Math.min(2000,remaining));
        const packet={...source,id:`S${packets.length+1}`,text};
        if(source.kind==='web'&&score(text)>0&&usableProgressiveSource(packet)){packets.push(packet);remaining-=text.length;}
      }
    }catch{signal?.throwIfAborted();}
  }
  signal?.throwIfAborted();return packets;
}

/** Only public goals enter retrieval; no restatement, answers, profile or note bodies. */
export function progressiveGoalContext(note:NoteItem,notes:NoteItem[]):{title:string;rootTitle:string;existingConcepts:ProgressiveExistingConcept[]}{
  const ancestors=projectAncestors(note,notes);
  const normalized=(text:string)=>text.normalize('NFKC').trim().toLocaleLowerCase();
  const links=new Set((note.links||[]).map(normalized));
  const existingConcepts=notes.filter(candidate=>candidate.noteType==='knowledge'&&(candidate.parentId===note.id
    ||[candidate.title,...(candidate.aliases||[])].some(name=>links.has(normalized(name))))).slice(0,24)
    .map(candidate=>({title:candidate.title.slice(0,80),...(candidate.aliases?.length?{aliases:candidate.aliases.slice(0,5).map(alias=>alias.slice(0,80))}:{})}));
  return{title:note.title.slice(0,300),rootTitle:ancestors.at(-1)!.title.slice(0,300),existingConcepts};
}
