'use client';

import { useEffect, useState } from 'react';
import { format, LENGTHS, remaining } from '@/focus/timer';
import { useFocus } from '@/focus/useFocus';
import { useApp } from '@/store/useApp';
import { IconPause, IconPlay } from '../icons';

/** 포켓의 집중 타이머 막대. 웹 집중 모드와 같은 타이머라 친구에게도 ‘집중 중’으로 보인다 */
export default function FocusBar() {
  const timer = useFocus((s) => s.timer);
  const ask = useFocus((s) => s.askDone);
  const questId = useFocus((s) => s.questId);
  const quest = useApp((s) => s.projects.flatMap((p) => p.quests).find((q) => q.id === (ask?.questId ?? questId)));
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const f = useFocus.getState();
  if (ask && quest && quest.status !== 'done') {
    return (
      <div className="pk-focus" role="status">
        <span className="ellipsis" style={{ flex: 1 }}>‘{quest.title}’ 끝났나요?</span>
        <button className="btn btn-primary btn-sm" onClick={() => { useApp.getState().toggleQuest(ask.projectId, ask.questId); f.dismissAsk(); }}>끝냈어요</button>
        <button className="btn btn-sm" onClick={() => f.dismissAsk()}>아직</button>
      </div>
    );
  }
  const left = remaining(timer, now);
  if (!now || (timer.endsAt === null && left >= LENGTHS[timer.mode])) return null;
  return (
    <div className="pk-focus">
      <b className="mono" style={{ color: timer.mode === 'focus' ? 'var(--amber)' : 'var(--mint)' }}>{format(left)}</b>
      <span className="ellipsis" style={{ flex: 1 }}>{timer.mode === 'focus' ? quest?.title ?? '집중' : '쉬는 시간'}</span>
      <button className="icon-btn" aria-label={timer.endsAt === null ? '이어서 하기' : '멈춤'} onClick={() => f.toggleRun()}>{timer.endsAt === null ? <IconPlay /> : <IconPause />}</button>
      <button className="btn btn-ghost btn-sm" onClick={() => f.setMode('focus')}>그만</button>
    </div>
  );
}
