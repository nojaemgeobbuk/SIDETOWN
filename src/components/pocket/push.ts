'use client';

import { live } from '@/lib/live';

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';
export const pushConfigured = !!KEY;

export type PushState = 'unsupported' | 'denied' | 'off' | 'on';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function pushState(): Promise<PushState> {
  if (!pushConfigured || !supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration('/');
  return (await reg?.pushManager.getSubscription()) ? 'on' : 'off';
}

/** 반드시 버튼을 누른 순간에 부른다(iOS는 그때만 권한을 물을 수 있다) */
export async function enablePush(): Promise<PushState> {
  if (!pushConfigured || !supported()) return 'unsupported';
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
  const reg = await navigator.serviceWorker.ready;
  const raw = atob(KEY.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(KEY.length / 4) * 4, '='));
  const options = { userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) };
  let sub: PushSubscription;
  try {
    sub = await reg.pushManager.subscribe(options);
  } catch (e) {
    // 예전 키로 만든 구독이 남아 있으면 새로 만든다
    const old = await reg.pushManager.getSubscription();
    if (!old) throw e;
    await old.unsubscribe();
    sub = await reg.pushManager.subscribe(options);
  }
  await live.savePush(sub.toJSON());
  return 'on';
}

export async function disablePush(): Promise<PushState> {
  const reg = await navigator.serviceWorker.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await live.deletePush(sub.endpoint);
    await sub.unsubscribe();
  }
  return 'off';
}
