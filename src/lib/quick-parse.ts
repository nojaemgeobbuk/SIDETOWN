/**
 * 빠른 추가 한 줄 읽기(기획서 v2.0 해결책 1). 규칙만 쓴다 — 빠르고, 무료이고, 오프라인에서도 된다.
 *   “에세이 3장 초고 30분 금요일” → 프로젝트 ‘첫 에세이집’ · 퀘스트 ‘3장 초고’ · 30분 · 금요일
 * 확실하지 않으면 비워 둔다. 화면이 칩으로 보여 주고 사용자가 고친다.
 */
import { dayOfWeek, weekDays } from './plan';
import { addDays } from './schedule';
import type { ISODate } from './types';

export interface QuickParsed {
  title: string;
  projectId?: string;
  minutes?: number;
  /** 하는 날 */
  date?: ISODate;
  /** ‘까지’가 붙으면 마감 */
  due?: ISODate;
}

const DOW = '일월화수목금토';
const NUM: Record<string, number> = { 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 일주일: 7, 보름: 15 };
// 한글에는 \b가 통하지 않으므로 앞뒤 빈칸(또는 문장 끝)을 직접 확인한다
const L = '(?<=^|\\s)';
const R = '(?=$|\\s|[,.])';

function validDate(y: number, m: number, d: number): ISODate | null {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return t.toISOString().slice(0, 10);
}

/** 연도 없는 월·일 → 오늘 이후 가장 가까운 날 */
function nextMonthDay(today: ISODate, m: number, d: number): ISODate | null {
  const y = Number(today.slice(0, 4));
  const a = validDate(y, m, d);
  if (a && a >= today) return a;
  return validDate(y + 1, m, d);
}

function takeMinutes(s: string): [string, number | undefined] {
  const rules: [RegExp, (m: RegExpMatchArray) => number][] = [
    [new RegExp(`${L}(\\d+(?:\\.\\d+)?)\\s*시간\\s*(\\d+)\\s*분(?:\\s*동안|\\s*정도|짜리)?${R}`), (m) => Number(m[1]) * 60 + Number(m[2])],
    [new RegExp(`${L}(\\d+)\\s*시간\\s*반(?:\\s*동안|\\s*정도|짜리)?${R}`), (m) => Number(m[1]) * 60 + 30],
    [new RegExp(`${L}(\\d+(?:\\.\\d+)?)\\s*시간(?:\\s*동안|\\s*정도|짜리)?${R}`), (m) => Number(m[1]) * 60],
    [new RegExp(`${L}(한|두|세)\\s*시간(\\s*반)?(?:\\s*동안|\\s*정도|짜리)?${R}`), (m) => ({ 한: 60, 두: 120, 세: 180 })[m[1] as '한'] + (m[2] ? 30 : 0)],
    [new RegExp(`${L}(\\d+)\\s*분(?:\\s*동안|\\s*정도|짜리)?${R}`), (m) => Number(m[1])],
  ];
  for (const [re, f] of rules) {
    const m = s.match(re);
    if (!m) continue;
    const n = Math.round(f(m));
    if (n >= 1 && n <= 600) return [s.replace(m[0], ' '), n];
  }
  return [s, undefined];
}

function takeDate(s: string, today: ISODate): [string, ISODate | undefined, boolean] {
  const SFX = '(까지|에)?';
  const inWeek = (weeks: number, dow: string) => weekDays(addDays(today, weeks * 7))[(DOW.indexOf(dow) + 6) % 7];
  const rules: [RegExp, (m: RegExpMatchArray) => ISODate | null, number][] = [
    [new RegExp(`${L}(20\\d{2})[-./](\\d{1,2})[-./](\\d{1,2})${SFX}${R}`), (m) => validDate(+m[1], +m[2], +m[3]), 4],
    [new RegExp(`${L}(\\d{1,2})월\\s*(\\d{1,2})일${SFX}${R}`), (m) => nextMonthDay(today, +m[1], +m[2]), 3],
    [new RegExp(`${L}(\\d{1,2})/(\\d{1,2})${SFX}${R}`), (m) => nextMonthDay(today, +m[1], +m[2]), 3],
    [new RegExp(`${L}(다다음|다음|이번)\\s*주\\s*([${DOW}])(?:요일|욜)?${SFX}${R}`), (m) => inWeek({ 이번: 0, 다음: 1, 다다음: 2 }[m[1] as '이번'], m[2]), 3],
    [new RegExp(`${L}(\\d{1,3})\\s*일\\s*(?:뒤|후)${SFX}${R}`), (m) => addDays(today, +m[1]), 2],
    [new RegExp(`${L}(\\d{1,2})\\s*주\\s*(?:일\\s*)?(?:뒤|후)${SFX}${R}`), (m) => addDays(today, +m[1] * 7), 2],
    [new RegExp(`${L}(하루|이틀|사흘|나흘|일주일|보름)\\s*(?:뒤|후)${SFX}${R}`), (m) => addDays(today, NUM[m[1]]), 2],
    [new RegExp(`${L}(오늘|내일|모레|글피)${SFX}${R}`), (m) => addDays(today, { 오늘: 0, 내일: 1, 모레: 2, 글피: 3 }[m[1] as '오늘']), 2],
    [new RegExp(`${L}([${DOW}])(?:요일|욜)${SFX}${R}`), (m) => addDays(today, (DOW.indexOf(m[1]) - dayOfWeek(today) + 7) % 7), 2],
  ];
  for (const [re, f, sfx] of rules) {
    const m = s.match(re);
    if (!m) continue;
    const d = f(m);
    if (d) return [s.replace(m[0], ' '), d, m[sfx] === '까지'];
  }
  return [s, undefined, false];
}

const norm = (s: string) => s.toLowerCase().replace(/[\s·‘’'"“”()[\]#]/g, '');

/** 낱말이 이름에 들어 있는 프로젝트. 가장 많이 맞는 것이 하나뿐일 때만 고른다 */
function matchProject(words: string[], projects: { id: string; title: string }[]): { id: string; hits: number[] } | null {
  const scored = projects
    .map((p) => {
      const title = norm(p.title);
      const hits: number[] = [];
      let score = 0;
      words.forEach((raw, i) => {
        const w = norm(raw);
        if (w.length < 2 || !title.includes(w)) return;
        hits.push(i);
        // #이름은 직접 고른 것, 첫 낱말은 프로젝트 이름일 가능성이 높다
        score += w.length + (raw.startsWith('#') ? 100 : 0) + (i === 0 ? 1.5 : 0);
      });
      return { id: p.id, hits, score };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score);
  if (!scored.length || (scored[1] && scored[1].score === scored[0].score)) return null;
  return scored[0];
}

export function parseQuick(text: string, projects: { id: string; title: string }[], today: ISODate): QuickParsed {
  const raw = text.replace(/\s+/g, ' ').trim();
  const [noMin, minutes] = takeMinutes(raw);
  const [noDate, when, isDue] = takeDate(noMin, today);
  let words = noDate.split(/\s+/).map((w) => w.replace(/^[,.]+|[,]+$/g, '')).filter(Boolean);
  const hit = matchProject(words, projects);
  // 앞에 붙인 프로젝트 이름(또는 #이름)은 퀘스트 이름에서 뺀다. 중간 낱말은 문장의 일부라 남긴다
  if (hit) {
    const rest = words.filter((w, i) => !(hit.hits.includes(i) && (w.startsWith('#') || hit.hits.filter((h) => h < i).length === i)));
    if (rest.length) words = rest;
  }
  const title = words.join(' ').replace(/^#/, '').trim() || raw;
  return {
    title: title.slice(0, 80),
    projectId: hit?.id,
    minutes,
    ...(when ? (isDue ? { due: when } : { date: when }) : {}),
  };
}
