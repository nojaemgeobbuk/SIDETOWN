/**
 * 포켓(모바일) 계산 — 오늘 목록, 하루 막대, 등불(연속 기록), 주간 리포트. 순수 함수.
 */
import { weekDays } from './plan';
import { addDays, daysBetween } from './schedule';
import type { ISODate, Milestone, Project, Quest } from './types';

export interface TodayRef {
  project: Project;
  quest: Quest;
  /** 마감·하는 날이 지난 일수(0이면 오늘) */
  lateDays: number;
}

export interface TodayView {
  todo: TodayRef[];
  done: TodayRef[];
  /** 오늘 할 일이 비었을 때 권하는 다음 퀘스트(프로젝트마다 하나) */
  suggestions: TodayRef[];
}

const open = (p: Project) => p.status === 'active' && !p.hallAt;

/** 오늘 볼 것: 진행 중이거나, 하는 날·마감이 오늘까지인 퀘스트 */
export function todayView(projects: Project[], today: ISODate): TodayView {
  const todo: TodayRef[] = [];
  const done: TodayRef[] = [];
  const suggestions: TodayRef[] = [];
  for (const project of projects) {
    for (const quest of project.quests) {
      if (quest.status === 'done') {
        if (quest.doneOn === today) done.push({ project, quest, lateDays: 0 });
        continue;
      }
      if (!open(project)) continue;
      const due = quest.due && quest.due <= today ? quest.due : undefined;
      const sched = quest.scheduledStart && quest.scheduledStart <= today ? quest.scheduledStart : undefined;
      if (quest.status !== 'doing' && !due && !sched) continue;
      todo.push({ project, quest, lateDays: due ? daysBetween(due, today) : 0 });
    }
    if (open(project) && !todo.some((t) => t.project.id === project.id)) {
      const next = nextQuest(project);
      if (next) suggestions.push({ project, quest: next, lateDays: 0 });
    }
  }
  todo.sort((a, b) => Number(b.quest.status === 'doing') - Number(a.quest.status === 'doing') || b.lateDays - a.lateDays || a.quest.estimatedMinutes - b.quest.estimatedMinutes);
  return { todo, done, suggestions };
}

/** 지금 중간 목표에서 다음에 할 퀘스트 */
export function nextQuest(p: Project): Quest | undefined {
  const order = new Map(p.milestones.map((m, i) => [m.id, i]));
  return p.quests
    .filter((q) => q.status !== 'done')
    .sort((a, b) => (order.get(a.milestoneId) ?? 99) - (order.get(b.milestoneId) ?? 99) || (a.scheduledStart ?? a.due ?? '9999').localeCompare(b.scheduledStart ?? b.due ?? '9999'))[0];
}

/** 빠른 추가가 들어갈 중간 목표(서버 quick_add와 같은 규칙) */
export function openMilestone(p: Project): Milestone | undefined {
  return p.milestones.find((m) => m.status === 'active') ?? p.milestones.find((m) => m.status !== 'completed');
}

export interface Streak {
  /** 지금 이어지는 기록: 퀘스트를 끝낸 날 수 */
  current: number;
  best: number;
  todayLit: boolean;
  /** 이번 주 쉬는 날을 이미 썼는가 */
  restUsed: boolean;
}

const mondayOf = (d: ISODate) => weekDays(d)[0];

/**
 * 마을 등불. 하루에 퀘스트 1개면 그날 불이 켜진다. 월~일 한 주에 하루는 비어도 끊기지 않는다.
 * 숫자는 ‘불이 켜진 날’만 센다(쉬는 날은 이어 주기만 하고 세지 않는다).
 */
export function streak(days: ISODate[], today: ISODate): Streak {
  const lit = [...new Set(days)].filter((d) => d <= today).sort();
  const set = new Set(lit);
  let run = 0;
  let best = 0;
  let rests = new Set<string>();
  let prev: ISODate | null = null;
  const bridge = (from: ISODate, to: ISODate): boolean => {
    for (let d = addDays(from, 1); d < to; d = addDays(d, 1)) {
      const w = mondayOf(d);
      if (rests.has(w)) return false;
      rests.add(w);
    }
    return true;
  };
  for (const d of lit) {
    if (prev && bridge(prev, d)) run++;
    else {
      run = 1;
      rests = new Set();
    }
    best = Math.max(best, run);
    prev = d;
  }
  // 마지막 기록부터 어제까지 비어 있는 날도 쉬는 날로 이어지는지 본다(오늘은 아직 끝나지 않았다)
  const alive = !!prev && bridge(prev, today);
  return { current: alive ? run : 0, best, todayLit: set.has(today), restUsed: alive && rests.has(mondayOf(today)) };
}

/** 오늘까지 최근 n일의 등불 */
export function lastDays(days: ISODate[], today: ISODate, n = 7) {
  const set = new Set(days);
  return Array.from({ length: n }, (_, i) => addDays(today, i - n + 1)).map((date) => ({ date, lit: set.has(date) }));
}

export interface WeeklyReport {
  from: ISODate;
  to: ISODate;
  done: { project: Project; quest: Quest }[];
  doneMinutes: number;
  overdue: { project: Project; quest: Quest }[];
  /** 다음 주에 할 것: 날짜가 다음 주인 것 → 모자라면 프로젝트마다 다음 퀘스트 */
  next: { project: Project; quest: Quest }[];
}

export function weeklyReport(projects: Project[], today: ISODate): WeeklyReport {
  const week = weekDays(today);
  const [from, to] = [week[0], week[6]];
  const all = projects.flatMap((project) => project.quests.map((quest) => ({ project, quest })));
  const done = all.filter(({ quest: q }) => q.status === 'done' && !!q.doneOn && q.doneOn >= from && q.doneOn <= to);
  const left = all.filter(({ project: p, quest: q }) => open(p) && q.status !== 'done');
  const overdue = left.filter(({ quest: q }) => q.due && q.due < today);
  const nextFrom = addDays(to, 1);
  const nextTo = addDays(to, 7);
  const next = left.filter(({ quest: q }) => {
    const d = q.scheduledStart ?? q.due;
    return !!d && d >= nextFrom && d <= nextTo;
  });
  for (const p of projects) {
    if (!open(p) || next.some((n) => n.project.id === p.id)) continue;
    const q = nextQuest(p);
    if (q && !overdue.some((o) => o.quest.id === q.id)) next.push({ project: p, quest: q });
  }
  return { from, to, done, doneMinutes: done.reduce((s, x) => s + x.quest.estimatedMinutes, 0), overdue, next };
}
