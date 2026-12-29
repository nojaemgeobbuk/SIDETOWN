import { describe, expect, it } from 'vitest';
import { parseQuick } from './quick-parse';

const T = '2026-12-29'; // 화요일
const P = [
  { id: 'essay', title: '첫 에세이집 독립출판' },
  { id: 'app', title: '가계부 앱 출시' },
  { id: 'cert', title: '정보처리기사 필기' },
];
const p = (s: string) => parseQuick(s, P, T);

describe('빠른 추가 한 줄 읽기', () => {
  it('기획서 예시: 프로젝트·이름·시간·요일', () => {
    expect(p('에세이 3장 초고 30분 금요일')).toEqual({ title: '3장 초고', projectId: 'essay', minutes: 30, date: '2027-01-01' });
  });
  it.each([
    ['기출 풀기 1시간 30분', 90], ['기출 풀기 1시간 반', 90], ['기출 풀기 1.5시간', 90], ['기출 2시간', 120], ['교정 한 시간', 60], ['교정 15분짜리', 15],
  ])('시간 %s', (s, n) => expect(p(s).minutes).toBe(n));
  it.each([
    ['교정 오늘', '2026-12-29'], ['교정 내일', '2026-12-30'], ['교정 모레', '2026-12-31'], ['교정 화요일', '2026-12-29'], ['교정 일욜', '2027-01-03'],
    ['교정 다음 주 월요일', '2027-01-04'], ['교정 다음주 월', '2027-01-04'], ['교정 이번 주 토요일', '2027-01-02'],
    ['교정 1월 5일', '2027-01-05'], ['교정 1/5', '2027-01-05'], ['교정 3일 뒤', '2027-01-01'], ['교정 2주 후', '2027-01-12'], ['교정 일주일 뒤', '2027-01-05'],
    ['교정 2027-02-01', '2027-02-01'],
  ])('날짜 %s', (s, d) => expect(p(s)).toMatchObject({ title: '교정', date: d }));
  it('‘까지’는 마감', () => {
    expect(p('표지 시안 고르기 1월 10일까지')).toEqual({ title: '표지 시안 고르기', projectId: undefined, minutes: undefined, due: '2027-01-10' });
  });
  it('없는 날짜는 읽지 않고 글자를 남긴다', () => {
    expect(p('버전 2/31 확인')).toMatchObject({ title: '버전 2/31 확인' });
    expect(p('버전 2/31 확인').date).toBeUndefined();
  });
  it('프로젝트를 모르거나 헷갈리면 비운다', () => {
    expect(p('치과 예약').projectId).toBeUndefined();
    const two = [{ id: 'a', title: '토익 900' }, { id: 'b', title: '토익 스피킹' }];
    expect(parseQuick('토익 단어', two, T).projectId).toBeUndefined();
    expect(parseQuick('토익 스피킹 녹음', two, T).projectId).toBe('b');
  });
  it('#이름으로 직접 고른다', () => {
    expect(p('사진 고르기 #가계부')).toMatchObject({ title: '사진 고르기', projectId: 'app' });
  });
  it('숫자가 든 이름을 날짜·시간으로 오해하지 않는다', () => {
    expect(p('30분류 정리')).toMatchObject({ title: '30분류 정리', minutes: undefined });
    expect(p('일요일의 역사 읽기').date).toBeUndefined();
  });
  it('이름이 비면 원문을 쓴다', () => expect(p('내일').title).toBe('내일'));
});
