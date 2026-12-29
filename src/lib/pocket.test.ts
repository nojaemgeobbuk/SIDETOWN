import { describe, expect, it } from 'vitest';
import { sampleProjects } from './sample-data';
import { lastDays, streak, todayView, weeklyReport } from './pocket';
import type { Project } from './types';

const base: Project = {
  id: 'p', title: '책', building: 'bookstore', color: '#fff', plotId: 'plot-a', definitionOfDone: '', start: '2026-12-01', target: '2027-02-01', baselineTarget: '2027-02-01',
  status: 'active', condition: 'normal',
  milestones: [{ id: 'm', title: '초고', criteria: '', weight: 1, status: 'active', start: '2026-12-01', target: '2027-02-01', baselineStart: '2026-12-01', baselineTarget: '2027-02-01' }],
  quests: [],
};
const q = (id: string, x: object = {}) => ({ id, milestoneId: 'm', title: id, estimatedMinutes: 30, status: 'todo' as const, ...x });
const T = '2026-12-30'; // 수

describe('오늘 목록', () => {
  it('오늘·지난 것·하던 것만 보이고 미래는 숨긴다', () => {
    const v = todayView([{ ...base, quests: [q('오늘', { scheduledStart: T }), q('지난 마감', { due: '2026-12-28' }), q('하던 것', { status: 'doing' }), q('내일', { scheduledStart: '2026-12-31' }), q('끝', { status: 'done', doneOn: T })] }], T);
    expect(v.todo.map((t) => t.quest.id)).toEqual(['하던 것', '지난 마감', '오늘']);
    expect(v.todo[1].lateDays).toBe(2);
    expect(v.done.map((t) => t.quest.id)).toEqual(['끝']);
  });
  it('오늘 할 것이 없으면 프로젝트마다 다음 퀘스트를 권하고, 쉬는 프로젝트는 뺀다', () => {
    const p = { ...base, quests: [q('나중', { scheduledStart: '2027-01-05' }), q('언젠가')] };
    expect(todayView([p], T).suggestions.map((s) => s.quest.id)).toEqual(['나중']);
    expect(todayView([{ ...p, status: 'paused' }], T).suggestions).toEqual([]);
  });
  it('예시 데이터로도 돈다', () => expect(() => todayView(sampleProjects, '2026-10-26')).not.toThrow());
});

describe('마을 등불', () => {
  it('오늘 아직 안 했어도 어제까지의 기록은 살아 있다', () => {
    expect(streak(['2026-12-28', '2026-12-29'], T)).toMatchObject({ current: 2, todayLit: false });
    expect(streak(['2026-12-28', '2026-12-29', T], T)).toMatchObject({ current: 3, todayLit: true });
  });
  it('한 주에 하루는 비어도 이어지고, 두 번째부터 끊긴다', () => {
    expect(streak(['2026-12-28', T], T)).toMatchObject({ current: 2, restUsed: true });
    expect(streak(['2026-12-28'], '2026-12-31').current).toBe(0); // 화·수 이틀 빔
  });
  it('쉬는 날은 주마다 새로 생긴다', () => {
    // 일(12-27) 쉼 → 월(12-28) 기록 → 화 쉼 → 수 기록
    expect(streak(['2026-12-26', '2026-12-28', T], T).current).toBe(3);
  });
  it('끊겨도 최고 기록은 남는다', () => {
    expect(streak(['2026-12-01', '2026-12-02', '2026-12-03', T], T)).toMatchObject({ current: 1, best: 3 });
    expect(streak([], T)).toEqual({ current: 0, best: 0, todayLit: false, restUsed: false });
  });
  it('최근 7일', () => expect(lastDays([T], T).map((d) => d.lit)).toEqual([false, false, false, false, false, false, true]));
});

describe('주간 리포트', () => {
  it('이번 주 한 일·밀린 일·다음 주를 나눈다', () => {
    const r = weeklyReport([{ ...base, quests: [q('이번 주', { status: 'done', doneOn: '2026-12-28' }), q('지난주', { status: 'done', doneOn: '2026-12-27' }), q('밀림', { due: '2026-12-29' }), q('다음 주', { scheduledStart: '2027-01-05' })] }], T);
    expect(r).toMatchObject({ from: '2026-12-28', to: '2027-01-03', doneMinutes: 30 });
    expect([r.done, r.overdue, r.next].map((l) => l.map((x) => x.quest.id))).toEqual([['이번 주'], ['밀림'], ['다음 주']]);
  });
});
