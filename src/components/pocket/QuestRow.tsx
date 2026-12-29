'use client';

import { useRef, useState } from 'react';
import { useFocus } from '@/focus/useFocus';
import { minutesLabel } from '@/lib/plan';
import type { TodayRef } from '@/lib/pocket';
import { useApp } from '@/store/useApp';

const TRIGGER = 88;
const HOLD_MS = 500;

/** 이 퀘스트로 집중 타이머 시작 */
export function startFocus(projectId: string, questId: string) {
  const f = useFocus.getState();
  f.setTarget(projectId, questId);
  if (f.timer.mode !== 'focus') f.setMode('focus');
  if (useFocus.getState().timer.endsAt === null) useFocus.getState().toggleRun();
  useApp.getState().startWork(projectId, questId);
  navigator.vibrate?.(15);
}

/**
 * 퀘스트 한 줄. 오른쪽으로 밀면 완료, 왼쪽으로 밀면 내일로, 길게 누르면 집중 타이머.
 * 같은 일을 모두 버튼으로도 할 수 있다(한 번 누르면 버튼이 열린다).
 */
export default function QuestRow({ item, onDone, showProject = true }: { item: TodayRef; onDone?: (r: TodayRef) => void; showProject?: boolean }) {
  const { project: p, quest: q, lateDays } = item;
  const [dx, setDx] = useState(0);
  const [open, setOpen] = useState(false);
  const start = useRef<{ x: number; y: number; id: number; axis: 'x' | 'y' | null } | null>(null);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moved = useRef(false);

  const done = () => {
    useApp.getState().toggleQuest(p.id, q.id);
    navigator.vibrate?.(20);
    onDone?.(item);
  };
  const tomorrow = () => {
    if (useApp.getState().toTomorrow(p.id, q.id)) useApp.getState().notify(`‘${q.title}’를 내일로 옮겼어요`);
  };
  const clearHold = () => {
    if (hold.current) clearTimeout(hold.current);
    hold.current = null;
  };

  return (
    <li className="pk-row-wrap">
      <span className="pk-under done" aria-hidden style={{ opacity: dx > 0 ? 1 : 0 }}>완료</span>
      <span className="pk-under later" aria-hidden style={{ opacity: dx < 0 ? 1 : 0 }}>내일로</span>
      <div
        className={`pk-row${q.status === 'doing' ? ' doing' : ''}`}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: start.current ? 'none' : undefined, borderLeftColor: p.color }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          if ((e.target as HTMLElement).closest('[data-stop]')) return;
          start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, axis: null };
          moved.current = false;
          clearHold();
          hold.current = setTimeout(() => {
            moved.current = true;
            start.current = null;
            setDx(0);
            startFocus(p.id, q.id);
          }, HOLD_MS);
        }}
        onPointerMove={(e) => {
          const s = start.current;
          if (!s) return;
          const x = e.clientX - s.x;
          const y = e.clientY - s.y;
          if (!s.axis && Math.hypot(x, y) > 10) {
            s.axis = Math.abs(x) > Math.abs(y) ? 'x' : 'y';
            clearHold();
            moved.current = true;
            if (s.axis === 'x') e.currentTarget.setPointerCapture(s.id);
          }
          if (s.axis === 'x') setDx(Math.max(-140, Math.min(140, x)));
        }}
        onPointerUp={() => {
          clearHold();
          const s = start.current;
          start.current = null;
          if (s?.axis === 'x') {
            if (dx > TRIGGER) done();
            else if (dx < -TRIGGER) tomorrow();
          }
          setDx(0);
        }}
        onPointerCancel={() => {
          clearHold();
          start.current = null;
          setDx(0);
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <button data-stop className="pk-check" aria-label={`‘${q.title}’ 완료`} onClick={done} />
        <button className="pk-row-body" aria-expanded={open} onClick={() => !moved.current && setOpen(!open)}>
          <span className="pk-row-title">{q.title}</span>
          <span className="pk-row-meta">
            {showProject && <span className="ellipsis">{p.title}</span>}
            <span>{minutesLabel(q.estimatedMinutes)}</span>
            {q.status === 'doing' && <span style={{ color: 'var(--amber)' }}>하는 중</span>}
            {lateDays > 0 && <span style={{ color: 'var(--coral)' }}>{lateDays}일 지남</span>}
          </span>
        </button>
      </div>
      {open && (
        <div className="pk-row-actions">
          <button className="btn btn-sm" onClick={() => { startFocus(p.id, q.id); setOpen(false); }}>집중 시작</button>
          <button className="btn btn-sm" onClick={() => { tomorrow(); setOpen(false); }}>내일로</button>
          {q.note && <span className="muted pk-note">{q.note}</span>}
        </div>
      )}
    </li>
  );
}
