import { createClient } from '@supabase/supabase-js';
import { toIcs, type CalendarEvent } from '@/lib/ics';
import { hasSupabase, SUPABASE_KEY, SUPABASE_URL } from '@/lib/supabase/env';

/** 캘린더 구독 주소. 캘린더 앱은 로그인할 수 없어 주소 속 비밀 토큰으로만 확인한다 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/, '');
  if (!hasSupabase || !/^[0-9a-f]{64}$/.test(token)) return new Response('not found', { status: 404 });
  const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.rpc('calendar_events', { p_token: token });
  // 잠깐의 오류를 404로 돌려주면 캘린더 앱이 구독을 끊을 수 있다
  if (error) return new Response('temporarily unavailable', { status: 503 });
  if (!data) return new Response('not found', { status: 404 });
  return new Response(toIcs(data as CalendarEvent[], new URL(request.url).origin), {
    headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, max-age=900', 'x-robots-tag': 'noindex' },
  });
}
