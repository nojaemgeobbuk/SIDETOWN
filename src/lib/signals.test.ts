import { describe, expect, it } from 'vitest';
import { fold, toIcs } from './ics';
import { compose, isPushHost } from './notify';

describe('알림 문장', () => {
  const n = (kind: Parameters<typeof compose>[0]['kind'], data: object) => compose({ id: 'x', kind, data, badge: 1 });
  it('종류마다 갈 곳이 있다', () => {
    expect(n('morning', { quest: '3장 초고', minutes: 30, project: '에세이', count: 3 })).toMatchObject({ title: '오늘의 퀘스트: 3장 초고 30분', body: '에세이 · 이것 말고 2개 더 있어요', url: '/pocket' });
    expect(n('weekly', { done: 0, overdue: 2 })).toMatchObject({ title: '이번 주를 돌아볼까요?', url: '/pocket?view=week' });
  });
  it('겉모습만 공개한 친구의 단계 이름은 싣지 않는다', () => {
    expect(n('friend', { name: '지우', kind: 'milestone', project: '필기', title: null, count: 1 }).body).toBe('‘필기’ 건물이 한 단계 나아갔어요. 응원할까요?');
  });
  it('알려진 푸시 서버로만 보낸다', () => {
    expect(['https://fcm.googleapis.com/fcm/send/a', 'https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/w'].every(isPushHost)).toBe(true);
    expect(['http://fcm.googleapis.com/a', 'https://evilfcm.googleapis.com.evil.io/a', 'https://169.254.169.254/', 'https://xfcm.googleapis.com/', 'https://fcm.googleapis.com:8443/', 'x'].some(isPushHost)).toBe(false);
  });
});

describe('캘린더', () => {
  it('종일 일정과 이스케이프', () => {
    const s = toIcs([{ kind: 'quest', id: '1', title: '교정, 1차; 끝', project: '책', date: '2026-12-31', minutes: 30 }], 'https://x.app', new Date('2026-12-29T00:00:00Z'));
    expect(s).toContain('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101\r\n');
    expect(s).toContain('SUMMARY:교정\\, 1차\; 끝 (30분)');
    expect(s).toContain('DTSTAMP:20261229T000000Z');
  });
  it('긴 한글 줄은 75바이트 안에서 접고, 펴면 원래대로', () => {
    const line = `SUMMARY:${'가나다라'.repeat(30)}`;
    const f = fold(line);
    expect(f.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
    expect(f.replace(/\r\n /g, '')).toBe(line);
  });
});
