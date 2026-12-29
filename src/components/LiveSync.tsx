'use client';

import { useEffect, useRef } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useApp, type Mode, type Presence } from '@/store/useApp';
import { focusPresence, useFocus } from '@/focus/useFocus';

/**
 * 앱 시작(데모/서버 모드)과 실시간 동기화.
 *  - 쪽지·프로젝트 표 변화 → 다시 불러오기(RLS가 볼 수 있는 행만 보내 준다)
 *  - Presence: 접속·집중 상태와 작업 중인 건물. 저장하지 않는 휘발성 정보
 *  - 집중 타이머 시계: 어느 화면에 있든 구간이 끝나면 다음 구간으로 넘기고 알린다
 *  집중 구간이 돌아가는 동안에는 쪽지 알림을 띄우지 않는다(기획서 13.5)
 */
export default function LiveSync({ mode, meId }: { mode: Mode; meId?: string; presence?: Presence }) {
  const townId = useApp((s) => s.townId);
  const timer = useFocus((s) => s.timer);
  const focusProject = useFocus((s) => s.projectId);
  const workPlot = useApp((s) => s.projects.find((p) => p.id === focusProject)?.plotId);
  const presence: Presence = focusPresence({ timer, projectId: focusProject }, () => workPlot);
  const presenceRef = useRef(presence);
  const channelRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    useApp.getState().boot({ mode, meId });
    // 철거 1시간이 끝났는지 30초마다 확인
    const t = setInterval(() => useApp.getState().tickClock(), 30_000);
    return () => clearInterval(t);
  }, [mode, meId]);

  // 집중 타이머 시계(화면과 무관하게 하나)
  useEffect(() => {
    useFocus.getState().hydrate();
    const t = setInterval(() => useFocus.getState().tick(), 500);
    const unsub = useFocus.subscribe((s, prev) => {
      if (!s.lastFinished || s.lastFinished === prev.lastFinished || s.open) return;
      // 집중 화면 밖에 있을 때만 알림(안에서는 화면이 직접 보여 준다)
      useApp.getState().notify(s.lastFinished.mode === 'focus' ? '집중 25분 끝! 쉬는 시간이에요' : '쉬는 시간 끝 · 다음 집중을 시작했어요', 'good');
    });
    return () => {
      clearInterval(t);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (mode !== 'live' || !townId || !meId) return;
    const sb = supabaseBrowser();
    let timer: ReturnType<typeof setTimeout> | null = null;
    const reloadSoon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void useApp.getState().reload(), 300);
    };

    const db = sb
      .channel(`db:${townId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
        const m = payload.new as { sender_id: string; recipient_id: string | null };
        reloadSoon();
        if (m.sender_id === meId || presenceRef.current.status === 'focus') return;
        const s = useApp.getState();
        const name = s.friends.find((f) => f.id === m.sender_id)?.name ?? '이웃';
        if (m.recipient_id === meId) s.notify(`${name}님이 쪽지를 남겼어요`, 'info');
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects' }, reloadSoon)
      // 친구가 공용 건물을 옮겼을 때
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'towns' }, reloadSoon)
      .subscribe();
    // 포켓·다른 기기에서 받은함이 바뀌었을 때(본인 행만 온다). v2.0 마이그레이션 전이면 이 구독만 실패하도록 채널을 나눈다
    const box = sb.channel(`inbox:${meId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'inbox_items' }, reloadSoon).subscribe();
    const pres = sb.channel(`presence:${townId}`, { config: { presence: { key: meId } } });
    pres
      .on('presence', { event: 'sync' }, () => {
        const state = pres.presenceState<Presence>();
        const byUser: Record<string, Presence> = {};
        for (const [uid, metas] of Object.entries(state)) {
          const last = metas.at(-1);
          if (last && uid !== meId) byUser[uid] = { status: last.status, plotId: last.plotId, since: last.since };
        }
        useApp.getState().applyPresence(byUser);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void pres.track(presenceRef.current);
      });
    channelRef.current = pres;

    return () => {
      if (timer) clearTimeout(timer);
      channelRef.current = null;
      void sb.removeChannel(db);
      void sb.removeChannel(box);
      void sb.removeChannel(pres);
    };
  }, [mode, meId, townId]);

  // 첫 마을을 불러오는 데 실패해도 연결이 돌아오면 다시 시도한다
  useEffect(() => {
    if (mode !== 'live' || !meId) return;
    const reload = () => void useApp.getState().reload();
    const back = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('online', reload);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('online', reload);
    };
  }, [mode, meId]);

  // 상태가 바뀌면(예: 집중 중인 건물 변경) 다시 알린다
  useEffect(() => {
    presenceRef.current = presence;
    void channelRef.current?.track(presence);
  }, [presence.status, presence.plotId, presence.since]); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}
