import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { strToU8, zipSync } from 'fflate';
import { setDataRoot, setModelsDir, writeManifest, readManifest } from '../src/electron/ragIndex';
import { prepareMaterial } from '../src/electron/materialStore';
import { getMaterialCatalog, readMaterialImage, readMaterialPage } from '../src/electron/materialReader';
import { searchMaterialText } from '../src/electron/materialSearch';
import { loadProgressiveMaterials, mergeProgressiveMaterials } from '../src/services/progressiveLearning/materials';
import { progressiveProvenance, isMaterialFrontMatter, tradingMaterialQuery } from '../src/services/progressiveLearning/sourcePolicy';
import { progressiveGenerationRequest } from '../src/services/progressiveLearning/generation';
import { validateProgressiveSources } from '../src/services/progressiveLearning/validation';
import { withSourceImages } from '../src/services/progressiveLearning/sourceImages';
import { stableMarkdownBlocks } from '../src/services/progressiveLearning/stream';
import { videoFrameAssetIds, withVideoFrames } from '../src/services/progressiveLearning/videoFrames';
import type { NoteItem, UploadedDocument } from '../src/types';
import type { ProgressiveCourse } from '../src/services/progressiveLearning/types';

globalThis.fetch=async()=>assert.fail('material retrieval is offline: no model or external search');
const root=await fs.mkdtemp(path.resolve('build/progressive-materials-'));
setDataRoot(root);setModelsDir(path.join(root,'no-models-installed'));
await fs.mkdir(path.join(root,'documents'),{recursive:true});
const entry=(id:string):UploadedDocument=>({id,fileName:id+'.md',extension:'.md',fileType:'md',indexable:true,status:'pending',parseStatus:'pending',uploadAt:new Date().toISOString(),chunkCount:0,totalChars:0,size:1});
const original='# 版权信息\n\n荷马研究测试版。ISBN:1234567890。出版社：测试。版权所有。\n\n'+Array.from({length:150},(_,i)=>`# 普通章节 ${i}\n\n这段说明用于保留完整目录的位置，没有当前课题的证据。`).join('\n\n')
  +'\n\n# 第三编\n\n'+'这是一段需要越过的普通背景。'.repeat(1400)+'荷马用身体部位词表达心理活动，斯内尔据此讨论统一灵魂；这是一项解释，仍需要核对反例与替代解释。\n\n![合成K线A](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==)\n\n图4-10 合成K线A\n\n![合成K线B](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==)\n\n图4-11 合成K线B\n\n'
  +'\n\n# 荷马的身体词汇与反例\n\n身体词汇的多样性并不直接证明没有统一的自我，语言表达与心理经验之间还需要独立证据。'.repeat(12)
  +'\n\n# 荷马词汇演示代码\n\n```python\n# 荷马身体词汇的合成分类示例\ndef classify_homer_word(word):\n    return "身体" if word == "胸膛" else "其他"\n```'
  +'\n\n# 函数资料\n\n函数要求每个允许输入有唯一输出。定义域表示允许的输入范围。';
const figurePng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
const videoText='# 视频文字稿\n\n[00:01:23] 心理账户会改变同一笔钱在不同用途之间的处理方式，这是需要核对条件的描述性观点。\n\n[00:01:30] 它的边界条件和反例仍需要独立证据，不能把教学例子当作已经证实的因果结论。\n\n[00:10:00] 伦敦盘早盘、纽约时间七点前，标普500期货价格跌破某些低点，触发挂在低点下方的止损单，成交量骤增，随后价格反弹。\n\n'+'这段用于保留视频文字稿的上下文。'.repeat(40);
const wordDocx=Buffer.from(zipSync({
  'word/document.xml':strToU8(`<?xml version="1.0"?><w:document xmlns:w="urn:test"><w:body>
    <w:p><w:r><w:t>在图4-10中，价格与成交量控制点需要结合分形判读。</w:t></w:r></w:p>
    <w:p><w:r><w:drawing><wp:docPr descr="图4-10 控制点"/><a:blip r:embed="rId5"/></w:drawing></w:r></w:p>
    <w:p><w:r><w:t>图4-10</w:t></w:r></w:p>
  </w:body></w:document>`),
  'word/_rels/document.xml.rels':strToU8(`<?xml version="1.0"?><Relationships><Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/></Relationships>`),
  'word/media/image1.png':new Uint8Array(figurePng),
}));
const wordEntry:UploadedDocument={id:'doc-word',fileName:'word-figure.docx',extension:'.docx',fileType:'docx',indexable:true,status:'pending',parseStatus:'pending',uploadAt:new Date().toISOString(),chunkCount:0,totalChars:0,size:wordDocx.byteLength};
await writeManifest([entry('doc-lesson'),entry('doc-outside'),wordEntry,entry('doc-video')]);
await fs.writeFile(path.join(root,'documents/doc-lesson.md'),original);
await fs.writeFile(path.join(root,'documents/doc-word.docx'),wordDocx);
await fs.writeFile(path.join(root,'documents/doc-video.md'),videoText);
await prepareMaterial({allowedDocIds:['doc-lesson']},'doc-lesson');
await prepareMaterial({allowedDocIds:['doc-word']},'doc-word');
await prepareMaterial({allowedDocIds:['doc-video']},'doc-video');
const version=(await getMaterialCatalog({allowedDocIds:['doc-lesson'],docId:'doc-lesson',limit:1})).document.version!;
const wordVersion=(await getMaterialCatalog({allowedDocIds:['doc-word'],docId:'doc-word',limit:1})).document.version!;
const wordPage=await readMaterialPage({allowedDocIds:['doc-word'],docId:'doc-word',version:wordVersion,target:{kind:'document'},omitImageData:true});
const wordImageExcerpt=wordPage.excerpts.find(excerpt=>excerpt.imageReferences?.length);
assert.ok(wordImageExcerpt,'DOCX image pointer reaches the reading projection');
const wordImage=await readMaterialImage({allowedDocIds:['doc-word'],docId:'doc-word',version:wordVersion,blockId:wordImageExcerpt!.blockId,
  imageIndex:wordImageExcerpt!.imageReferences![0].imageIndex});
assert.match(wordImage.dataUrl,/^data:image\/png;base64,/,'DOCX image bytes are read on demand from word/media');
const wordReader={search:async(request:any)=>searchMaterialText(request),page:readMaterialPage,catalog:getMaterialCatalog,web:async()=>[]};
const wordNote:NoteItem={id:'word-leaf',title:'图4-10 分形控制点',noteType:'project',projectRole:'learning',content:'',tags:[],links:[],backlinks:[],dueDates:[],createdAt:'a',updatedAt:'a',resources:[{title:'Word图注',kind:'local',documentId:'doc-word',url:'loginote-document://doc-word'}]};
const wordPackets=await loadProgressiveMaterials(wordNote,[wordNote],'图4-10 控制点',undefined,wordReader);
const wordFigurePacket=wordPackets.find(packet=>packet.assets?.length);
assert.ok(wordFigurePacket,'the cited figure and its reference paragraph share a source packet');
assert.ok(wordFigurePacket!.text.includes('在图4-10中'));
assert.ok(wordFigurePacket!.text.includes('图4-10'));
const note:NoteItem={id:'leaf',title:'荷马时代的心灵观与斯内尔的发现之争',noteType:'project',projectRole:'learning',content:'PRIVATE_NOTE_BODY',tags:[],links:[],backlinks:[],dueDates:[],createdAt:'a',updatedAt:'a',resources:[{title:'心理学史教材',kind:'local',documentId:'doc-lesson',url:'loginote-document://doc-lesson'}]};
const outside={...note,id:'other-root',resources:[{title:'别的根项目资料',kind:'local' as const,documentId:'doc-outside',url:'loginote-document://doc-outside'}]};
const focus='荷马的身体词汇：没有统一灵魂的人，说明斯内尔的论证与反例';
let ticks=0;const timer=setInterval(()=>ticks++,1);
const searched=await searchMaterialText({allowedDocIds:['doc-lesson'],docId:'doc-lesson',query:focus,subject:note.title,limit:12});clearInterval(timer);
assert.ok(ticks>0,'host yields during full-source search');
assert.ok(searched.hits.length);assert.ok(searched.hits.every(h=>!isMaterialFrontMatter(h.sectionPath)));
assert.ok(searched.hits.some(h=>h.sectionPath==='第三编'&&h.matchStart!>h.textStart+12000),'body matches deep in a large untitled paragraph must be located');
const actionTitle=await searchMaterialText({allowedDocIds:['doc-lesson'],docId:'doc-lesson',query:'识别输入和输出',topic:'识别输入和输出',subject:'识别输入和输出'});
assert.ok(actionTitle.hits.some(hit=>hit.sectionPath==='函数资料'),'an instructional verb must not replace the actual page topic');
const calls:any[]=[];
const reader={search:async(req:any)=>{calls.push(req);assert.deepEqual(req.allowedDocIds,['doc-lesson']);return searchMaterialText(req);},page:readMaterialPage,catalog:getMaterialCatalog,web:async()=>[]};
const packets=await loadProgressiveMaterials(note,[note,outside],focus,undefined,reader);
assert.ok(packets.length>0);assert.ok(packets.some(p=>p.text.includes('荷马用身体部位词')));
assert.ok(packets.some(p=>p.locator?.includes('身体词汇与反例')));
assert.ok(packets.some(p=>p.text.includes('```python')),'relevant original code examples remain available');
assert.ok(packets.every(p=>!p.text.includes('ISBN')&&!p.locator?.includes('版权信息')));
const imagePackets=packets.filter(p=>p.assets?.length);
assert.ok(imagePackets.length>=2,'image-only paragraphs are grouped with their own captions');
const blockImages=imagePackets.flatMap(packet=>packet.assets!.map(asset=>({packet,asset})));
assert.equal(new Set(blockImages.map(item=>item.asset.id)).size,blockImages.length,'image ids remain distinct across caption groups');
assert.ok(blockImages.every(({packet,asset})=>packet.text.includes(`${asset.id}：${(asset.alt||'原图').slice(0,60)}`)),
  'each inline marker names its own authorized asset');
assert.ok(imagePackets.every(packet=>packet.assets!.every(a=>a.sourceId===packet.id)));
const describedAsset=imagePackets[0].assets![0];
describedAsset.description='上升趋势中的回踩支撑';
assert.ok(packets.reduce((n,p)=>n+p.text.length,0)<=24000);
assert.ok(!JSON.stringify(calls).includes('PRIVATE_NOTE_BODY'));assert.ok(!JSON.stringify(calls).includes('doc-outside'));
assert.equal((await readManifest()).find(d=>d.id==='doc-lesson')!.status,'pending','no vector/index completion is required or started');
await assert.rejects(searchMaterialText({allowedDocIds:[],docId:'doc-lesson',query:focus}));
await assert.rejects(searchMaterialText({allowedDocIds:['doc-lesson'],docId:'doc-outside',query:focus}));
await assert.rejects(searchMaterialText({allowedDocIds:['doc-lesson'],docId:'doc-lesson',query:focus,version:'0'.repeat(64)}));
const fallback=await loadProgressiveMaterials(note,[note],focus,undefined,{...reader,search:async()=>{throw Error('older bridge');}});
assert.ok(fallback.some(p=>p.locator?.includes('荷马的身体词汇')),'catalog fallback must paginate past entry 100');
const stale=await loadProgressiveMaterials(note,[note],focus,undefined,{...reader,page:async req=>({...await readMaterialPage(req),version:'0'.repeat(64)})});
assert.equal(stale.length,0,'stale reads never enter context');
const abort=new AbortController();abort.abort();await assert.rejects(loadProgressiveMaterials(note,[note],focus,abort.signal,reader));
const copyright={id:'S1',kind:'document' as const,title:'教材.pdf',text:'# 版权信息\nISBN:1234567890\n出版社：测试',locator:'doc@v / 版权信息'};
assert.deepEqual(progressiveProvenance([copyright],'教材[S1]。').sources,[]);assert.equal(progressiveProvenance([copyright],'教材[S1]。').invalidMarkers,1);
const course={title:note.title,sourcePackets:[copyright,...packets.map((p,i)=>({...p,id:'S'+(i+2),...(p.assets?{assets:p.assets.map(a=>({...a,sourceId:'S'+(i+2)}))}:{})}))],pages:[],plan:null,budget:{maxMainlinePages:4},generation:{pageId:'main-1',mainlineIndex:0,previousTeaching:{title:'上页',excerpt:'上页的论点[S1]，旧编号不能当新页证据。'}}} as unknown as ProgressiveCourse;
const request=progressiveGenerationRequest(course);
const input=JSON.parse(request.userInput);
assert.ok(input.sourceExcerpts.some((s:any)=>s.assets?.length),'authorized image pointers reach the model payload');
assert.ok(input.sourceExcerpts.filter((s:any)=>s.assets?.length).every((s:any)=>s.assets.every((a:any)=>typeof a.assetId==='string'&&typeof a.alt==='string')));
assert.ok(input.sourceExcerpts.some((s:any)=>s.assets?.some((a:any)=>a.description==='上升趋势中的回踩支撑')),'plan-time vision description reaches the model payload');
assert.match(request.systemPromptOverride,/```textbook-image/,'generation prompt explains the authorized image fence');
assert.match(request.systemPromptOverride,/市场微观结构边界/u,'generation prompt keeps order-flow/value-area concepts out of unrelated pages');
assert.doesNotMatch(tradingMaterialQuery('趋势回踩与止损'),/order flow|volume profile|value area|POC/iu,'ordinary price-action queries do not expand into order-flow/VP terms');
assert.match(tradingMaterialQuery('订单流与成交量分布'),/order flow/iu,'explicit order-flow queries still receive the bilingual bridge');
assert.ok(!input.sourceExcerpts.some(s=>s.text.includes('ISBN')));assert.ok(!input.previousTeaching.excerpt.includes('[S1]'));
validateProgressiveSources(course.sourcePackets);
assert.equal(course.generation.previousTeaching!.excerpt,'上页的论点[S1]，旧编号不能当新页证据。');
const imageSource=course.sourcePackets.find(source=>source.assets?.some(asset=>asset.description));
assert.ok(imageSource);
const fallbackAsset=imageSource!.assets!.find(asset=>asset.description)!;
const injectedBody=withSourceImages(`第一段讲解上升趋势中的回踩支撑。[${imageSource!.id}]\n\n第二段继续。`,course.sourcePackets);
assert.match(injectedBody,new RegExp('\\['+imageSource!.id+'\\][\\s\\S]*```textbook-image'),'fallback image follows the cited paragraph');
assert.ok(injectedBody.includes(fallbackAsset.id));
assert.equal(withSourceImages(injectedBody,course.sourcePackets),injectedBody,'existing sufficient images are not duplicated');
const {description:_unusedDescription,...captionOnlyAsset}=fallbackAsset;
const captionOnlySource={...imageSource,id:'S9',text:'Figure 4-41 展示了成交量分布。',
  assets:[{...captionOnlyAsset,id:'S9-image-0',sourceId:'S9',alt:'Figure 4-41 LDB volume distribution'}]};
const captionOnlyBody=withSourceImages('本段核对 Figure 4-41 的成交量分布。[S9]',[captionOnlySource]);
assert.ok(captionOnlyBody.includes('S9-image-0'),'a source figure caption can place an image when vision description is unavailable');
const placementPacket=(id:string,alt:string,context:string)=>({id,kind:'document' as const,title:id,
  text:`${context}\n\n[本地图片素材 ${id}-image-0：${alt}；仅供显示，未做本地识别]`,locator:'doc@v / 章节',
  assets:[{id:`${id}-image-0`,sourceId:id,docId:'doc',version:'v',blockId:`${id}:block:1`,imageIndex:0,alt,description:context}]});
const placed=withSourceImages('支撑位附近出现放量突破。\n\n成交量明显放大。',[
  placementPacket('S1','支撑压力图','价格在支撑位附近止跌，压力位仍然有效。'),
  placementPacket('S2','成交量图','成交量放大配合突破，量价关系需要核对。')]);
const supportAt=placed.indexOf('S1-image-0'),volumeAt=placed.indexOf('S2-image-0');
assert.ok(supportAt>placed.indexOf('支撑位附近')&&supportAt<placed.indexOf('成交量明显放大'),'support image follows the support paragraph');
assert.ok(volumeAt>placed.indexOf('成交量明显放大'),'volume image follows the volume paragraph');
const combined=mergeProgressiveMaterials(packets,[{...packets[0],id:'S1',text:'补充薄弱点材料'.repeat(500)}]);
assert.ok(combined.some(s=>s.text.includes('补充薄弱点')));assert.equal(new Set(combined.map(p=>p.id)).size,combined.length);assert.ok(combined.reduce((n,p)=>n+p.text.length,0)<=24000);
const mergedImages=mergeProgressiveMaterials([placementPacket('S1','图A','前文')],[placementPacket('S1','图B','后文')]);
assert.equal(new Set(mergedImages.flatMap(p=>p.assets||[]).map(a=>a.id)).size,2,'merged sources keep unique image ids');
assert.ok(mergedImages[1].text.includes(mergedImages[1].assets![0].id),'merged source text follows the renamed image id');
assert.ok(!mergedImages[1].text.includes('S1-image-0'));
const videoNote:NoteItem={id:'video-leaf',title:'心理账户视频学习',noteType:'project',projectRole:'learning',content:'',tags:[],links:[],backlinks:[],dueDates:[],createdAt:'a',updatedAt:'a',
  resources:[{title:'视频字幕',kind:'local',documentId:'doc-video',url:'loginote-document://doc-video',sourceUrl:'https://www.youtube.com/watch?v=abc12345678'}]};
const videoReader={search:async(request:any)=>searchMaterialText(request),page:readMaterialPage,catalog:getMaterialCatalog,web:async()=>[]};
const videoPackets=await loadProgressiveMaterials(videoNote,[videoNote],'伦敦盘早盘与止损单',undefined,videoReader);
const videoPacket=videoPackets.find(packet=>packet.assets?.some(asset=>asset.kind==='video_frame'));
assert.ok(videoPacket,'timed YouTube transcript produces a video-frame asset');
const videoFrame=videoPacket!.assets!.find(asset=>asset.kind==='video_frame')!;
assert.equal(videoFrame.timeSeconds,600);assert.equal(videoFrame.timeLabel,'00:10:00');assert.equal(videoFrame.sourceUrl,'https://www.youtube.com/watch?v=abc12345678');
assert.equal(videoFrame.blockId,`doc-video:video-frame:600`);
validateProgressiveSources(videoPackets);
const videoCourse={title:videoNote.title,sourcePackets:videoPackets,pages:[],plan:null,budget:{maxMainlinePages:4},
  generation:{pageId:'main-1',mainlineIndex:0,previousTeaching:''}} as unknown as ProgressiveCourse;
const videoRequest=progressiveGenerationRequest(videoCourse);
const videoInput=JSON.parse(videoRequest.userInput);
assert.ok(videoInput.sourceExcerpts.every((source:any)=>!source.assets?.some((asset:any)=>asset.assetId===videoFrame.id)),'video stills stay out of the text-model image payload');
const videoBody=withVideoFrames(`# 心理账户\n\n伦敦盘早盘跌破低点后触发止损单，价格随后反弹。[${videoPacket!.id}]\n\n边界条件仍需核对。`,videoPackets);
assert.match(videoBody,new RegExp(`\\[${videoPacket!.id}\\][\\s\\S]*${videoFrame.id}`),'video still follows the cited paragraph');
assert.ok(videoBody.includes('视频画面 00:10:00'));
const placedBody=`# 心理账户\n\n伦敦盘早盘跌破低点后触发止损单，价格随后反弹。[${videoPacket!.id}]\n\n\`\`\`textbook-image\n${JSON.stringify({assetId:videoFrame.id,caption:'视频画面 00:10:00',timeSeconds:600,timeLabel:'00:10:00'})}\n\`\`\`\n\n边界条件仍需核对。`;
const placedBlocks=stableMarkdownBlocks(placedBody,true).blocks;
const placedFrameIds=new Set<string>();
for(const block of placedBlocks)for(const id of videoFrameAssetIds(block))placedFrameIds.add(id);
const renderedBlocks=placedBlocks.map(block=>withVideoFrames(block,videoPackets,placedFrameIds));
assert.equal(renderedBlocks.flatMap(block=>[...block.matchAll(/```textbook-image\s*\n/gu)]).length,1,'one video still never repeats across markdown blocks');
const proof:any={root,status:'passed',synthetic:{sections:searched.document.blockCount,hits:searched.hits.length,packets:packets.length,characters:packets.reduce((n,p)=>n+p.text.length,0),yieldTicks:ticks},network:'blocked'};
if(process.argv.includes('--real-book')){
  // Only the user-referenced uploaded book is copied. Never copy the vault,
  // model settings, restatements, answers, or change the original library.
  const config=JSON.parse(await fs.readFile(path.join(os.homedir(), '.logi-note', 'storage-config.json'),'utf8'));
  const docId=process.env.LOGINOTE_TEST_DOCUMENT_ID;assert.ok(docId,'--real-book requires LOGINOTE_TEST_DOCUMENT_ID for the explicitly authorized fixture document');const manifest=JSON.parse(await fs.readFile(path.join(config.dataRoot,'rag-index/manifest.json'),'utf8'));
  const doc=(Array.isArray(manifest)?manifest:manifest.documents).find((d:any)=>d.id===docId);assert.ok(doc);
  const fixture=path.join(root,'book-copy');await fs.mkdir(path.join(fixture,'documents'),{recursive:true});await fs.mkdir(path.join(fixture,'rag-index'),{recursive:true});
  const file=path.join(config.dataRoot,'documents',docId+doc.extension),structured=path.join(config.dataRoot,'rag-index','structured-'+docId+'.json');
  const hash=async(f:string)=>createHash('sha256').update(await fs.readFile(f)).digest('hex');
  const before=[await hash(file),await hash(structured)];
  await fs.copyFile(file,path.join(fixture,'documents',docId+doc.extension));await fs.copyFile(structured,path.join(fixture,'rag-index','structured-'+docId+'.json'));
  setDataRoot(fixture);await writeManifest([{...doc,status:'pending'}]);
  const realNote={...note,resources:[{...note.resources![0],documentId:docId,url:'loginote-document://'+docId}]};
  const real=await loadProgressiveMaterials(realNote,[realNote],focus,undefined,{search:searchMaterialText,page:readMaterialPage,catalog:getMaterialCatalog,web:async()=>[]});
  assert.ok(real.length>0);assert.ok(real.some(s=>/荷马/u.test(s.text)));assert.ok(real.every(s=>!s.locator?.includes('版权信息')&&!s.locator?.includes('发展心理学组织')),'same-surname discussion outside the Homer topic is not useful evidence');
  assert.deepEqual([await hash(file),await hash(structured)],before,'real book and parsed original remain byte-identical');
  proof.realBook={packets:real.length,characters:real.reduce((n,p)=>n+p.text.length,0),locations:real.map(p=>p.locator?.split(' / ').slice(1).join(' / ')),originalUnchanged:true};
}
await fs.writeFile(path.join(root,'result.json'),JSON.stringify(proof,null,2));console.log(JSON.stringify(proof,null,2));
