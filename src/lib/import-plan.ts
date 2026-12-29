/**
 * 가져오기 초안(sidetown-plan/1). 질문 3개·내 AI·자료 올리기·MCP가 모두 이 형식 하나로 들어온다(기획서 v2.0 해결책 2).
 * AI 출력은 믿지 않는다: 고칠 수 있는 것(날짜 모양·빈 칸·순서·이상한 분량)은 고치고 무엇을 고쳤는지 남기며,
 * 못 고치면 ‘AI에게 다시 보낼 문장’을 만든다. 추정한 값에는 guessed를 붙여 검토 화면이 그곳만 도드라지게 한다.
 */
import { z } from 'zod';
import { addDays, daysBetween } from './schedule';
import { BUILDING_INFO, TEMPLATES } from './templates';
import type { BuildingType, ISODate, Milestone, Project, Quest } from './types';

export const PLAN_FORMAT = 'sidetown-plan/1';
export const MAX_PROJECTS = 5;
const MAX_MILESTONES = 12;
const MAX_QUESTS = 60;

export interface DraftMilestone {
  title: string;
  criteria: string;
  target: ISODate;
  weight: number;
  guessed: boolean;
}
export interface DraftQuest {
  title: string;
  minutes: number;
  milestone: number;
  start?: ISODate;
  due?: ISODate;
  guessed: boolean;
}
export interface DraftProject {
  title: string;
  building: BuildingType;
  buildingGuessed: boolean;
  goal: string;
  start: ISODate;
  target: ISODate;
  targetGuessed: boolean;
  weeklyHours?: number;
  milestones: DraftMilestone[];
  quests: DraftQuest[];
  evidence: string[];
}
export type ReadResult =
  | { ok: true; projects: DraftProject[]; fixes: string[] }
  | { ok: false; problems: string[]; resend: string };

// ───────── 글 속에서 JSON 찾기 ─────────

function balanced(text: string, from: number): string | null {
  let depth = 0;
  let str = false;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (str) {
      if (c === '\\') i++;
      else if (c === '"') str = false;
    } else if (c === '"') str = true;
    else if (c === '{' || c === '[') depth++;
    else if ((c === '}' || c === ']') && --depth === 0) return text.slice(from, i + 1);
  }
  return null;
}

function parseLoose(s: string): unknown {
  const tries = [
    (x: string) => x,
    (x: string) => x.replace(/,\s*([}\]])/g, '$1'),
    // 메신저·문서를 거치며 둥근 따옴표로 바뀐 경우
    (x: string) => x.replace(/[“”„]/g, '"').replace(/ /g, ' ').replace(/,\s*([}\]])/g, '$1'),
  ];
  for (const f of tries) {
    try {
      return JSON.parse(f(s));
    } catch {
      /* 다음 방법 */
    }
  }
  return undefined;
}

const looksLikePlan = (v: unknown): boolean => {
  if (!v || typeof v !== 'object') return false;
  if (Array.isArray(v)) return v.length > 0 && v.every((x) => !!x && typeof x === 'object' && 'title' in x);
  return 'projects' in v || ('title' in v && 'milestones' in v);
};

/** 앞뒤 잡담·코드 블록 표시를 걷어내고 계획 JSON만 꺼낸다 */
export function extractJson(text: string): unknown {
  const src = text.replace(/[“”„]/g, '"');
  for (const t of [text, src]) {
    for (let i = t.search(/[{[]/); i >= 0 && i < t.length; ) {
      const body = balanced(t, i);
      const v = body ? parseLoose(body) : undefined;
      if (looksLikePlan(v)) return v;
      const next = t.slice(i + 1).search(/[{[]/);
      if (next < 0) break;
      i += 1 + next;
    }
  }
  return undefined;
}

/** /import# 뒤의 내용 → 글. 퍼센트 인코딩·base64url·날것 모두 받는다 */
export function decodeHash(hash: string): string {
  const raw = hash.replace(/^#/, '').replace(/^plan=/, '');
  if (!raw) return '';
  let s = raw;
  try {
    s = decodeURIComponent(raw);
  } catch {
    /* 인코딩이 깨졌으면 있는 그대로 */
  }
  if (!/[{[]/.test(s) && /^[\w-]+=*$/.test(raw)) {
    try {
      const bin = atob(raw.replace(/-/g, '+').replace(/_/g, '/'));
      return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    } catch {
      /* base64가 아니다 */
    }
  }
  return s;
}

// ───────── 값 고치기 ─────────

const iso = (y: number, m: number, d: number): ISODate | null => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};

export function readDate(v: unknown, today: ISODate): ISODate | null {
  if (typeof v !== 'string') return null;
  const full = v.match(/(20\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/);
  if (full) return iso(+full[1], +full[2], +full[3]);
  const md = v.match(/^\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?\s*$/);
  if (!md) return null;
  const y = Number(today.slice(0, 4));
  const a = iso(y, +md[1], +md[2]);
  return a && a >= today ? a : iso(y + 1, +md[1], +md[2]);
}

const KIND: [BuildingType, RegExp][] = [
  ['bookstore', /publish|book|writ|essay|blog|news|출판|책|에세이|글쓰기|소설|원고|블로그|뉴스레터|웹툰|잡지/i],
  ['lab', /cert|study|exam|learn|lang|자격|시험|기사|토익|토플|오픽|공부|어학|학습|필기|실기|강의/i],
  ['workshop', /app|web|dev|game|hard|product|software|앱|웹|개발|게임|서비스|사이트|제작|메이커|쇼핑몰/i],
];
export function guessBuilding(...texts: (string | undefined)[]): BuildingType | null {
  for (const t of texts) {
    if (!t) continue;
    if (t in BUILDING_INFO) return t as BuildingType;
    const hit = KIND.find(([, re]) => re.test(t));
    if (hit) return hit[0];
  }
  return null;
}

const text = (max: number) => z.preprocess((v) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, max) : ''), z.string());
const num = z.preprocess((v) => {
  const n = typeof v === 'string' ? Number(v.match(/\d+(\.\d+)?/)?.[0]) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : undefined;
}, z.number().optional());
const list = <T extends z.ZodType>(item: T) => z.preprocess((v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []), z.array(item));
const flag = z.preprocess((v) => v === true || v === 'true', z.boolean());

/** AI가 빼먹은 칸을 undefined로 채운다(zod 4는 없는 키를 오류로 본다) */
const loose = <S extends z.ZodRawShape>(shape: S) =>
  z.preprocess((v) => ({ ...Object.fromEntries(Object.keys(shape).map((k) => [k, undefined])), ...(v && typeof v === 'object' ? v : {}) }), z.object(shape));

const RawPlan = loose({
  title: text(60),
  category: text(40),
  building: text(20),
  goal: text(200),
  start_date: z.unknown(),
  target_date: z.unknown(),
  target_guessed: flag,
  building_guessed: flag,
  weekly_hours: num,
  milestones: list(loose({ title: text(80), criteria: text(200), target_date: z.unknown(), weight: num, guessed: flag })),
  quests: list(loose({ title: text(80), minutes: num, milestone: num, scheduled_start: z.unknown(), due_date: z.unknown(), guessed: flag })),
  evidence: z.preprocess((v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []), z.array(text(200))),
});

function readProject(raw: unknown, no: number, many: boolean, today: ISODate, fixes: string[], problems: string[]): DraftProject | null {
  const parsed = RawPlan.safeParse(raw);
  const at = many ? `프로젝트 ${no + 1}` : '프로젝트';
  if (!parsed.success) {
    problems.push(`${at}의 형식을 읽지 못했어요`);
    return null;
  }
  const r = parsed.data;
  if (!r.title) problems.push(`${at}의 이름(title)이 비었어요`);
  const named = r.milestones.filter((m) => m.title);
  if (!named.length) problems.push(`${at}에 중간 목표(milestones)가 없어요. 3~6개로 나눠 주세요`);
  if (!r.title || !named.length) return null;
  const tag = many ? `‘${r.title}’ ` : '';

  const wanted = r.building || r.category;
  const building = guessBuilding(wanted) ?? guessBuilding(r.title, r.goal) ?? 'workshop';

  let start = readDate(r.start_date, today) ?? today;
  if (start < today) {
    start = today;
    fixes.push(`${tag}시작일이 지나 있어 오늘로 바꿨어요`);
  }

  let ms = named.slice(0, MAX_MILESTONES).map((m, i) => ({ ...m, i, date: readDate(m.target_date, today) }));
  if (named.length > MAX_MILESTONES) fixes.push(`${tag}중간 목표가 많아 앞의 ${MAX_MILESTONES}개만 담았어요`);
  // 날짜가 모두 있으면 날짜순으로(퀘스트가 가리키는 번호는 아래에서 따라 옮긴다)
  if (ms.every((m) => m.date)) {
    const sorted = [...ms].sort((a, b) => a.date!.localeCompare(b.date!) || a.i - b.i);
    if (sorted.some((m, k) => m !== ms[k])) fixes.push(`${tag}중간 목표를 날짜순으로 정리했어요`);
    ms = sorted;
  }

  const last = ms.map((m) => m.date).filter((d): d is string => !!d).sort().at(-1);
  let target = readDate(r.target_date, today);
  let targetGuessed = r.target_guessed;
  if (!target || target <= start) {
    if (target) fixes.push(`${tag}목표일이 시작일보다 빨라 다시 잡았어요`);
    target = last && last > start ? last : addDays(start, 90);
    targetGuessed = true;
  }
  if (last && last > target) {
    target = last;
    fixes.push(`${tag}마지막 중간 목표에 맞춰 목표일을 늦췄어요`);
  }

  // 빈 날짜·지난 날짜·뒤바뀐 날짜는 앞뒤의 확실한 날짜 사이를 고르게 나눠 채운다
  const dates: (ISODate | null)[] = [];
  let floor = start;
  for (const m of ms) {
    const ok = m.date && m.date >= floor ? m.date : null;
    dates.push(ok);
    if (ok) floor = ok;
  }
  let filled = 0;
  const milestones: DraftMilestone[] = ms.map((m, k) => {
    let date = dates[k];
    let guessed = m.guessed;
    if (!date) {
      const nextAt = dates.findIndex((d, j) => j > k && d);
      const end = nextAt >= 0 ? dates[nextAt]! : target!;
      const steps = (nextAt >= 0 ? nextAt : ms.length - 1) - k + 1;
      const from = k ? dates[k - 1]! : start;
      date = addDays(from, Math.max(0, Math.round(daysBetween(from, end) / steps)));
      dates[k] = date;
      guessed = true;
      filled++;
    }
    return { title: m.title, criteria: m.criteria, target: date, weight: Math.min(10, Math.max(1, Math.round(m.weight ?? 1))), guessed };
  });
  if (filled) fixes.push(`${tag}중간 목표 ${filled}개의 마감일을 비율대로 채웠어요`);

  const place = new Map(ms.map((m, k) => [m.i, k]));
  // 이름이 빈 중간 목표를 뺐다면 번호가 밀리므로 원래 번호를 다시 찾는다
  const origin = new Map(r.milestones.map((m, i) => [i, named.indexOf(m)]));
  let odd = 0;
  const quests: DraftQuest[] = r.quests
    .filter((q) => q.title)
    .slice(0, MAX_QUESTS)
    .map((q) => {
      const milestone = place.get(origin.get(Math.round(q.milestone ?? 0)) ?? 0) ?? 0;
      let minutes = Math.round(q.minutes ?? 30);
      let guessed = q.guessed || q.minutes === undefined;
      // 하루에 끝낼 수 없는 분량은 막지 않고 표시만 한다
      if (minutes < 5 || minutes > 240) {
        odd++;
        guessed = true;
        minutes = Math.min(600, Math.max(5, minutes));
      }
      const clamp = (v: unknown) => {
        const d = readDate(v, today);
        return d ? (d < start ? start : d > target! ? target! : d) : undefined;
      };
      const due = clamp(q.due_date);
      const begin = clamp(q.scheduled_start);
      return { title: q.title, minutes, milestone, due, start: begin && due && begin > due ? due : begin, guessed };
    });
  if (odd) fixes.push(`${tag}퀘스트 ${odd}개의 분량이 이상해요. 확인해 주세요`);

  return {
    title: r.title, building, buildingGuessed: r.building_guessed || !guessBuilding(wanted), goal: r.goal, start, target, targetGuessed,
    weeklyHours: r.weekly_hours && r.weekly_hours > 0 ? Math.min(80, r.weekly_hours) : undefined,
    milestones, quests, evidence: r.evidence.filter(Boolean).slice(0, 10),
  };
}

export function resendPrompt(problems: string[]): string {
  return [`SideTown에 넣으려는데 아래를 고쳐야 해요.`, ...problems.map((p) => `- ${p}`), `고친 전체 계획을 "format": "${PLAN_FORMAT}" 형식의 JSON 코드 블록 하나로 다시 보내 줘.`].join('\n');
}

const fail = (problems: string[]): ReadResult => ({ ok: false, problems, resend: resendPrompt(problems) });

export function readPlanObject(v: unknown, today: ISODate): ReadResult {
  const o = v as { projects?: unknown };
  const rows = Array.isArray(v) ? v : Array.isArray(o?.projects) ? o.projects : [v];
  if (!rows.length) return fail(['프로젝트(projects)가 비어 있어요']);
  const fixes: string[] = [];
  const problems: string[] = [];
  if (rows.length > MAX_PROJECTS) fixes.push(`프로젝트가 많아 앞의 ${MAX_PROJECTS}개만 담았어요`);
  const use = rows.slice(0, MAX_PROJECTS);
  const projects = use.map((r, i) => readProject(r, i, use.length > 1, today, fixes, problems));
  return problems.length ? fail(problems) : { ok: true, projects: projects as DraftProject[], fixes };
}

/** 붙여넣은 글(앞뒤 잡담 포함) → 초안 */
export function readPlanText(input: string, today: ISODate): ReadResult {
  if (!input.trim()) return fail(['내용이 비어 있어요']);
  const v = extractJson(input);
  if (v === undefined) return fail([/"projects"|sidetown-plan/.test(input) ? 'JSON이 중간에 끊겼거나 괄호·따옴표가 맞지 않아요' : `"${PLAN_FORMAT}" 형식의 JSON 코드 블록이 없어요`]);
  return readPlanObject(v, today);
}

/** 저장용: 다시 읽으면 같은 초안이 나온다 */
export function toPlanJson(projects: DraftProject[]) {
  return {
    format: PLAN_FORMAT,
    projects: projects.map((p) => ({
      title: p.title, building: p.building, building_guessed: p.buildingGuessed, goal: p.goal, start_date: p.start, target_date: p.target, target_guessed: p.targetGuessed,
      ...(p.weeklyHours ? { weekly_hours: p.weeklyHours } : {}),
      milestones: p.milestones.map((m) => ({ title: m.title, criteria: m.criteria, target_date: m.target, weight: m.weight, guessed: m.guessed })),
      quests: p.quests.map((q) => ({ title: q.title, minutes: q.minutes, milestone: q.milestone, scheduled_start: q.start ?? null, due_date: q.due ?? null, guessed: q.guessed })),
      evidence: p.evidence,
    })),
  };
}

// ───────── 검토 화면에서 고치기 ─────────

/** 기간을 늘리거나 줄이면 중간 목표·퀘스트 날짜가 비율대로 따라온다 */
export function rescale(p: DraftProject, start: ISODate, target: ISODate): DraftProject {
  if (target <= start) return p;
  const before = Math.max(1, daysBetween(p.start, p.target));
  const after = daysBetween(start, target);
  const move = (d: ISODate) => addDays(start, Math.min(after, Math.max(0, Math.round((daysBetween(p.start, d) * after) / before))));
  return {
    ...p, start, target, targetGuessed: false,
    milestones: p.milestones.map((m) => ({ ...m, target: move(m.target) })),
    quests: p.quests.map((q) => ({ ...q, start: q.start && move(q.start), due: q.due && move(q.due) })),
  };
}

/** 퀘스트를 둘로: 시간을 나누고 뒤 조각은 날짜 없이 둔다 */
export function splitQuest(p: DraftProject, i: number): DraftProject {
  const q = p.quests[i];
  const half = Math.max(5, Math.round(q.minutes / 2 / 5) * 5);
  const cut = (n: number): DraftQuest => ({ ...q, title: `${q.title.slice(0, 74)} (${n}/2)`, minutes: half, guessed: true });
  return { ...p, quests: [...p.quests.slice(0, i), cut(1), { ...cut(2), start: undefined }, ...p.quests.slice(i + 1)] };
}

/** 중간 목표를 둘로: 앞 조각의 마감을 구간 가운데에 새로 둔다 */
export function splitMilestone(p: DraftProject, i: number): DraftProject {
  const m = p.milestones[i];
  const from = i ? p.milestones[i - 1].target : p.start;
  const first: DraftMilestone = { ...m, title: `${m.title.slice(0, 74)} 초안`, criteria: '', target: addDays(from, Math.floor(daysBetween(from, m.target) / 2)), guessed: true };
  return {
    ...p,
    milestones: [...p.milestones.slice(0, i), first, { ...m, title: `${m.title.slice(0, 74)} 마무리` }, ...p.milestones.slice(i + 1)],
    quests: p.quests.map((q) => (q.milestone > i ? { ...q, milestone: q.milestone + 1 } : q)),
  };
}

/** 중간 목표를 빼면 그 퀘스트는 이웃 목표로 옮긴다 */
export function removeMilestone(p: DraftProject, i: number): DraftProject {
  if (p.milestones.length <= 1) return p;
  const milestones = p.milestones.filter((_, k) => k !== i);
  return { ...p, milestones, quests: p.quests.map((q) => ({ ...q, milestone: Math.min(milestones.length - 1, q.milestone > i ? q.milestone - 1 : q.milestone) })) };
}

/** 고친 뒤의 문제. 있으면 착공할 수 없다 */
export function draftError(p: DraftProject): string | null {
  if (!p.title.trim()) return '프로젝트 이름을 적어 주세요';
  if (p.target <= p.start) return '목표일이 시작일보다 뒤여야 해요';
  if (p.milestones.some((m) => !m.title.trim())) return '이름이 빈 중간 목표가 있어요';
  if (p.quests.some((q) => !q.title.trim())) return '이름이 빈 퀘스트가 있어요';
  let prev = p.start;
  for (const m of p.milestones) {
    if (m.target < prev) return `‘${m.title}’의 마감이 앞 단계보다 빨라요`;
    prev = m.target;
  }
  return prev > p.target ? '중간 목표가 목표일보다 늦어요' : null;
}

/** 초안 → 앱 프로젝트. 첫 퀘스트는 오늘 목록에 들어가도록 시작일에 하기로 잡는다 */
export function draftToProject(p: DraftProject, plotId: string, id: () => string): Project {
  const milestones: Milestone[] = p.milestones.map((m, i) => {
    const prev = i ? addDays(p.milestones[i - 1].target, 1) : p.start;
    const start = prev > m.target ? m.target : prev;
    return { id: id(), title: m.title.trim(), criteria: m.criteria, weight: m.weight, status: i === 0 ? 'active' : 'planned', start, target: m.target, baselineStart: start, baselineTarget: m.target };
  });
  const first = p.quests.findIndex((q) => q.milestone === 0);
  const quests: Quest[] = p.quests.map((q, i) => ({
    id: id(), milestoneId: milestones[Math.min(milestones.length - 1, q.milestone)].id, title: q.title.trim(), estimatedMinutes: q.minutes, status: 'todo',
    scheduledStart: i === first ? p.start : q.start, due: q.due, baselineDue: q.due,
  }));
  return {
    id: id(), title: p.title.trim(), building: p.building, color: BUILDING_INFO[p.building].color, plotId, definitionOfDone: p.goal || TEMPLATES[p.building].dod,
    start: p.start, target: p.target, baselineTarget: p.target, status: 'active', condition: 'normal', visibility: 'town', milestones, quests,
  };
}

/** 사람이 고친 항목 수(성공 지표 ‘초안 수정량’) */
export function countEdits(a: DraftProject, b: DraftProject): number {
  const flat = (p: DraftProject) => [p.title, p.building, p.goal, p.start, p.target, ...p.milestones.map((m) => `${m.title}|${m.target}|${m.criteria}`), ...p.quests.map((q) => `${q.title}|${q.minutes}|${q.due ?? ''}`)];
  const left = flat(b);
  let same = 0;
  for (const x of flat(a)) {
    const i = left.indexOf(x);
    if (i >= 0) {
      left.splice(i, 1);
      same++;
    }
  }
  return Math.max(flat(a).length, flat(b).length) - same;
}

/** 질문 3개(입구 A)의 답 + 중간 목표 초안 → 같은 형식. 날짜는 모두 추정값이다 */
export function fromQuestions(
  a: { title: string; building: BuildingType; buildingGuessed: boolean; start: ISODate; target: ISODate; targetGuessed: boolean; weeklyHours?: number },
  d: { milestones: { title: string; criteria: string; weight: number }[]; firstQuest: { title: string; estimatedMinutes: number }; definitionOfDone?: string },
): DraftProject {
  const total = d.milestones.reduce((s, m) => s + m.weight, 0) || 1;
  const span = daysBetween(a.start, a.target);
  let sum = 0;
  return {
    ...a, goal: d.definitionOfDone ?? '',
    milestones: d.milestones.map((m) => {
      sum += m.weight;
      return { title: m.title, criteria: m.criteria, weight: m.weight, target: addDays(a.start, Math.round((span * sum) / total)), guessed: true };
    }),
    quests: [{ title: d.firstQuest.title, minutes: d.firstQuest.estimatedMinutes, milestone: 0, start: a.start, guessed: true }],
    evidence: [],
  };
}
