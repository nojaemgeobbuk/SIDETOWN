'use client';

/**
 * 서버 모드 데이터 계층. 읽기는 RLS가 걸린 표 조회, 쓰기는 전부 RPC(security definer 함수).
 * 날짜 계산(미루기)은 schedule.ts 순수 함수가 하고 서버에는 바뀐 날짜만 보낸다.
 */
import { supabaseBrowser } from './supabase/client';
import { toFriend, type Friend, type Message } from './social';
import { DEFAULT_PREFS, type PlanPrefs } from './plan';
import { DEFAULT_LAYOUT, type PlaceKind, type TownLayout } from '@/town/map';
import { readPlanObject, type DraftProject } from './import-plan';
import type { Avatar, FeedItem, InboxItem, NotificationPrefs, Onboarding, ISODate, Milestone, Project, Quest, RescheduleScope, TownSummary } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export interface TownSnapshot {
  townId: string;
  townName: string;
  ownerId: string;
  towns: TownSummary[];
  me: Friend;
  friends: Friend[];
  projects: Project[];
  townProjects: Project[];
  messages: Message[];
  xp: number;
  today: ISODate;
  prefs: PlanPrefs;
  /** 공용 건물 배치 */
  layout: TownLayout;
}

/** 사용자 시간대 기준 오늘(YYYY-MM-DD) */
export function localToday(timeZone?: string): ISODate {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

/** 시각 → 이 기기 시간대의 날짜 */
export const localDate = (at: string): ISODate => new Date(at).toLocaleDateString('en-CA');

const key = () => crypto.randomUUID();

function unwrap<T>(r: { data: T; error: { message: string; code?: string } | null }): T {
  if (r.error) throw new LiveError(r.error.message, r.error.code);
  return r.data;
}

export class LiveError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

/** 서버 오류 → 사용자에게 보일 말 */
export function friendlyError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/rate limited/.test(m)) return '쪽지를 너무 빨리 보내고 있어요. 잠시 뒤에 다시 보내 주세요';
  if (/town full/.test(m)) return '마을 정원(8명)이 다 찼어요';
  if (/too many towns/.test(m)) return '마을은 10개까지 들어갈 수 있어요';
  if (/invite invalid/.test(m)) return '초대 링크가 만료됐거나 더 이상 쓸 수 없어요';
  if (/version conflict/.test(m)) return '다른 기기에서 일정이 바뀌었어요. 최신 일정으로 다시 불러왔어요';
  if (/evidence required/.test(m)) return '성과 기록을 한 줄 남겨 주세요';
  if (/open quests remain/.test(m)) return '남은 퀘스트를 먼저 끝내 주세요';
  if (/quest done/.test(m)) return '끝낸 퀘스트는 지울 수 없어요. 완료를 먼저 취소해 주세요';
  if (/completed work/.test(m)) return '완료한 일이 있는 중간 목표는 지울 수 없어요';
  if (/last milestone/.test(m)) return '중간 목표는 하나 이상 있어야 해요';
  if (/invalid dates/.test(m)) return '끝 날짜가 시작 날짜보다 빨라요';
  if (/project not editable|cannot demolish|cannot copy/.test(m)) return '지금 상태에서는 할 수 없어요';
  if (/demolition finished/.test(m)) return '철거가 이미 끝났어요';
  if (/not completed/.test(m)) return '완공한 프로젝트만 명예의 전당에 올릴 수 있어요';
  if (/projects_town_id_plot_id_key|duplicate key/.test(m)) return '그 부지는 이미 쓰고 있어요. 다른 빈 부지를 골라 주세요';
  if (/plot locked|bad plot/.test(m)) return '마을에 없는 부지예요. 새로고침해 주세요';
  if (/plot taken|duplicate key.*plot/.test(m)) return '그 부지에는 이미 건물이 있어요. 새로고침해 주세요';
  if (/cannot move/.test(m)) return '지금은 이 건물을 옮길 수 없어요';
  if (/too many drafts/.test(m)) return '쌓인 초안이 많아요. 받은함에서 안 쓸 초안을 지워 주세요';
  if (/draft closed|bad draft/.test(m)) return '이미 정리된 초안이에요. 새로 만들어 주세요';
  if (/inbox full/.test(m)) return '받은함이 가득 찼어요. 먼저 몇 개를 정리해 주세요';
  if (/Could not find the function|schema cache|does not exist/.test(m)) return '서버 업데이트가 아직 적용되지 않았어요(DB 마이그레이션 필요)';
  if (/forbidden/.test(m)) return '권한이 없어요';
  if (/not authenticated|JWT/.test(m)) return '로그인이 만료됐어요. 다시 로그인해 주세요';
  if (/Failed to fetch|NetworkError/.test(m)) return '연결이 불안정해요. 잠시 뒤에 다시 시도해 주세요';
  return '저장하지 못했어요. 잠시 뒤에 다시 시도해 주세요';
}

const opt = <T,>(v: T | null | undefined) => (v === null ? undefined : v);

function toMilestone(r: Row): Milestone {
  return {
    id: r.id, title: r.title, criteria: r.criteria, weight: r.weight, status: r.status,
    start: r.start_date, target: r.target_date, baselineStart: r.baseline_start_date, baselineTarget: r.baseline_target_date,
    pinned: r.pinned || undefined, evidence: opt(r.evidence),
  };
}

function toQuest(r: Row): Quest {
  return {
    id: r.id, milestoneId: r.milestone_id, title: r.title, estimatedMinutes: r.estimated_minutes, status: r.status,
    scheduledStart: opt(r.scheduled_start), due: opt(r.due_date), baselineDue: opt(r.baseline_due_date), pinned: r.pinned || undefined,
    note: opt(r.note),
    // 완료를 취소해도 completed_at은 남으므로 완료 상태일 때만 쓴다
    doneOn: r.status === 'done' && r.completed_at ? localDate(r.completed_at) : undefined,
  };
}

function toProject(r: Row, milestones: Milestone[], quests: Quest[]): Project {
  return {
    id: r.id, title: r.title, building: r.building, color: r.color, plotId: r.plot_id ?? '',
    definitionOfDone: r.definition_of_done, start: r.start_date, target: r.target_date, baselineTarget: r.baseline_target_date,
    status: r.status, condition: r.condition, milestones, quests,
    ownerId: r.owner_id, stage: r.stage, planVersion: r.plan_version, visibility: r.visibility,
    demolishEndsAt: opt(r.demolish_ends_at), hallAt: opt(r.hall_at), copiedFrom: opt(r.copied_from),
  };
}

function toTown(r: Row): TownSummary {
  return { id: r.id, name: r.name, members: r.members, myProjects: r.my_projects, ownerId: r.owner_id };
}

export async function loadTown(meId: string): Promise<TownSnapshot> {
  const sb = supabaseBrowser();
  const today = localToday();
  // 오늘 기준으로 내 건물 상태를 먼저 맞춘다(끝난 철거 정리·낡음 판정)
  await sb.rpc('refresh_my_conditions', { p_today: today });

  const [townsRaw, townIdRaw] = await Promise.all([sb.rpc('my_towns'), sb.rpc('my_town_id')]);
  const towns = (unwrap(townsRaw as any) as Row[]).map(toTown);
  const townId = unwrap(townIdRaw as any) as string | null;
  if (!townId) throw new LiveError('no town');

  const [town, members, profiles, projects, messages, reads, xp, lay] = await Promise.all([
    sb.from('towns').select('id, name, owner_id').eq('id', townId).maybeSingle(),
    sb.from('town_members').select('user_id, role').eq('town_id', townId),
    sb.from('profiles').select('user_id, nickname, avatar, plan_prefs'),
    sb.from('projects').select('*').eq('town_id', townId).neq('status', 'archived').order('created_at'),
    sb.from('messages').select('*').eq('town_id', townId).order('created_at', { ascending: false }).limit(300),
    sb.from('message_reads').select('message_id'),
    sb.rpc('my_xp'),
    // v1.7 마이그레이션 전이면 열이 없을 수 있다 → 처음 배치
    sb.from('towns').select('layout').eq('id', townId).maybeSingle(),
  ]);
  const t = unwrap(town as any) as Row | null;
  if (!t) throw new LiveError('no town');
  const projectRows = unwrap(projects as any) as Row[];
  const ids = projectRows.map((r) => r.id);
  // 세부 일정은 RLS가 허락한 것만 돌아온다(내 것 + 친구가 ‘세부 일정까지’ 공개한 것)
  const [milestones, quests] = ids.length
    ? await Promise.all([
        sb.from('milestones').select('*').in('project_id', ids).order('position'),
        sb.from('quests').select('*').in('project_id', ids).order('position'),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];

  const profileRows = unwrap(profiles as any) as Row[];
  const prof = new Map<string, Row>(profileRows.map((p) => [p.user_id, p]));
  const memberRows = unwrap(members as any) as Row[];
  const ms = (unwrap(milestones as any) as Row[]).map((r) => ({ projectId: r.project_id as string, m: toMilestone(r) }));
  const qs = (unwrap(quests as any) as Row[]).map((r) => ({ projectId: r.project_id as string, q: toQuest(r) }));
  const allProjects = projectRows.map((r) =>
    toProject(r, ms.filter((x) => x.projectId === r.id).map((x) => x.m), qs.filter((x) => x.projectId === r.id).map((x) => x.q)),
  );
  const readSet = new Set((unwrap(reads as any) as Row[]).map((r) => r.message_id));
  const msgs: Message[] = (unwrap(messages as any) as Row[])
    .reverse()
    .map((r) => ({
      id: r.id, from: r.sender_id, to: r.recipient_id ?? 'board', text: r.body, at: r.created_at,
      read: r.sender_id === meId || r.recipient_id === null || readSet.has(r.id), projectId: opt(r.project_id),
    }));
  const mine = prof.get(meId);
  const friend = (id: string, status?: Friend['status']) => toFriend(id, prof.get(id)?.nickname ?? '이웃', status, prof.get(id)?.avatar ?? undefined);

  return {
    townId: t.id,
    townName: t.name,
    ownerId: t.owner_id,
    towns,
    me: friend(meId, 'online'),
    friends: memberRows.filter((m) => m.user_id !== meId).map((m) => friend(m.user_id)),
    projects: allProjects.filter((p) => p.ownerId === meId),
    townProjects: allProjects.filter((p) => p.ownerId !== meId),
    messages: msgs,
    xp: (unwrap(xp as any) as number) ?? 0,
    today,
    prefs: { ...DEFAULT_PREFS, ...(mine?.plan_prefs ?? {}) },
    layout: { ...DEFAULT_LAYOUT, ...(lay.error ? {} : ((lay.data as Row | null)?.layout ?? {})) },
  };
}

/** v2.0 포켓: 받은함. 마이그레이션 전이면 빈 목록 */
export async function loadInbox(): Promise<InboxItem[]> {
  const { data, error } = await supabaseBrowser().from('inbox_items').select('id, body, source, created_at').eq('status', 'open').order('created_at', { ascending: false }).limit(300);
  if (error) return [];
  return (data as Row[]).map((r) => ({ id: r.id, body: r.body, source: r.source, at: r.created_at }));
}

export type DraftSource = 'questions' | 'upload' | 'my_ai' | 'mcp';
/** 착공을 기다리는 초안 */
export interface Draft {
  id: string;
  source: DraftSource;
  at: string;
  projects: DraftProject[];
  /** 이미 착공한 번호 → 프로젝트 id */
  accepted: Record<string, string>;
}

export async function loadDrafts(today: ISODate): Promise<Draft[]> {
  const { data, error } = await supabaseBrowser().from('project_drafts').select('id, plan, source, accepted, created_at').eq('status', 'open').order('created_at', { ascending: false });
  if (error) return [];
  return (data as Row[]).flatMap((r) => {
    // 며칠 지난 초안은 지난 날짜가 오늘 이후로 다시 맞춰진다
    const read = readPlanObject(r.plan, today);
    return read.ok ? [{ id: r.id, source: r.source, at: r.created_at, projects: read.projects, accepted: r.accepted ?? {} }] : [];
  });
}

export interface Signals {
  /** 퀘스트를 끝낸 날들 */
  activeDays: ISODate[];
  /** 마을 사람별 오늘 등불 */
  lanterns: Record<string, boolean>;
  feed: FeedItem[];
  onboarding: Onboarding | null;
  notifyPrefs: NotificationPrefs | null;
  /** 최근 사흘 안에 응원받은 프로젝트(꽃다발) */
  cheered: string[];
}
export const NO_SIGNALS: Signals = { activeDays: [], lanterns: {}, feed: [], onboarding: null, notifyPrefs: null, cheered: [] };

/** v2.0 신호. 하나가 실패해도(마이그레이션 전 등) 나머지는 보여 준다 */
export async function loadSignals(): Promise<Signals> {
  const sb = supabaseBrowser();
  const [days, lamps, feed, onb, prefs, cheers] = await Promise.all([
    sb.rpc('my_active_days'), sb.rpc('town_lanterns'), sb.rpc('town_feed', { p_limit: 30 }), sb.rpc('my_onboarding'),
    sb.from('notification_prefs').select('*').maybeSingle(),
    sb.from('cheers').select('project_id').gt('created_at', new Date(Date.now() - 3 * 86_400_000).toISOString()).limit(200),
  ]);
  const o = onb.data as Row | null;
  const p = prefs.data as Row | null;
  return {
    activeDays: (days.data as ISODate[] | null) ?? [],
    lanterns: (lamps.data as Record<string, boolean> | null) ?? {},
    feed: ((feed.data as Row[] | null) ?? []).map((r) => ({ id: r.id, kind: r.kind, userId: r.user_id, projectId: r.project_id, projectTitle: r.project_title, title: opt(r.title), at: r.at, cheered: r.cheered })),
    onboarding: o ? { startedAt: opt(o.started_at), installed: o.installed, push: o.push, project: o.project, quickAdd: o.quick_add, invite: o.invite, report: o.report, hidden: o.hidden } : null,
    notifyPrefs: p ? { morning: p.morning, morningAt: String(p.morning_at).slice(0, 5), evening: p.evening, eveningAt: String(p.evening_at).slice(0, 5), friends: p.friends, decay: p.decay, weekly: p.weekly } : null,
    cheered: [...new Set(((cheers.data as Row[] | null) ?? []).map((r) => r.project_id as string))],
  };
}

const rpc = async <T = unknown,>(fn: string, args: Record<string, unknown>): Promise<T> =>
  unwrap((await supabaseBrowser().rpc(fn, args)) as any) as T;

/** 앱의 퀘스트 패치 → DB 열 이름 */
export function questPatch(p: Partial<Quest>): Row {
  const out: Row = {};
  if ('title' in p) out.title = p.title;
  if ('estimatedMinutes' in p) out.estimated_minutes = p.estimatedMinutes;
  if ('scheduledStart' in p) out.scheduled_start = p.scheduledStart ?? null;
  if ('due' in p) out.due_date = p.due ?? null;
  if ('milestoneId' in p) out.milestone_id = p.milestoneId;
  if ('pinned' in p) out.pinned = !!p.pinned;
  if ('note' in p) out.note = p.note ?? '';
  if ('status' in p && p.status !== 'done') out.status = p.status;
  return out;
}

function milestonePatch(p: Partial<Milestone>): Row {
  const out: Row = {};
  if ('title' in p) out.title = p.title;
  if ('criteria' in p) out.criteria = p.criteria;
  if ('weight' in p) out.weight = p.weight;
  if ('start' in p) out.start_date = p.start;
  if ('target' in p) out.target_date = p.target;
  if ('pinned' in p) out.pinned = !!p.pinned;
  return out;
}

export const live = {
  /** 보낼 함에 쌓인 요청 보내기 */
  send: async (op: { fn: string; args: Record<string, unknown> }): Promise<void> => {
    await rpc(op.fn, op.args);
  },
  cheer: (projectId: string) => rpc<boolean>('cheer', { p_project: projectId }),
  savePush: (s: PushSubscriptionJSON) => rpc('save_push_subscription', { p_endpoint: s.endpoint, p_p256dh: s.keys?.p256dh, p_auth: s.keys?.auth }),
  deletePush: (endpoint: string) => rpc('delete_push_subscription', { p_endpoint: endpoint }),
  saveNotifyPrefs: (p: NotificationPrefs) =>
    rpc('save_notification_prefs', { p: { morning: p.morning, morning_at: p.morningAt, evening: p.evening, evening_at: p.eveningAt, friends: p.friends, decay: p.decay, weekly: p.weekly } }),
  markClicked: (id: string) => rpc('mark_notification_clicked', { p_id: id }),
  calendarToken: (rotate = false) => rpc<string>('calendar_token', { p_rotate: rotate }),
  logEvent: (name: string, surface: 'web' | 'pocket', props: Record<string, unknown> = {}) => rpc('log_event', { p_name: name, p_surface: surface, p_props: props }),
  startWork: (projectId: string, questId?: string) => rpc('start_work', { p_project: projectId, p_quest: questId ?? null }),
  completeMilestone: (milestoneId: string, evidence: string) =>
    rpc('complete_milestone', { p_milestone: milestoneId, p_evidence: evidence, p_key: key() }),
  setPaused: (projectId: string, paused: boolean, today: ISODate) =>
    rpc('set_paused', { p_project: projectId, p_paused: paused, p_today: today }),
  sendMessage: (to: string | null, body: string, projectId?: string) =>
    rpc<string>('send_message', { p_to: to, p_body: body, p_project: projectId ?? null }),
  markRead: (from: string) => rpc('mark_read', { p_from: from }),
  createInvite: () => rpc<string>('create_invite', {}),

  // 편집
  updateProject: (projectId: string, p: Partial<Pick<Project, 'title' | 'definitionOfDone' | 'color' | 'visibility'>>) =>
    rpc('update_project', {
      p_project: projectId,
      p: {
        ...('title' in p ? { title: p.title } : {}),
        ...('definitionOfDone' in p ? { definition_of_done: p.definitionOfDone } : {}),
        ...('color' in p ? { color: p.color } : {}),
        ...('visibility' in p ? { visibility: p.visibility } : {}),
      },
    }),
  addMilestone: (projectId: string, m: Pick<Milestone, 'title' | 'criteria' | 'weight' | 'start' | 'target'>) =>
    rpc<string>('add_milestone', { p_project: projectId, p: milestonePatch(m) }),
  updateMilestone: (milestoneId: string, patch: Partial<Milestone>) => rpc('update_milestone', { p_milestone: milestoneId, p: milestonePatch(patch) }),
  deleteMilestone: (milestoneId: string) => rpc('delete_milestone', { p_milestone: milestoneId }),
  addQuest: (milestoneId: string, q: Partial<Quest>) => rpc<string>('add_quest', { p_milestone: milestoneId, p: questPatch(q) }),
  updateQuest: (questId: string, patch: Partial<Quest>) => rpc('update_quest', { p_quest: questId, p: questPatch(patch) }),
  deleteQuest: (questId: string) => rpc('delete_quest', { p_quest: questId }),

  // 철거·명예의 전당·복사
  startDemolition: (projectId: string) => rpc<string>('start_demolition', { p_project: projectId }),
  cancelDemolition: (projectId: string) => rpc<string>('cancel_demolition', { p_project: projectId }),
  moveToHall: (projectId: string) => rpc('move_to_hall', { p_project: projectId }),
  copyProject: (projectId: string, townId: string, plotId: string) =>
    rpc<string>('copy_project', { p_project: projectId, p_town: townId, p_plot: plotId }),
  /** 다른 마을에서 쓰고 있는 부지(내가 볼 수 있는 범위) */
  usedPlots: async (townId: string): Promise<{ used: string[]; layout: TownLayout }> => {
    const sb = supabaseBrowser();
    const [r, l] = await Promise.all([
      sb.from('projects').select('plot_id').eq('town_id', townId).not('plot_id', 'is', null),
      sb.from('towns').select('layout').eq('id', townId).maybeSingle(),
    ]);
    return { used: (unwrap(r as any) as Row[]).map((x) => x.plot_id), layout: { ...DEFAULT_LAYOUT, ...(l.error ? {} : ((l.data as Row | null)?.layout ?? {})) } };
  },

  // 건물 옮기기
  moveProject: (projectId: string, plotId: string) => rpc('move_project', { p_project: projectId, p_plot: plotId }),
  movePlace: (townId: string, place: PlaceKind, plotId: string) => rpc('move_place', { p_town: townId, p_place: place, p_plot: plotId }),

  // 여러 마을
  switchTown: (townId: string) => rpc('switch_town', { p_town: townId }),
  createTown: (name: string) => rpc<string>('create_town', { p_name: name, p_nickname: '' }),

  // 프로필
  saveAvatar: (a: Avatar) => rpc('save_avatar', { p: a }),
  savePrefs: (p: PlanPrefs) => rpc('save_plan_prefs', { p_weekday: p.weekday, p_weekend: p.weekend }),

  createProject: (p: Project) =>
    rpc<string>('create_project', {
      p: {
        ...projectPayload(p),
        first_quest: p.quests[0]
          ? { title: p.quests[0].title, estimated_minutes: p.quests[0].estimatedMinutes, due_date: p.quests[0].due ?? null }
          : undefined,
      },
    }),

  saveDraft: (plan: unknown, source: DraftSource) => rpc<string>('save_draft', { p_plan: plan, p_source: source }),
  discardDraft: (id: string) => rpc('discard_draft', { p_draft: id }),
  acceptDraft: (id: string, index: number, p: Project) =>
    rpc<string>('accept_draft', {
      p_draft: id,
      p_index: index,
      p: {
        ...projectPayload(p),
        quests: p.quests.map((q) => ({ title: q.title, estimated_minutes: q.estimatedMinutes, milestone: p.milestones.findIndex((m) => m.id === q.milestoneId), scheduled_start: q.scheduledStart ?? null, due_date: q.due ?? null })),
      },
    }),

  /** 미루기 결과(after)와 원래 계획(before)의 차이만 보낸다 */
  applySchedule: (before: Project, after: Project, scope: RescheduleScope, days: number, today: ISODate) =>
    rpc('apply_schedule', {
      p_project: before.id,
      p_version: before.planVersion ?? 1,
      p_scope: scope,
      p_days: days,
      p_today: today,
      p_changes: scheduleDiff(before, after),
    }),
};

function projectPayload(p: Project): Row {
  return {
    title: p.title, building: p.building, color: p.color, definition_of_done: p.definitionOfDone, plot_id: p.plotId,
    start_date: p.start, target_date: p.target, visibility: p.visibility ?? 'town',
    milestones: p.milestones.map((m) => ({ title: m.title, criteria: m.criteria, weight: m.weight, start_date: m.start, target_date: m.target })),
  };
}

export function scheduleDiff(before: Project, after: Project) {
  const changes: { target_date?: string; milestones: Row[]; quests: Row[] } = { milestones: [], quests: [] };
  if (after.target !== before.target) changes.target_date = after.target;
  for (const m of after.milestones) {
    const o = before.milestones.find((x) => x.id === m.id);
    if (o && (o.start !== m.start || o.target !== m.target)) changes.milestones.push({ id: m.id, start_date: m.start, target_date: m.target });
  }
  for (const q of after.quests) {
    const o = before.quests.find((x) => x.id === q.id);
    if (o && (o.scheduledStart !== q.scheduledStart || o.due !== q.due))
      changes.quests.push({ id: q.id, scheduled_start: q.scheduledStart ?? null, due_date: q.due ?? null });
  }
  return changes;
}
