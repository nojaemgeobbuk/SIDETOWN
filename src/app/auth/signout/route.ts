import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

export async function POST(request: Request) {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  const res = NextResponse.redirect(new URL('/login', request.url), { status: 303 });
  // 이 기기에 기억해 둔 포켓 상태(오늘 목록·보낼 함·캐시·푸시 구독)도 함께 지운다
  res.headers.set('Clear-Site-Data', '"cache", "storage"');
  return res;
}
