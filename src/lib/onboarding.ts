import type { Onboarding } from './types';

export interface OnboardingStep {
  key: string;
  day: number;
  label: string;
  done: boolean;
}

// 서버에 푸시 키가 없으면 알림을 켤 수 없으므로 설치만 확인한다
const PUSH = !!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/** 첫 7일 퀘스트(기획서 v2.0). 날짜는 권하는 순서일 뿐, 먼저 해도 된다 */
export function onboardingSteps(o: Onboarding): OnboardingStep[] {
  return [
    { key: 'install', day: 1, label: PUSH ? '홈 화면에 추가하고 알림 켜기' : '홈 화면에 추가하기', done: PUSH ? o.push : o.installed },
    { key: 'project', day: 1, label: '초안으로 첫 프로젝트 착공하기', done: o.project },
    { key: 'quick', day: 2, label: '한 줄로 퀘스트 하나 기록하기', done: o.quickAdd },
    { key: 'invite', day: 3, label: '친구 한 명 초대하기', done: o.invite },
    { key: 'report', day: 7, label: '첫 주간 리포트 보기', done: o.report },
  ];
}
export const onboardingDone = (o: Onboarding | null): boolean => !!o && onboardingSteps(o).every((s) => s.done);
