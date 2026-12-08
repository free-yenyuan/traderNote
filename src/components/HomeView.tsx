import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  CalendarClock,
  CircleGauge,
  Network,
  Plus,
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
  const status = !project ? '未开始' : progress >= 100 ? '已完成' : '进行中';
  const statusLive = status === '进行中';
  const homeTodos = vm.todos ?? [];

  return (
    <section className="quiet-home-project-card home-focus-card" aria-labelledby="quiet-home-project-title">
      <div className="home-card-top">
        <span className="home-card-label">
          <BookOpenText aria-hidden="true" />{trading ? '今日训练' : '今日项目'}
        </span>
        <span className={`home-status${statusLive ? ' is-active' : ''}${status === '已完成' ? ' is-closed' : ''}`}>
          <i aria-hidden="true" />{status}
        </span>
      </div>

      <h2 id="quiet-home-project-title">{project?.title || (trading ? '还没有训练项目' : '还没有学习项目')}</h2>
      <p className="home-next">
        {project?.nextTask
          ? project.nextTask
          : project?.totalTasks && project.completedTasks === project.totalTasks
            ? (trading ? '训练任务已经完成，可以回看记录或开始新的训练。' : '计划任务已经完成，可以回看笔记或开始新的项目。')
            : project
              ? (trading ? '当前没有可开始的训练任务，可在训练计划中查看和安排。' : '当前没有可开始的学习任务，可在计划中查看和安排。')
              : (trading ? '创建一个训练项目，让目标、资料和复盘围绕同一条主线生长。' : '创建一个项目，让目标、资料和复盘围绕同一条主线生长。')}
      </p>

      <div className="home-progress-block">
        <div className="home-progress-head">
          <span>{trading ? '训练完成度' : '项目完成度'}</span>
          <strong>{progress}%</strong>
        </div>
        <span
          className="home-progress-track"
          role="progressbar"
          aria-label={`${trading ? '训练' : '项目'}完成度`}
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <i style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
        </span>
        <div className="home-progress-meta">
          <span><CircleGauge aria-hidden="true" />{project?.totalTasks ? `${project.completedTasks} / ${project.totalTasks} 项完成` : (trading ? '尚无训练进度' : '尚无任务进度')}</span>
          {project?.nearestDueDate && <span><CalendarClock aria-hidden="true" />{formatDueDate(project.nearestDueDate)}</span>}
        </div>
      </div>

      {homeTodos.length > 0 && (
        <div className="home-queue">
          <div className="home-queue-head">
            <span>今日队列</span>
            <em>{homeTodos.length} 项</em>
          </div>
          {homeTodos.slice(0, 3).map(todo => (
            <div className="home-task" key={`${todo.noteId}-${todo.taskId}-${todo.date}`}>
              <i className={`home-task-dot is-${todo.priority}`} aria-hidden="true" />
              <span>{todo.text}</span>
              <em>{todo.priority === 'high' ? '高' : todo.priority === 'medium' ? '中' : '低'}</em>
            </div>
          ))}
        </div>
      )}

      <div className="home-focus-footer">
        <button
          type="button"
          className="home-primary"
          onClick={() => project ? onContinueProject(project) : onOpenPlan()}
        >
          {actionLabel}<ArrowRight aria-hidden="true" />
        </button>
      </div>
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

  if (!vm) return <div className="quiet-home-page quiet-home-loading" role={loadError ? 'alert' : 'status'}>
    <i aria-hidden="true" />
    <span>{loadError || (workspaceTraining ? '正在整理今天的训练线索…' : '正在整理今天的学习线索…')}</span>
    {loadError && <button type="button" className="home-primary" onClick={() => setReadAttempt((attempt) => attempt + 1)}>重试读取</button>}
  </div>;
  const focusNote = vm.focusProject ? notes.find(note => note.id === vm.focusProject!.noteId) : undefined;
  const traderHome = focusNote ? isTradingProjectLike(focusNote, notes) : false;
  const homeTraining = traderHome || (!vm.focusProject && workspaceTraining);
  const pad = (value: number) => String(value).padStart(2, '0');
  const sessionDate = `${sessionNow.getMonth() + 1}月${sessionNow.getDate()}日 · 周${['日', '一', '二', '三', '四', '五', '六'][sessionNow.getDay()]}`;
  const sessionTime = `${pad(sessionNow.getHours())}:${pad(sessionNow.getMinutes())}`;

  return (
    <main className="quiet-home-page">
      <div className="home-shell">
        {loadError && <div role="alert" className="home-alert">
          <span>{loadError}</span>
          <button type="button" onClick={() => setReadAttempt((attempt) => attempt + 1)}>重试读取</button>
        </div>}

        <header className="home-head">
          <div className="home-head-copy">
            <p className="home-date">{sessionDate}</p>
            <h1>{homeTraining ? <>今天，只练<span className="home-nowrap">一个判读</span>。</> : <>今天，只推进<span className="home-nowrap">一个理解</span>。</>}</h1>
            <p className="home-sub">{homeTraining ? '把注意力放在真正重要的市场结构上，让判断在长期训练中稳定下来。' : '把注意力放在真正重要的地方，让知识在时间里慢慢长成自己的样子。'}</p>
          </div>
          <div className="home-head-meta">
            <span className="home-clock">{sessionTime}</span>
            <span className="home-mode"><i aria-hidden="true" />{homeTraining ? '训练模式' : '学习模式'}</span>
          </div>
        </header>

        <section className="home-capture" aria-labelledby="home-plan-composer-title">
          <span className="home-capture-icon"><Plus aria-hidden="true" /></span>
          <label id="home-plan-composer-title" htmlFor="home-plan-goal" className="home-sr-only">新计划</label>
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
          <kbd className="home-capture-kbd">Enter</kbd>
          <button type="button" className="home-capture-submit" onClick={() => onCreatePlan(planGoal.trim())}
            aria-label="创建新计划" title="创建新计划（Enter）">
            创建计划<ArrowRight aria-hidden="true" />
          </button>
          <p id="home-plan-composer-hint" className="home-sr-only">按 Enter 创建计划，输入内容会成为新计划的顶层标题。</p>
        </section>

        <div className="home-grid">
          <ProjectFocusCard vm={vm} trading={homeTraining} onContinueProject={onContinueProject} onOpenPlan={onOpenPlan} />

          <aside className="home-rail">
            <section className="home-overview" aria-label="今日概览">
              <div className="home-card-head">
                <h2>今日概览</h2>
              </div>
              <div className="home-stats">
                <div className="home-stat">
                  <span>连续学习</span>
                  <strong>{vm.streak}<em>天</em></strong>
                </div>
                <div className="home-stat">
                  <span>今日专注</span>
                  <strong>{vm.todayMinutes}<em>/{vm.dailyGoalMinutes} 分钟</em></strong>
                </div>
                <div className="home-stat">
                  <span>已掌握</span>
                  <strong>{vm.masteredCount}<em>个概念</em></strong>
                </div>
                <div className="home-stat">
                  <span>待复习</span>
                  <strong className={vm.reviewEchoes.length > 0 ? 'is-due' : ''}>{vm.reviewEchoes.length}<em>个</em></strong>
                </div>
              </div>
              <button
                type="button"
                className="home-weekly"
                onClick={onOpenPlan}
                aria-label={`查看本周${homeTraining ? '训练' : '学习'}安排，已安排 ${capacity.scheduledMinutes} 分钟，个人周预算 ${capacity.budgetMinutes ?? '待确认'} 分钟${capacity.percent === null ? '' : `，已使用 ${capacity.percent}%`}`}
              >
                <span className="home-weekly-copy">
                  <strong>本周安排</strong>
                  <small>{capacity.scheduledMinutes} / {capacity.budgetMinutes ?? '待确认'} 分钟</small>
                </span>
                <span className="home-weekly-bar"><i className={capacity.percent !== null && capacity.percent > 100 ? 'is-overload' : ''} style={{ width: `${Math.min(100, capacity.percent ?? 0)}%` }} /></span>
                <span className="home-weekly-value">{capacity.percent === null ? '待确认' : `${capacity.percent}%`}</span>
                <ArrowRight aria-hidden="true" />
              </button>
            </section>

            <HomeReviewEchoCard vm={vm} onOpenReview={onOpenReview} />
          </aside>
        </div>

        <button type="button" className="home-profile" onClick={onOpenProfile}>
          <span className="home-profile-icon"><Network aria-hidden="true" /></span>
          <span className="home-profile-copy">
            <strong>{homeTraining ? '训练画像' : '学习画像'}</strong>
            <small>{homeAbilitySummary(vm)}</small>
          </span>
          <span className="home-profile-action">展开画像</span>
          <ArrowRight aria-hidden="true" />
        </button>
      </div>
    </main>
  );
};
