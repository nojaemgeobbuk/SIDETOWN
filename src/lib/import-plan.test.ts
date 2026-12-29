import { describe, expect, it } from 'vitest';
import { forAiGuide } from './for-ai';
import { countEdits, decodeHash, draftError, draftToProject, fromQuestions, readDate, readPlanObject, readPlanText, removeMilestone, rescale, splitMilestone, splitQuest, toPlanJson, type DraftProject } from './import-plan';

const T = '2026-12-29';
const plan = (x: object = {}) => ({
  format: 'sidetown-plan/1',
  projects: [{
    title: '첫 에세이집 독립출판', category: 'publishing', goal: '종이책 100부 입고', start_date: '2027-01-04', target_date: '2027-04-30', weekly_hours: 5,
    milestones: [{ title: '초고', target_date: '2027-02-15', guessed: false }, { title: '디자인', target_date: '2027-03-20', guessed: true }, { title: '입고', target_date: '2027-04-30' }],
    quests: [{ title: '목차 초안', minutes: 30, milestone: 0, due_date: '2027-01-05' }, { title: '표지 시안', minutes: 60, milestone: 1 }],
    evidence: ['기획안 2쪽'], ...x,
  }],
});
const good = (v: unknown): DraftProject => {
  const r = readPlanObject(v, T);
  if (!r.ok) throw new Error(r.problems.join());
  return r.projects[0];
};

describe('붙여넣은 글에서 찾기', () => {
  const j = JSON.stringify(plan(), null, 2);
  it.each([
    ['코드 블록과 앞뒤 잡담', `네! {정리}했어요.\n\`\`\`json SIDETOWN-PLAN\n${j}\n\`\`\`\n더 도와드릴까요?`],
    ['끝에 붙은 쉼표', j.replace(/\n {2}\]\n\}$/, '\n  ],\n}')],
    ['둥근 따옴표', j.replace(/"([^"]*)"/g, '“$1”')],
    ['겉포장 없이 프로젝트 하나', JSON.stringify(plan().projects[0])],
  ])('%s', (_n, s) => {
    const r = readPlanText(s, T);
    expect(r.ok && r.projects[0].title).toBe('첫 에세이집 독립출판');
  });
  it('안내문의 예시가 그대로 통과한다', () => {
    const r = readPlanText(forAiGuide('https://x.app', T), T);
    expect(r).toMatchObject({ ok: true, fixes: [] });
    expect(r.ok && r.projects[0].milestones).toHaveLength(4);
  });
  it('못 읽으면 다시 보낼 문장을 준다', () => {
    const cut = readPlanText(j.slice(0, 200), T);
    expect(!cut.ok && cut.resend).toMatch(/끊겼거나[\s\S]*sidetown-plan\/1/);
    expect(readPlanText('안녕하세요', T).ok).toBe(false);
    const no = readPlanObject(plan({ title: '', milestones: [] }), T);
    expect(!no.ok && no.problems).toHaveLength(2);
  });
});

describe('링크', () => {
  const j = JSON.stringify(plan());
  it.each([
    ['퍼센트', `#plan=${encodeURIComponent(j)}`],
    ['날것', `#${j}`],
    ['base64url', `#plan=${Buffer.from(j).toString('base64url')}`],
  ])('%s', (_n, h) => expect(readPlanText(decodeHash(h), T).ok).toBe(true));
  it('빈 값', () => expect(decodeHash('')).toBe(''));
});

describe('자동 고침', () => {
  it('날짜 모양', () => {
    expect(['2027.4.30', '2027/04/30', '2027년 4월 30일', '2027-04-30T00:00:00Z'].map((d) => readDate(d, T))).toEqual(Array(4).fill('2027-04-30'));
    expect(readDate('4월 30일', T)).toBe('2027-04-30');
    expect([readDate('2027-02-31', T), readDate('미정', T), readDate(3, T)]).toEqual([null, null, null]);
  });
  it('빈 마감일은 앞뒤 사이를 나눠 채우고 추정으로 표시한다', () => {
    const p = good(plan({ milestones: [{ title: 'a', target_date: '2027-02-01' }, { title: 'b' }, { title: 'c', target_date: '2027-04-01' }, { title: 'd' }] }));
    expect(p.milestones.map((m) => [m.target, m.guessed])).toEqual([['2027-02-01', false], ['2027-03-03', true], ['2027-04-01', false], ['2027-04-30', true]]);
    expect(draftError(p)).toBeNull();
  });
  it('뒤섞인 중간 목표를 날짜순으로 놓고 퀘스트 번호도 따라간다', () => {
    const p = good(plan({ milestones: [{ title: '뒤', target_date: '2027-03-01' }, { title: '앞', target_date: '2027-02-01' }], quests: [{ title: 'q', minutes: 30, milestone: 1 }] }));
    expect(p.milestones.map((m) => m.title)).toEqual(['앞', '뒤']);
    expect(p.quests[0].milestone).toBe(0);
  });
  it('지난 날짜·없는 목표일·이상한 분량에도 착공할 수 있는 초안이 나온다', () => {
    const p = good(plan({ start_date: '2025-01-01', target_date: null, milestones: [{ title: 'a', target_date: '2025-02-01' }, { title: 'b' }], quests: [{ title: 'q', minutes: '600분', milestone: 9 }] }));
    expect(p).toMatchObject({ start: T, target: '2027-03-29', targetGuessed: true });
    expect(p.quests[0]).toMatchObject({ minutes: 600, guessed: true, milestone: 0 });
    expect(draftError(p)).toBeNull();
  });
  it('건물 종류: 적힌 것 → 이름으로 추정', () => {
    expect(good(plan())).toMatchObject({ building: 'bookstore', buildingGuessed: false });
    expect(good(plan({ category: '', title: '정보처리기사 필기' }))).toMatchObject({ building: 'lab', buildingGuessed: true });
  });
  it('저장했다 다시 읽어도 같다', () => {
    const p = good(plan({ target_date: null, category: '' }));
    expect(good(toPlanJson([p]))).toEqual(p);
  });
});

describe('검토 화면', () => {
  const p = good(plan());
  it('기간을 늘리면 비율대로 따라온다', () => {
    const r = rescale(p, p.start, '2027-08-24'); // 116일 → 232일
    expect(r.milestones.map((m) => m.target)).toEqual(['2027-03-29', '2027-06-03', '2027-08-24']);
    expect(rescale(p, p.start, p.start)).toBe(p);
  });
  it('더 잘게 쪼개기·빼기', () => {
    expect(splitQuest(p, 1).quests.map((q) => q.minutes)).toEqual([30, 30, 30]);
    const s = splitMilestone(p, 0);
    expect(s.milestones).toHaveLength(4);
    expect(s.quests.map((q) => q.milestone)).toEqual([0, 2]);
    expect(draftError(s)).toBeNull();
    expect(removeMilestone(p, 0).quests.map((q) => q.milestone)).toEqual([0, 0]);
  });
  it('고친 개수를 센다', () => {
    expect(countEdits(p, p)).toBe(0);
    expect(countEdits(p, { ...p, title: '새 이름', quests: p.quests.slice(1) })).toBe(2);
  });
  it('착공: 구간이 이어지고 첫 퀘스트가 시작일에 잡힌다', () => {
    let n = 0;
    const x = draftToProject(p, 'plot-a', () => `i${n++}`);
    expect(x.milestones.map((m) => m.start)).toEqual(['2027-01-04', '2027-02-16', '2027-03-21']);
    expect(x.quests[0].scheduledStart).toBe('2027-01-04');
  });
  it('질문 3개 답도 같은 형식', () => {
    const q = fromQuestions({ title: '앱', building: 'workshop', buildingGuessed: true, start: T, target: '2027-03-29', targetGuessed: false }, { milestones: [{ title: 'a', criteria: '', weight: 1 }, { title: 'b', criteria: '', weight: 2 }], firstQuest: { title: 'q', estimatedMinutes: 20 } });
    expect(q.milestones.map((m) => m.target)).toEqual(['2027-01-28', '2027-03-29']);
    expect(draftError(q)).toBeNull();
  });
});
