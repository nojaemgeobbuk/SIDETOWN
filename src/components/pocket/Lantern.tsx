'use client';

import { dowLabel } from '@/lib/plan';
import { lastDays, streak } from '@/lib/pocket';
import { litDays, useApp } from '@/store/useApp';

const GIFTS = [[7, '깃발'], [30, '분수'], [100, '시계탑']] as const;

/** 마을 등불(연속 기록): 하루 퀘스트 1개, 주 1회 쉬어도 이어진다 */
export default function Lantern() {
  const signals = useApp((s) => s.signals);
  const projects = useApp((s) => s.projects);
  const today = useApp((s) => s.today);
  const days = litDays({ signals, projects });
  const st = streak(days, today);
  const next = GIFTS.find(([n]) => st.best < n);
  return (
    <section className="card pk-lantern" aria-label={`마을 등불 ${st.current}일째`}>
      <div className="pk-lantern-head">
        <b>{st.current ? `등불 ${st.current}일째` : '오늘 첫 등불을 켜 보세요'}</b>
        <span className="muted pk-note">{next ? `${next[0]}일이면 마을에 ${next[1]}` : `최고 ${st.best}일`}</span>
      </div>
      <ol>
        {lastDays(days, today).map((d) => <li key={d.date} className={d.lit ? 'on' : ''} aria-label={`${dowLabel(d.date)}요일 ${d.lit ? '켜짐' : '꺼짐'}`}><i aria-hidden /><span aria-hidden>{d.date === today ? '오늘' : dowLabel(d.date)}</span></li>)}
      </ol>
      {st.current > 0 && <span className="muted pk-note">{st.restUsed ? '이번 주 쉬는 날을 썼어요. 내일은 하나만 해요.' : '한 주에 하루는 쉬어도 이어져요.'}</span>}
    </section>
  );
}
