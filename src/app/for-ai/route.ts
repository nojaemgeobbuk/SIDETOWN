import { forAiGuide } from '@/lib/for-ai';

export const dynamic = 'force-dynamic';

/** 사용자의 AI가 읽는 공개 안내문(로그인 필요 없음). 글로만 되어 있어 어떤 AI도 읽기 쉽다 */
export function GET(request: Request) {
  const url = new URL(request.url);
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  return new Response(forAiGuide(url.origin, today), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=600' } });
}
