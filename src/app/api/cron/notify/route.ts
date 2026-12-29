import { timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { sendNotification, WebPushError } from 'web-push';
import { compose, isPushHost, type Claimed } from '@/lib/notify';
import { SUPABASE_URL } from '@/lib/supabase/env';

export const maxDuration = 60;

function authorized(request: Request, secret: string): boolean {
  const got = Buffer.from(request.headers.get('authorization') ?? '');
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** 15분마다 스케줄 작업이 부른다: 지금 보낼 알림을 골라 Web Push로 보낸다 */
export async function POST(request: Request) {
  const { CRON_SECRET, SUPABASE_SECRET_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  if (!CRON_SECRET || !authorized(request, CRON_SECRET)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT || !publicKey) return NextResponse.json({ error: 'not configured' }, { status: 503 });

  const sb = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.rpc('claim_notifications');
  if (error) {
    console.error('claim_notifications', error.message);
    return NextResponse.json({ error: 'claim failed' }, { status: 500 });
  }

  const vapidDetails = { subject: VAPID_SUBJECT, publicKey, privateKey: VAPID_PRIVATE_KEY };
  const gone: string[] = [];
  const failed: string[] = [];
  let sent = 0;
  await Promise.all(
    (data as Claimed[]).map(async (n) => {
      const payload = JSON.stringify(compose(n));
      const ok = await Promise.all(
        (n.subs ?? []).map(async (s) => {
          if (!isPushHost(s.endpoint)) {
            gone.push(s.id);
            return false;
          }
          try {
            await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { vapidDetails, TTL: 3600, timeout: 10_000 });
            return true;
          } catch (e) {
            const status = e instanceof WebPushError ? e.statusCode : 0;
            // 404·410: 사용자가 앱을 지웠거나 알림을 껐다
            if (status === 404 || status === 410) gone.push(s.id);
            else console.error('push failed', status || (e instanceof Error ? e.message : e));
            return false;
          }
        }),
      );
      if (ok.some(Boolean)) sent++;
      else failed.push(n.id);
    }),
  );
  if (gone.length || failed.length) {
    const r = await sb.rpc('finish_notifications', { p_gone: gone, p_failed: failed });
    if (r.error) console.error('finish_notifications', r.error.message);
  }
  return NextResponse.json({ sent, failed: failed.length, gone: gone.length });
}
