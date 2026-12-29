import type { Metadata } from 'next';
import ImportApp from '@/components/import/ImportApp';
import { hasSupabase } from '@/lib/supabase/env';
import { currentUserId } from '@/lib/supabase/server';
import { hasAnyTown } from '@/lib/supabase/session';

export const metadata: Metadata = { title: '초안으로 시작 — SideTown' };

/**
 * 로그인 없이도 열린다. 계획은 주소의 # 뒤에 있어 서버로 오지 않으므로, 여기서 바로 로그인으로 넘기면
 * 내용이 사라진다. 화면이 먼저 이 기기에 잠깐 담아 두고 로그인·마을 만들기를 거쳐 돌아온다.
 */
export default async function ImportPage({ searchParams }: { searchParams: Promise<{ draft?: string }> }) {
  const { draft } = await searchParams;
  if (!hasSupabase) return <ImportApp gate="ok" mode="demo" draftId={draft} />;
  const uid = await currentUserId();
  const gate = !uid ? 'login' : (await hasAnyTown(uid)) ? 'ok' : 'town';
  return <ImportApp gate={gate} mode="live" meId={uid ?? undefined} draftId={draft} />;
}
