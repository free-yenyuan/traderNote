import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  CalendarClock,
  CheckCircle2,
  CircleGauge,
  Network,
} from 'lucide-react';
import type { NoteItem } from '../types';
import { getUserProfile } from '../services/profile/profileStore';
import { loadMasteryTimeline } from '../services/learningAbility/timelineStore';
import { refreshLearningAbility } from '../services/learningAbility/refresh';
import { buildHomeViewModel, homeAbilitySummary, type HomeFocusProject, type HomeViewModel } from '../services/homepage/homepageViewModel';
import { buildLearningCapacity, cachedCapacitySettings, weekStartDate } from '../services/learningCapacity';
import { isTradingProjectLike } from '../services/tradingDomain';
import { HomeReviewEchoCard } from './HomeReviewEchoCard';

interface HomeViewProps {
  capacitySettings?: Partial<import('../types').VaultSettings>;
  notes: NoteItem[];
  onContinueProject: (project: HomeFocusProject) => void;
  onOpenPlan: () => void;
  onCreatePlan: (goal?: string) => void;
  onOpenReview: () => void;
  onOpenProfile: () => void;
}

function formatDueDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  const today = new Date();
  const dayDelta = Math.round((date.setHours(0, 0, 0, 0) - today.setHours(0, 0, 0, 0)) / 86_400_000);
  if (dayDelta === 0) return '今天到期';
  if (dayDelta === 1) return '明天到期';
  if (dayDelta < 0) return `已逾期 ${Math.abs(dayDelta)} 天`;
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日到期`;
}

const ProjectFocusCard: React.FC<{
  vm: HomeViewModel;
  trading?: boolean;
  onContinueProject: (project: HomeFocusProject) => void;
  onOpenPlan: () => void;
}> = ({ vm, trading = false, onContinueProject, onOpenPlan }) => {
  const project = vm.focusProject;
  const progress = project?.progress ?? 0;
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const launch = project?.nextLaunch;
  const actionLabel = !project ? (trading ? '制定训练计划' : '制定计划') : !launch || launch.actionDate > today ? (trading ? '查看训练计划' : '查看计划')
    : launch.mode === 'scene' ? '开始练习' : launch.mode === 'review' ? '去复习'
      : launch.mode === 'none' ? (trading ? '查看训练待办' : '查看待办') : trading ? '继续训练' : '继续学习';
  const status = !project ? 'STANDBY' : progress >= 100 ? 'CLOSED' : 'ACTIVE';
  const statusLive = status === 'ACTIVE';
  const homeTodos = vm.todos ?? [];

  return (
    <section className="quiet-home-project-card" aria-labelledby="quiet-home-project-title">
      <div className="quiet-home-panel-head">
        <span className="quiet-home-panel-tag">
          <BookOpenText aria-hidden="true" />{trading ? 'SESSION BRIEF / 今日训练' : 'SESSION BRIEF / 今日项目'}
        </span>
        <span className={`quiet-home-status-chip${statusLive ? ' is-live' : ''}`}><i aria-hidden="true" />{status}</span>
      </div>

      <div className="quiet-home-project-copy">
        <h2 id="quiet-home-project-title">{project?.title || (trading ? '还没有训练项目' : '还没有学习项目')}</h2>
        <p>
          {project?.nextTask
            ? `下一步：${project.nextTask}`
            : project?.totalTasks && project.completedTasks === project.totalTasks
              ? (trading ? '训练任务已经完成，可以回看记录或开始新的训练。' : '计划任务已经完成，可以回看笔记或开始新的项目。')
              : project
                ? (trading ? '当前没有可开始的训练任务，可在训练计划中查看和安排。' : '当前没有可开始的学习任务，可在计划中查看和安排。')
                : (trading ? '创建一个训练项目，让目标、资料和复盘围绕同一条主线生长。' : '创建一个项目，让目标、资料和复盘围绕同一条主线生长。')}
        </p>
      </div>

      <div className="quiet-home-progress-row">
        <span className="quiet-home-progress-label">{trading ? '训练完成度' : '项目完成度'}</span>
        <span
          className="quiet-home-progress-track"
          role="progressbar"
          aria-label={`${trading ? '训练' : '项目'}完成度`}
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <i style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </span>
        <strong>{String(progress).padStart(2, '0')}<em>%</em></strong>
      </div>

      <div className="quiet-home-project-meta">
        <span><CircleGauge aria-hidden="true" />{project?.totalTasks ? `${project.completedTasks} / ${project.totalTasks} 项完成` : (trading ? '尚无训练进度' : '尚无任务进度')}</span>
        {project?.nearestDueDate && <span><CalendarClock aria-hidden="true" />{formatDueDate(project.nearestDueDate)}</span>}
      </div>

      {homeTodos.length > 0 && (
        <div className="quiet-home-session-queue">
          <div className="quiet-home-panel-head">
            <span className="quiet-home-panel-tag">QUEUE / 今日队列</span>
            <span className="quiet-home-queue-count">{homeTodos.length}</span>
          </div>
          {homeTodos.slice(0, 3).map(todo => (
            <div className="quiet-home-queue-row" key={`${todo.noteId}-${todo.taskId}-${todo.date}`}>
              <i aria-hidden="true" />
              <span>{todo.text}</span>
              <em>{todo.priority === 'high' ? '高' : todo.priority === 'medium' ? '中' : '低'}</em>
            </div>
          ))}
        </div>
      )}

      <button
        type="button"
        className="quiet-home-primary-action"
        onClick={() => project ? onContinueProject(project) : onOpenPlan()}
      >
        {actionLabel}<ArrowRight aria-hidden="true" />
      </button>
    </section>
  );
};

export const HomeView: React.FC<HomeViewProps> = ({
  capacitySettings = cachedCapacitySettings(),
  notes,
  onContinueProject,
  onOpenPlan,
  onCreatePlan,
  onOpenReview,
  onOpenProfile,
}) => {
  const [vm, setVm] = useState<HomeViewModel | null>(null);
  const capacity = buildLearningCapacity(notes, weekStartDate(), capacitySettings);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [readAttempt, setReadAttempt] = useState(0);
  const [planGoal, setPlanGoal] = useState('');
  const [sessionNow, setSessionNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setSessionNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    (async () => {
      try {
        await refreshLearningAbility(notes).catch(() => {});
        const timeline = await loadMasteryTimeline();
        if (cancelled) return;
        setVm(buildHomeViewModel(notes, getUserProfile(), timeline));
      } catch {
        if (!cancelled) setLoadError(`${notes.some(note => note.noteType === 'project' && note.projectRole !== 'reference' && isTradingProjectLike(note, notes)) ? '训练' : '学习'}线索读取失败，请重试。`);
      }
    })();
    return () => { cancelled = true; };
  }, [notes, readAttempt]);
  const workspaceTraining = notes.some(note => note.noteType === 'project' && note.projectRole !== 'reference' && isTradingProjectLike(note, notes));

  if (!vm) return <div className="quiet-home-loading" role={loadError ? 'alert' : 'status'}>
    {loadError || (workspaceTraining ? '正在整理今天的训练线索…' : '正在整理今天的学习线索…')}
    {loadError && <button type="button" className="quiet-home-primary-action" onClick={() => setReadAttempt((attempt) => attempt + 1)}>重试读取</button>}
  </div>;
  const focusNote = vm.focusProject ? notes.find(note => note.id === vm.focusProject!.noteId) : undefined;
  const traderHome = focusNote ? isTradingProjectLike(focusNote, notes) : false;
  const homeTraining = traderHome || (!vm.focusProject && workspaceTraining);
  const pad = (value: number) => String(value).padStart(2, '0');
  const sessionDate = `${sessionNow.getFullYear()}.${pad(sessionNow.getMonth() + 1)}.${pad(sessionNow.getDate())} / ${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][sessionNow.getDay()]}`;
  const sessionTime = `${pad(sessionNow.getHours())}:${pad(sessionNow.getMinutes())}`;

  return (
    <main className="quiet-home-page">
      {loadError && <div role="alert" className="mx-auto flex max-w-3xl flex-wrap items-center justify-center gap-3 rounded-xl border border-[var(--ln-border)] bg-[var(--ln-bg-surface)] p-3 text-sm text-[var(--ln-danger)]">
        {loadError}<button type="button" className="quiet-home-review-action" onClick={() => setReadAttempt((attempt) => attempt + 1)}>重试读取</button>
      </div>}
      <div className="quiet-home-decoration quiet-home-decoration-left" aria-hidden="true" />
      <div className="quiet-home-decoration quiet-home-decoration-right" aria-hidden="true" />

      <div className="home-session-bar" aria-label={`${homeTraining ? '训练' : '学习'}会话 ${sessionDate} ${sessionTime}`}>
        <span className="home-session-id"><i aria-hidden="true" /><span>TRADERNOTE / SESSION DESK</span></span>
        <span className="home-session-date">{sessionDate}<b>{sessionTime}</b></span>
        <span className="home-session-mode">{homeTraining ? 'TRAINING' : 'LEARNING'} MODE</span>
      </div>

      <div className={`quiet-home-hero-grid${vm.focusProject ? '' : ' is-empty'}`}>
        <div className="quiet-home-hero-copy">
          <header className="quiet-home-hero">
            <span className="quiet-home-kicker">TODAY / SESSION</span>
            <h1>{homeTraining ? <>今天，只练<span className="quiet-home-nowrap">一个判读</span>。</> : <>今天，只推进<span className="quiet-home-nowrap">一个理解</span>。</>}</h1>
            <p>{homeTraining ? '把注意力放在真正重要的市场结构上，' : '把注意力放在真正重要的地方，'}<br />{homeTraining ? '让判断在长期训练中，慢慢稳定下来。' : '让知识在时间里，慢慢长成自己的样子。'}</p>
          </header>

          <section className="home-plan-composer" aria-labelledby="home-plan-composer-title">
            <label id="home-plan-composer-title" htmlFor="home-plan-goal" className="home-plan-composer-label">
              <span aria-hidden="true">&gt;_</span> 新计划
            </label>
            <input id="home-plan-goal" type="text" value={planGoal}
              aria-describedby="home-plan-composer-hint"
              placeholder={homeTraining ? '描述训练目标，例如：三个月盘前判读与复盘…' : '描述学习目标，例如：三个月 Python 全栈学习…'}
              onChange={event => setPlanGoal(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  onCreatePlan(planGoal.trim());
                }
              }} />
            <button type="button" className="home-plan-composer-submit" onClick={() => onCreatePlan(planGoal.trim())}
              aria-label="进入新计划创建" title="进入计划编辑器（Enter）">
              <ArrowRight aria-hidden="true" />
            </button>
          </section>
          <p id="home-plan-composer-hint" className="home-plan-composer-hint">
            <kbd>ENTER</kbd> 创建 · 输入内容会成为新计划的顶层标题
          </p>
        </div>

        {vm.focusProject && <ProjectFocusCard vm={vm} trading={homeTraining} onContinueProject={onContinueProject} onOpenPlan={onOpenPlan} />}
      </div>

      <section className="home-telemetry" aria-label="今日概览">
        <div className="home-telemetry-cell">
          <span>STREAK</span>
          <strong>{vm.streak}<em>天</em></strong>
        </div>
        <div className="home-telemetry-cell">
          <span>TODAY</span>
          <strong>{vm.todayMinutes}<em>/{vm.dailyGoalMinutes} 分钟</em></strong>
        </div>
        <div className="home-telemetry-cell">
          <span>MASTERED</span>
          <strong>{vm.masteredCount}<em>个概念</em></strong>
        </div>
        <div className="home-telemetry-cell">
          <span>REVIEW</span>
          <strong className={vm.reviewEchoes.length > 0 ? 'is-due' : ''}>{vm.reviewEchoes.length}<em>个待复习</em></strong>
        </div>
      </section>

      <div className="quiet-home-side-stack quiet-home-bottom-grid">
        <section className="quiet-home-capacity" aria-label={homeTraining ? '个人本周训练容量' : '个人本周学习容量'}>
          <button
            type="button"
            onClick={onOpenPlan}
            aria-label={`查看本周${homeTraining ? '训练' : '学习'}安排，已安排 ${capacity.scheduledMinutes} 分钟，个人周预算 ${capacity.budgetMinutes ?? '待确认'} 分钟${capacity.percent === null ? '' : `，已使用 ${capacity.percent}%`}`}
          >
            <span className="quiet-home-capacity-icon"><CalendarClock aria-hidden="true" /></span>
            <span className="quiet-home-capacity-copy">
              <strong>{homeTraining ? '本周训练安排' : '本周学习安排'}</strong>
              <small>{homeTraining ? '全部训练计划共享个人周预算' : '全部计划共享个人周预算'}</small>
            </span>
            <span className="quiet-home-capacity-metric">
              <strong>{capacity.scheduledMinutes} / {capacity.budgetMinutes ?? '待确认'} 分钟</strong>
              <span>
                <i aria-hidden="true"><b className={capacity.percent !== null && capacity.percent > 100 ? 'is-overload' : ''} style={{ width: `${Math.min(100, capacity.percent ?? 0)}%` }} /></i>
                <em>{capacity.percent === null ? '待确认' : `${capacity.percent}%`}</em>
              </span>
            </span>
            <ArrowRight aria-hidden="true" />
          </button>
        </section>

        <HomeReviewEchoCard vm={vm} onOpenReview={onOpenReview} />
      </div>

      <button type="button" className="quiet-home-profile-link" onClick={onOpenProfile}>
        <span className="quiet-home-profile-icon"><Network aria-hidden="true" /></span>
        <span>
          <strong>{homeTraining ? '训练画像' : '学习画像'}</strong>
          <small>{homeAbilitySummary(vm)}</small>
        </span>
        <span className="quiet-home-profile-status"><CheckCircle2 aria-hidden="true" />展开画像</span>
        <ArrowRight aria-hidden="true" />
      </button>
    </main>
  );
};
