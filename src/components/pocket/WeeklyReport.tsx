'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { dowLabel, md, minutesLabel } from '@/lib/plan';
import { weeklyReport } from '@/lib/pocket';
import { addDays } from '@/lib/schedule';
import { useApp } from '@/store/useApp';
import Sheet from './Sheet';

/** 주간 리포트: 한 일·밀린 일을 보고 다음 주 퀘스트에 날짜를 정한다 */
export default function WeeklyReport({ onClose }: { onClose: () => void }) {
  const projects = useApp((s) => s.projects);
  const today = useApp((s) => s.today);
  const r = weeklyReport(projects, today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(r.to, i + 1));
  useEffect(() => {
    useApp.getState().logEvent('weekly_report_view');
    const t = setTimeout(() => void useApp.getState().reload(), 1200);
    return () => clearTimeout(t);
  }, []);
  const plan = [...r.overdue, ...r.next];
  return (
    <Sheet title={`${md(r.from)} ~ ${md(r.to)} 주간 리포트`} onClose={onClose}>
      <div className="pk-stack">
        <p style={{ fontSize: 17 }}>{r.done.length ? <>퀘스트 <b>{r.done.length}개</b>, {minutesLabel(r.doneMinutes)}만큼 마을을 키웠어요.</> : '이번 주는 쉬어 갔어요. 다음 주에 하나만 골라 볼까요?'}</p>
        {r.done.length > 0 && <ul className="pk-plain">{r.done.slice(0, 8).map(({ project: p, quest: q }) => <li key={q.id}><span className="pdot" style={{ background: p.color }} /> {q.title}</li>)}</ul>}
        {plan.length > 0 && (
          <section>
            <h2>다음 주에 할 날을 골라 주세요</h2>
            <ul className="pk-list">
              {plan.slice(0, 8).map(({ project: p, quest: q }) => (
                <li key={q.id} className="card pk-inbox">
                  <span><b style={{ fontSize: 14 }}>{q.title}</b><span className="muted pk-note"> · {p.title}{q.due && q.due < today ? <span style={{ color: 'var(--coral)' }}> · 밀림</span> : ''}</span></span>
                  <div className="pk-week">
                    {days.map((d) => <button key={d} aria-pressed={q.scheduledStart === d} aria-label={`${md(d)} ${dowLabel(d)}요일`} onClick={() => useApp.getState().updateQuest(p.id, q.id, { scheduledStart: d, ...(q.due && q.due < d ? { due: d } : {}) })}>{dowLabel(d)}</button>)}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        <Link className="btn" href="/plan?view=week" style={{ textDecoration: 'none' }}>웹에서 계획 다듬기</Link>
      </div>
    </Sheet>
  );
}
