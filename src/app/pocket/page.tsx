import type { Metadata } from 'next';
import PocketApp from '@/components/pocket/PocketApp';
import { hasSupabase } from '@/lib/supabase/env';
import { requireMember } from '@/lib/supabase/session';

export const metadata: Metadata = { title: 'SideTown 포켓' };

export default async function PocketPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '');
  // 로그인을 거쳐도 공유로 들어온 내용이 사라지지 않게 주소를 그대로 넘긴다
  const q = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === 'string')).toString();
  const meId = hasSupabase ? await requireMember(`/pocket${q ? `?${q}` : ''}`) : undefined;
  const shared = [...new Set([one('share_title'), one('share_text'), one('share_url')].map((s) => s.trim()).filter(Boolean))].join(' ').slice(0, 500);
  return <PocketApp mode={meId ? 'live' : 'demo'} meId={meId} shared={shared} openAdd={one('add') === '1' || !!shared} tab={one('tab')} view={one('view')} clicked={one('n')} />;
}
