/** 푸시 알림 문장(기획서 v2.0 해결책 3). 무엇을 보낼지는 DB(claim_notifications)가 고르고 여기서는 말만 만든다 */
export type NotificationKind = 'morning' | 'evening' | 'friend' | 'cheer' | 'decay' | 'weekly';

export interface Claimed {
  id: string;
  kind: NotificationKind;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: Record<string, any>;
  badge: number;
  subs: { id: string; endpoint: string; p256dh: string; auth: string }[] | null;
}

export function compose(n: Pick<Claimed, 'id' | 'kind' | 'data' | 'badge'>) {
  const d = n.data;
  const [title, body, url] = ((): [string, string, string] => {
    switch (n.kind) {
      case 'morning':
        return [`오늘의 퀘스트: ${d.quest} ${d.minutes}분`, d.count > 1 ? `${d.project} · 이것 말고 ${d.count - 1}개 더 있어요` : `${d.project} · 이것 하나면 가로등이 켜져요`, '/pocket'];
      case 'evening':
        return [`${d.minutes}분짜리 하나만 하면 가로등이 켜져요`, d.quest, '/pocket'];
      case 'friend': {
        const who = d.name ?? '이웃';
        const more = d.count > 1 ? ` 소식이 ${d.count - 1}개 더 있어요.` : '';
        if (d.kind === 'project') return [`${who}님의 ‘${d.project}’ 완공!`, `마을에 랜드마크가 생겼어요. 응원할까요?${more}`, '/pocket?tab=town'];
        return [`${who}님의 건물이 자랐어요`, d.title ? `‘${d.project}’에서 ‘${d.title}’ 단계를 끝냈어요. 응원할까요?${more}` : `‘${d.project}’ 건물이 한 단계 나아갔어요. 응원할까요?${more}`, '/pocket?tab=town'];
      }
      case 'cheer':
        return [d.count > 1 ? `응원 ${d.count}개가 도착했어요` : `${d.name ?? '이웃'}님이 응원했어요`, `‘${d.project}’ 앞에 꽃다발이 놓였어요`, '/pocket?tab=town'];
      case 'decay':
        return [`‘${d.project}’에 먼지가 쌓이기 시작했어요`, `${d.days}일 뒤면 낡아요. 일정을 다시 잡거나 퀘스트 하나를 끝내 주세요`, '/pocket?tab=projects'];
      case 'weekly':
        return [d.done ? `이번 주에 퀘스트 ${d.done}개를 끝냈어요` : '이번 주를 돌아볼까요?', d.overdue ? `밀린 것 ${d.overdue}개를 정리하고 다음 주를 골라 보세요` : '다음 주에 할 것을 골라 보세요', '/pocket?view=week'];
    }
  })();
  return { id: n.id, title, body, url, tag: n.kind, badge: n.badge };
}

/** 구독 주소는 브라우저가 준 값이지만 사용자가 바꿔 보낼 수 있다 → 알려진 푸시 서버로만 보낸다 */
export function isPushHost(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/.test(u.hostname);
  } catch {
    return false;
  }
}
