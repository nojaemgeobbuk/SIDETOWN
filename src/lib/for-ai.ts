import { PLAN_FORMAT } from './import-plan';
import { addDays } from './schedule';
import type { ISODate } from './types';

/** 사용자의 AI(ChatGPT·Claude·Gemini)가 읽는 안내문. /for-ai 주소와 ‘안내문 전체 복사’가 같은 글을 쓴다 */
export function forAiGuide(origin: string, today: ISODate): string {
  const d = (n: number) => addDays(today, n);
  const example = {
    format: PLAN_FORMAT,
    projects: [{
      title: '첫 에세이집 독립출판', category: 'publishing', goal: '동네 책방에 종이책 100부 입고', start_date: today, target_date: d(112), weekly_hours: 5,
      milestones: [
        { title: '원고 12편 초고', criteria: '12편이 한 폴더에 모여 있다', target_date: d(42), guessed: false },
        { title: '퇴고와 교정', criteria: '첫 독자 2명의 의견을 반영했다', target_date: d(70), guessed: true },
        { title: '표지·내지 디자인', criteria: '인쇄용 PDF가 나왔다', target_date: d(91), guessed: true },
        { title: '인쇄와 입고', criteria: '책방 1곳에 책이 놓였다', target_date: d(112), guessed: false },
      ],
      quests: [
        { title: '목차 초안 쓰기', minutes: 30, milestone: 0, due_date: d(1), guessed: true },
        { title: '흩어진 원고 한 폴더에 모으기', minutes: 20, milestone: 0, due_date: d(3), guessed: true },
        { title: '3장 초고 쓰기', minutes: 60, milestone: 0, due_date: d(6), guessed: true },
      ],
      evidence: ['기획안 2쪽: 입고 목표 시기'],
    }],
  };
  return `# SideTown 프로젝트 가져오기 안내 (AI용)

SideTown은 사이드 프로젝트를 중간 목표와 퀘스트로 나눠 관리하는 앱입니다.
사용자가 준 대화·기획안·자료를 아래 형식의 JSON으로 정리해 주세요. 사용자는 결과를 SideTown에 붙여넣고, 검토 화면에서 고친 뒤 직접 시작합니다.

오늘 날짜: ${today}

## 정리 규칙

1. 서로 다른 결과물이면 projects에 따로 담습니다(최대 5개). 하나의 결과물을 여러 프로젝트로 쪼개지 않습니다.
2. 중간 목표(milestones)는 3~6개. "공부하기" 같은 활동이 아니라 "기출 3회분 70점 이상"처럼 끝났는지 확인할 수 있는 결과로 씁니다. 시간 순서로 놓습니다.
3. 퀘스트(quests)는 첫 1~2주에 할 일만 3~8개. 하나에 15~90분. 첫 퀘스트는 오늘 30분 안에 끝낼 수 있을 만큼 작게 합니다.
4. 자료에 있는 값은 그대로 쓰고 guessed를 false로, 자료에 없어 추정한 값은 guessed를 true로 표시합니다. 목표일을 추정했다면 target_guessed를 true로 둡니다. 추정했다는 사실을 숨기지 않습니다.
5. 모든 날짜는 YYYY-MM-DD이고 오늘 이후입니다. weekly_hours에 비해 무리한 일정이면 목표일을 늦춰 잡습니다.
6. 사용자가 쓰는 언어로 짧게 씁니다.
7. 자료가 너무 적으면 만들기 전에 "무엇을 만드는지, 언제까지, 일주일에 몇 시간"을 먼저 물어봅니다.

## 필드

| 필드 | 뜻 |
| --- | --- |
| format | 항상 "${PLAN_FORMAT}" |
| title | 프로젝트 이름, 60자 이내 |
| category | "publishing"(책·글) / "app"(앱·웹·게임·제작) / "certificate"(자격증·어학·공부) |
| goal | 끝났다고 말할 수 있는 순간, 한 문장 |
| start_date, target_date | 시작일, 목표일 |
| target_guessed | 목표일을 추정했으면 true |
| weekly_hours | 일주일에 쓸 수 있는 시간(숫자). 모르면 뺍니다 |
| milestones[] | title, criteria(완료를 확인하는 기준), target_date, guessed |
| quests[] | title, minutes(숫자), milestone(몇 번째 중간 목표인지, 0부터), due_date, guessed |
| evidence[] | 그렇게 읽은 근거. 예: "기획안 2쪽: 입고 목표 4월" |

## 돌려주는 방법

아래처럼 JSON 코드 블록 **하나**로 돌려줍니다. 블록 안에는 주석이나 "..." 같은 생략을 넣지 않습니다.

\`\`\`json
${JSON.stringify(example, null, 2)}
\`\`\`

그리고 사용자에게 이렇게 알려 주세요: "위 코드 블록을 복사해 ${origin}/import 에 붙여넣으면 돼요."

URL 인코딩을 정확히 할 수 있다면, 누르면 바로 열리는 링크도 함께 줄 수 있습니다: ${origin}/import#plan=(JSON을 한 줄로 줄여 URL 인코딩한 값). 길이가 6,000자를 넘거나 자신이 없으면 링크는 생략합니다.
`;
}

export const askSentence = (origin: string) => `${origin}/for-ai 를 읽고, 이 대화(또는 첨부한 기획안)를 그 형식으로 정리해줘`;
