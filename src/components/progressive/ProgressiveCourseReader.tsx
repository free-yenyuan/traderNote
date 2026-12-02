import React, { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Check, ChevronDown, ChevronRight, FileText, Info, X } from 'lucide-react';
import { progressiveProvenance, usableProgressiveSource } from '../../services/progressiveLearning/sourcePolicy';
import { videoFrameAssetIds, withVideoFrames } from '../../services/progressiveLearning/videoFrames';
import { displaySourceExcerpt } from '../../services/textbook/sourceDisplay';
import type { ProgressiveController, ProgressiveRuntimeSnapshot } from '../../services/progressiveLearning/runtime';
import { TextbookMarkdown } from '../textbook/TextbookReader';
import type { TextbookManifest } from '../../services/textbook/types';
import { ProgressiveQuiz } from './ProgressiveQuiz';
import { ProgressiveContextMenu, captureProgressiveScope, type ProgressiveMenuState } from './ProgressiveContextMenu';
import { QuickCheckText } from '../quickCheck/QuickCheckText';
import './progressiveCourse.css';
import { ReadingPresentationContext, useReaderPresentation } from '../textbook/ReadingPresentation';
import { ReadingWorkerProvider } from '../textbook/ReadingWorkerContext';
import type { ProgressiveSupplementScope } from '../../services/progressiveLearning/types';
import { hasTradingUiSignal } from '../../services/tradingDomain';
import { TRADING_PAGE_ARTIFACTS } from '../../services/tradingTraining';

type PopoverPosition = { top: number; left: number; width: number; maxHeight: number };

/** Non-modal header dropdown: close on outside click, Escape, resize or reader scroll. */
function useDropdownDismiss(open: boolean, panelRef: React.RefObject<HTMLElement | null>, anchorRef: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => panelRef.current?.querySelector<HTMLElement>('button, summary, [tabindex="0"]')?.focus({ preventScroll: true }));
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault(); event.stopPropagation(); close();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && (panelRef.current?.contains(target) || anchorRef.current?.contains(target))) return;
      close();
    };
    const onScroll = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && panelRef.current?.contains(target)) return;
      close();
    };
    const onResize = () => close();
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open, panelRef, anchorRef, close]);
}

const LessonBlock = memo(function LessonBlock({ body, active, manifest }: { body: string; active: boolean; manifest?: TextbookManifest }) {
  return <TextbookMarkdown body={body} active={active} manifest={manifest} />;
});

/** Subscribe below FlowMode so token output does not rerender its other two columns. */
export function ProgressiveLessonPanel({ controller, active, onFigureBody, onFigure }: { controller: ProgressiveController; active: boolean; onFigureBody?: (body: string | null) => void; onFigure?: (scope: ProgressiveSupplementScope) => void }) {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  const figureBody = snapshot.phase === 'ready' ? snapshot.page?.body || snapshot.course?.page?.body || snapshot.course?.firstPage?.body || null : null;
  useEffect(() => { onFigureBody?.(figureBody); }, [onFigureBody, figureBody]);
  const savePosition = useCallback((scrollTop: number) => controller.saveProgress({ scrollTop }), [controller]);
  return <ProgressiveCourseReader snapshot={snapshot} active={active}
    onRetry={() => { void controller.retry().catch(() => {}); }}
    onRetrySave={() => { void controller.flush().catch(() => {}); }}
    onNext={() => { void controller.next().catch(() => {}); }}
    onNavigate={id => { void controller.navigate(id).catch(() => {}); }}
    controller={controller} onFigure={onFigure}
    onReadingPosition={savePosition} />;
}

interface Props {
  snapshot: ProgressiveRuntimeSnapshot;
  active?: boolean;
  onRetry: () => void;
  onRetrySave: () => void;
  onReadingPosition: (scrollTop: number) => void;
  onNext?: () => void;
  onNavigate?: (id: string) => void;
  controller?: ProgressiveController;
  readOnly?: boolean;
  onFigure?: (scope: ProgressiveSupplementScope) => void;
}

/** Completed blocks stay stable while only the unfinished tail receives tokens. */
export function ProgressiveCourseReader({ snapshot, active = true, onRetry, onRetrySave, onReadingPosition, onNext, onNavigate, controller, readOnly = false, onFigure }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const presentation = useReaderPresentation(viewport, active);
  const restored = useRef<string | null>(null);
  const [menu, setMenu] = useState<ProgressiveMenuState | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [outlinePosition, setOutlinePosition] = useState<PopoverPosition | null>(null);
  const [sourcesPosition, setSourcesPosition] = useState<PopoverPosition | null>(null);
  const outlineRef = useRef<HTMLElement>(null);
  const sourcesRef = useRef<HTMLElement>(null);
  const outlineAnchorRef = useRef<HTMLButtonElement>(null);
  const sourcesAnchorRef = useRef<HTMLButtonElement>(null);
  const closeOutline = useCallback(() => setOutlineOpen(false), []);
  const closeSources = useCallback(() => setSourcesOpen(false), []);
  useDropdownDismiss(outlineOpen, outlineRef, outlineAnchorRef, closeOutline);
  useDropdownDismiss(sourcesOpen, sourcesRef, sourcesAnchorRef, closeSources);
  const openOutline = () => {
    if (outlineOpen) { closeOutline(); return; }
    const rect = outlineAnchorRef.current?.getBoundingClientRect(); if (!rect) return;
    const width = Math.min(28 * 16, window.innerWidth - 16);
    setOutlinePosition({ top: rect.bottom + 6, left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)), width, maxHeight: Math.max(180, window.innerHeight - rect.bottom - 14) });
    setSourcesOpen(false); setOutlineOpen(true);
  };
  const openSources = () => {
    if (sourcesOpen) { closeSources(); return; }
    const rect = sourcesAnchorRef.current?.getBoundingClientRect(); if (!rect) return;
    const width = Math.min(30 * 16, window.innerWidth - 16);
    setSourcesPosition({ top: rect.bottom + 6, left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)), width, maxHeight: Math.max(180, window.innerHeight - rect.bottom - 14) });
    setOutlineOpen(false); setSourcesOpen(true);
  };
  const course = snapshot.course;
  const pageId = snapshot.page?.id || course?.progress.currentPageId || course?.generation.pageId;
  const ready = snapshot.phase === 'ready';
  const body = snapshot.page?.body || course?.firstPage?.body || course?.generation.bodyDraft || '';
  const blocks = snapshot.blocks.length ? snapshot.blocks : ready && body ? [body] : [];
  const title = snapshot.page?.title || course?.firstPage?.title || '';
  const descriptor = course?.pages?.find(page => page.id === pageId);
  const mainlineIndex = descriptor?.mainlineIndex ?? course?.generation.mainlineIndex ?? 0;
  const objectives = snapshot.plan?.pages[mainlineIndex]?.objectives || [];
  const remaining = snapshot.plan?.pages.filter(page => !course?.pages?.some(saved => saved.id === page.id)) || [];
  const questions = course?.page?.questions || course?.firstPage?.questions || [];
  // Explicit user supplements are independent of the automatic course budget.
  // Automatic next-page routing still uses the backend's bounded availability.
  const canManualExpand = Boolean(ready && controller && active && !readOnly && descriptor);
  const canAutoExpand = Boolean(course?.currentFeedback?.fresh && course.currentFeedback.expansionAvailable);
  useEffect(() => { closeMenu(); setOutlineOpen(false); setSourcesOpen(false); }, [pageId, course?.id, descriptor?.contentHash, active, closeMenu]);
  const pending = ready ? '' : snapshot.pendingText;
  const error = snapshot.saveError || snapshot.error;
  const loading = ['loading', 'idle'].includes(snapshot.phase) && !body;
  const generating = snapshot.phase === 'generating';
  const sourcePackets=course?.page?.sourcePackets||course?.firstPage?.sourcePackets||course?.sourcePackets;
  // Repair old 00:00:00 stills and place missing frames at read time. New pages
  // already store the selected timestamp, so this is idempotent. Block-level
  // rendering shares one placed-ID set so a still cannot repeat after every
  // block that happens to match the same source.
  const displayBlocks = useMemo(() => {
    const packets = sourcePackets || [];
    const placed = new Set<string>();
    for (const block of blocks) for (const id of videoFrameAssetIds(block)) placed.add(id);
    return blocks.map(block => withVideoFrames(block, packets, placed));
  }, [blocks, sourcePackets]);
  const visibleBlocks = displayBlocks.filter((block, index) => index !== 0
    || !/^#{1,6}\s+/u.test(block.trim())
    || block.trim().replace(/^#{1,6}\s+/u, '').trim() !== title);
  const provenance=useMemo(()=>progressiveProvenance(sourcePackets||[],body),[sourcePackets,body]);
  const hasBoundSources=provenance.sources.length>0;
  const tradingCourse=Boolean(course&&(course.generation.writingPolicy?.domain==='trading'||hasTradingUiSignal(course.title)));
  // Only versioned pointers enter the reader; raster bytes are read on demand.
  // A stable content signature keeps scroll/progress snapshots from reparsing
  // the whole lesson just because the course object identity changed.
  const assetSignature=useMemo(()=>JSON.stringify((sourcePackets||[]).map(packet=>[packet.id,packet.title,
    (packet.assets||[]).map(asset=>[asset.id,asset.docId,asset.version,asset.blockId,asset.imageIndex,asset.alt,asset.description,asset.kind,asset.sourceUrl,asset.timeSeconds,asset.timeLabel])])),[sourcePackets]);
  const sourceSignature=useMemo(()=>JSON.stringify((sourcePackets||[]).map(packet=>[packet.id,packet.title,packet.locator,packet.text])),[sourcePackets]);
  const assetManifest=useMemo<TextbookManifest|undefined>(()=>{
    const packets=(sourcePackets||[]).filter(usableProgressiveSource);
    const assets=packets.flatMap(packet=>(packet.assets||[]).map(asset=>({...asset,sourceId:packet.id})));
    if(!packets.length||!course)return undefined;
    const sources=packets.map(packet=>{
      const first=packet.assets?.[0],web=packet.kind==='web';
      const [docPart,versionPart]=packet.locator?.split('@')||[];
      return {sourceId:packet.id,kind:web?'web' as const:'document' as const,
        id:first?.docId||(web?packet.locator||'':docPart?.trim()||''),title:packet.title,
        version:first?.version||(web?'web':versionPart?.split('/')[0]?.trim()||''),excerpt:packet.text};
    });
    return {schemaVersion:1,textbookId:`progressive:${course.id}`,projectNoteId:course.projectNoteId,rootProjectId:course.rootProjectId,
      revisionId:course.id,regionId:'progressive',createdAt:course.createdAt,updatedAt:course.createdAt,sources,assets};
  },[assetSignature,sourceSignature,course?.id,course?.projectNoteId,course?.rootProjectId,course?.createdAt]);

  useEffect(() => {
    const key = course ? `${course.id}:${pageId}` : null;
    if (!active || !course || !viewport.current || restored.current === key) return;
    // A scroll write can force workspace-wide style/layout. Restore after the
    // commit and cancel it when a quick project switch abandons this reader.
    const frame = requestAnimationFrame(() => {
      if (!viewport.current) return;
      viewport.current.scrollTop = course.progress.scrollTop;
      restored.current = key;
    });
    const element = viewport.current;
    const userMoved = () => { cancelAnimationFrame(frame); restored.current = key; };
    const inputs = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    inputs.forEach(type => element.addEventListener(type, userMoved, { passive: true }));
    return () => { cancelAnimationFrame(frame); inputs.forEach(type => element.removeEventListener(type, userMoved)); };
  }, [active, course?.id, pageId, body.length]);
  useEffect(() => () => {
    if (!readOnly && viewport.current && restored.current) onReadingPosition(viewport.current.scrollTop);
  }, [onReadingPosition, readOnly]);

  const isExpansion = descriptor?.kind === 'expansion' || (course?.generation.kind === 'expansion' && !ready);
  const planPages = snapshot.plan?.pages || [];
  const generatedPages = new Set((course?.pages || []).map(page => page.id));
  const generatedMainline = planPages.filter(page => generatedPages.has(page.id)).length;
  const headingLabel = snapshot.plan
    ? `${isExpansion ? '补充讲解 · ' : ''}主线 ${mainlineIndex + 1} / ${snapshot.plan.pages.length}`
    : `正在准备${tradingCourse ? '训练' : '学习'}主线`;
  const saveLabel = snapshot.saveError ? '尚未保存'
    : snapshot.isDirty || snapshot.phase === 'saving' ? '正在保存'
      : ready ? '已保存' : generating ? '正在生成' : snapshot.phase === 'interrupted' ? '生成已暂停' : tradingCourse ? '训练内容' : '学习内容';
  return <ReadingWorkerProvider><ReadingPresentationContext.Provider value={presentation}><div ref={viewport} className="textbook-reader progressive-course-reader"
    data-progressive-course="true" data-course-id={course?.id || ''} data-page-id={pageId || ''}
    data-status={snapshot.phase} aria-busy={generating || loading}
    data-first-token-ms={snapshot.timings?.firstTokenMs ?? undefined}
    data-first-readable-ms={snapshot.timings?.firstReadableMs ?? undefined}
    data-page-complete-ms={snapshot.timings?.pageCompleteMs ?? undefined}
    data-page-saved-ms={snapshot.timings?.pageSavedMs ?? undefined}
    onContextMenu={event => {
      if (!controller || !ready || !descriptor || !active || readOnly) return;
      const scope = captureProgressiveScope(event, descriptor.contentHash); if (!scope) return;
      event.preventDefault(); event.stopPropagation();
      setMenu({ x: event.clientX, y: event.clientY, pageId: pageId!, courseId: course!.id, scope, canMainline: remaining.length > 0, canExpand: canManualExpand });
    }}
    onScroll={event => { if (restored.current && controller) onReadingPosition(event.currentTarget.scrollTop); }}>
    <header className="progressive-reading-header" data-teaching-provenance={hasBoundSources?'bound-excerpts':provenance.excluded?'unusable-excerpts':'model-knowledge'}>
      <button ref={outlineAnchorRef} type="button" className="progressive-header-main" onClick={openOutline} aria-haspopup="dialog" aria-expanded={outlineOpen} aria-label={`打开${tradingCourse ? '训练' : '学习'}主线`}>
        <BookOpen className="progressive-header-icon" aria-hidden="true" />
        <span className="progressive-header-kicker">{headingLabel}</span>
        {title && <span className="progressive-header-title"><QuickCheckText text={title} /></span>}
        <ChevronDown className="progressive-header-chevron" aria-hidden="true" />
      </button>
      <div className="progressive-header-actions">
        <button ref={sourcesAnchorRef} type="button" className="progressive-source-trigger" onClick={openSources} aria-haspopup="dialog" aria-expanded={sourcesOpen} aria-label={`查看讲解资料说明，参考片段 ${provenance.sources.length} 段`}>
          <Info className="progressive-header-icon" aria-hidden="true" />
          <span>参考片段 {provenance.sources.length}</span>
        </button>
        <span className="progressive-save-state" role="status">{saveLabel}</span>
      </div>
    </header>
    {error && <div className="progressive-course-error" role="alert">
      <p>{error}</p>
      {!readOnly && <button type="button" onClick={snapshot.saveError ? onRetrySave : onRetry}
        disabled={generating || snapshot.phase === 'saving'}>
        {snapshot.saveError ? '重试保存' : body ? '继续生成' : '重新尝试'}
      </button>}
    </div>}
    {!error && snapshot.phase === 'interrupted' && <div className="progressive-course-error" role="status">
      <p>生成已暂停，已保存的讲解和复述仍然保留。</p>
      {!readOnly && <button type="button" onClick={onRetry}>继续生成</button>}
    </div>}
    {loading && <p className="progressive-course-loading" role="status">正在准备主线与第一页讲解…</p>}
    <article className="textbook-prose progressive-lesson" data-lesson-content>
      {tradingCourse && <section className="progressive-training-artifacts" aria-label="本页训练产物">
        <div><span>本页训练产物</span><strong>读完请留下：{TRADING_PAGE_ARTIFACTS.join(' / ')}</strong></div>
        {assetManifest?.assets?.length ? <p>读图时先写图中可见事实，再写推断；图注、坐标和标注位不等于已识别数值。</p> : null}
      </section>}
      {title && <h1><QuickCheckText text={title} /></h1>}
      {objectives.length ? <div className="progressive-objectives">
        <strong>{tradingCourse ? '本页训练目标' : '本页学习目标'}</strong><ul>{objectives.map((objective, index) => <li key={index}><QuickCheckText text={objective} /></li>)}</ul>
      </div> : null}
      {visibleBlocks.map((block, index) => <LessonBlock key={index} body={block} active={active} manifest={assetManifest} />)}
      {pending && <div className="progressive-stream-tail" aria-label="正在生成的段落">{pending}</div>}
      {generating && <p className="progressive-course-loading" role="status">{body.trim() ? '正在续写讲解，可以继续阅读和复述…'
        : snapshot.modelActivity?.phase === 'reasoning' ? '模型正在思考，尚未开始输出正文'
        : snapshot.modelActivity?.phase === 'responding' ? '正在生成正文，可读内容即将显示…' : '正在等待模型响应'}</p>}
      {!questions.length && (snapshot.page?.hook || course?.firstPage?.hook) && <aside className="progressive-reflection-hook">
        <strong>想一想，用自己的话说说</strong>
        <p><QuickCheckText text={(snapshot.page?.hook || course?.firstPage?.hook)!.prompt} /></p>
      </aside>}
    </article>
    {ready && controller && <ProgressiveQuiz pageId={pageId!} questions={questions} study={snapshot.study}
      busy={Boolean(snapshot.studyBusy)} busyQuestions={snapshot.studyBusyQuestions} error={snapshot.studyError} controller={controller} />}
    {ready && readOnly && questions.length > 0 && <section className="progressive-quiz" aria-label="本页题目预览">
      {questions.map(question => <div key={question.id} className="progressive-question"><QuickCheckText text={question.prompt} recoverPlainMath />
        {question.options && <ol>{question.options.map(option => <li key={option.id}><QuickCheckText text={option.text} recoverPlainMath /></li>)}</ol>}
      </div>)}<p className="progressive-course-footnote">可进入心流作答；已有作答可在{tradingCourse ? '训练记录' : '学习记录'}中查看。</p>
    </section>}
    {ready && <footer className="progressive-course-footer">
      <p className="progressive-course-footnote">本页已保存。{remaining.length ? '请在右侧记录理解，再继续下一页。' : '主线讲解已全部生成，仍可复述并退出保存。'}</p>
      {(remaining.length > 0 || canAutoExpand) && onNext && <button type="button" className="progressive-next-page" onClick={onNext}>下一页</button>}
    </footer>}
    {ready && course?.lastDecision && course.lastDecision.requestId === course.generation.requestId && <p className="progressive-course-footnote">{course.lastDecision.reason}</p>}
    {outlineOpen && outlinePosition && createPortal(<section ref={outlineRef} tabIndex={-1} role="dialog" aria-modal="false" aria-labelledby="progressive-outline-title" className="progressive-popover progressive-outline-popover" style={{ top: outlinePosition.top, left: outlinePosition.left, width: outlinePosition.width, maxHeight: outlinePosition.maxHeight }}>
        <header className="progressive-popover-header"><div><h2 id="progressive-outline-title">{tradingCourse ? '训练主线' : '学习主线'}</h2><p>已生成 {generatedMainline} / {planPages.length} 页</p></div><button type="button" aria-label="关闭主线" onClick={closeOutline}><X aria-hidden="true" /></button></header>
        <div className="progressive-popover-body"><ol className="progressive-outline-list">{planPages.map((page, index) => {
          const generated = generatedPages.has(page.id), current = pageId === page.id;
          const expansions = (course?.pages || []).filter(saved => saved.parentPageId === page.id);
          return <li key={page.id}>
            <button type="button" className={`progressive-outline-row${current ? ' is-current' : ''}`} aria-current={current ? 'page' : undefined} disabled={!generated || !ready} onClick={() => { closeOutline(); onNavigate?.(page.id); }}>
              <span className="progressive-outline-index">{String(index + 1).padStart(2, '0')}</span>
              <span className="progressive-outline-copy"><strong><QuickCheckText text={page.title} /></strong></span>
              <span className={`progressive-outline-status${generated ? ' is-generated' : ''}`}>{generated ? <><Check aria-hidden="true" />已生成</> : current ? '正在阅读' : '未生成'}</span>
            </button>
            {expansions.map(extra => <button type="button" key={extra.id} className={`progressive-outline-row is-expansion${pageId === extra.id ? ' is-current' : ''}`} aria-current={pageId === extra.id ? 'page' : undefined} disabled={!ready} onClick={() => { closeOutline(); onNavigate?.(extra.id); }}>
              <ChevronRight className="progressive-outline-expansion-icon" aria-hidden="true" />
              <span className="progressive-outline-copy"><small>补充讲解</small><strong><QuickCheckText text={extra.title} /></strong></span>
              <span className="progressive-outline-status">{pageId === extra.id ? '正在阅读' : '已生成'}</span>
            </button>)}
          </li>;
        })}</ol></div>
      </section>, document.body)}
    {sourcesOpen && sourcesPosition && createPortal(<section ref={sourcesRef} tabIndex={-1} role="dialog" aria-modal="false" aria-labelledby="progressive-sources-title" className="progressive-popover progressive-sources-popover" style={{ top: sourcesPosition.top, left: sourcesPosition.left, width: sourcesPosition.width, maxHeight: sourcesPosition.maxHeight }}>
        <header className="progressive-popover-header"><div><h2 id="progressive-sources-title">讲解资料说明</h2></div><button type="button" aria-label="关闭讲解资料说明" onClick={closeSources}><X aria-hidden="true" /></button></header>
        <div className="progressive-popover-body">
          <p className="progressive-sources-summary">{hasBoundSources
            ? `已提供参考片段：${provenance.sources.length} 段 · ${provenance.characters} 字符 · 正文来源标记 ${provenance.markers} 处${assetManifest?.assets?.length ? ` · 原图 ${assetManifest.assets.length} 张` : ''}`
            : provenance.excluded ? '该页保存的参考片段缺少可用正文，不能用于核实教材内容。' : '讲解依据：模型已有知识，未提供可用的资料正文片段。'}</p>
          {hasBoundSources && <p className="progressive-sources-note">以下为生成时提供的局部材料，来源标记不代表逐条论述已核实。</p>}
          {provenance.invalidMarkers > 0 && <p className="progressive-sources-warning">有 {provenance.invalidMarkers} 处来源标记没有可用片段可核对。</p>}
          {hasBoundSources && <div className="progressive-source-list">{provenance.sources.map(source => {
            const described = source.assets?.filter(asset => asset.description).length || 0;
            const locator = source.locator?.includes(' / ') ? source.locator.split(' / ').slice(1).join(' / ') : source.locator;
            return <details className="progressive-source-card" key={source.id}>
              <summary><FileText className="progressive-source-icon" aria-hidden="true" /><span className="progressive-source-copy"><strong>{source.id} · {source.title}</strong><small>{source.text.length} 字符{source.assets?.length ? ` · 原图 ${source.assets.length} 张${described ? `（已读图 ${described} 张）` : ''}` : ''}{locator ? ` · ${locator}` : ''}</small></span><ChevronDown className="progressive-source-chevron" aria-hidden="true" /></summary>
              <pre>{displaySourceExcerpt(source.text)}</pre>
            </details>;
          })}</div>}
        </div>
      </section>, document.body)}
    {menu && controller && active && <ProgressiveContextMenu menu={menu} onClose={closeMenu} onFigure={onFigure && (scope => {
      const current = controller.getSnapshot();
      if (menu.courseId === current.course?.id && menu.pageId === current.page?.id
        && scope.pageHash === current.course?.pages?.find(page => page.id === menu.pageId)?.contentHash) onFigure(scope);
    })} onAction={(intent, scope) => {
      if (menu.courseId === controller.getSnapshot().course?.id && menu.pageId === controller.getSnapshot().page?.id) void controller.next(intent, scope).catch(() => {});
    }} />}
  </div></ReadingPresentationContext.Provider></ReadingWorkerProvider>;
}
