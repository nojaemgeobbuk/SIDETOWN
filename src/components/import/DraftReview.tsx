'use client';

import Link from 'next/link';
import { useState } from 'react';
import { countEdits, draftError, removeMilestone, rescale, splitMilestone, splitQuest, type DraftProject } from '@/lib/import-plan';
import type { Draft } from '@/lib/live';
import { md, minutesLabel } from '@/lib/plan';
import { daysBetween } from '@/lib/schedule';
import { BUILDING_INFO } from '@/lib/templates';
import type { BuildingType } from '@/lib/types';
import { useApp } from '@/store/useApp';

const Guess = () => <span className="im-guess">추정</span>;

/** 초안 검토: 추정한 곳만 도드라지게 보여 주고, 고친 뒤 직접 착공한다 */
export default function DraftReview({ draft, fixes, onRestart }: { draft: Draft; fixes: string[]; onRestart: () => void }) {
  const [built, setBuilt] = useState<Record<string, string>>(draft.accepted);
  const [edited, setEdited] = useState<DraftProject[]>(draft.projects);
  const [at, setAt] = useState(() => Math.max(0, draft.projects.findIndex((_, i) => !(i in draft.accepted))));
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const p = edited[at];
  const set = (next: DraftProject) => setEdited(edited.map((x, i) => (i === at ? next : x)));

  if (String(at) in built) {
    const rest = edited.findIndex((_, i) => !(i in built));
    return (
      <section className="im-built">
        <img src={`/assets/town/${p.building}-s0.png`} alt="" width={220} height={220} />
        <h1>‘{p.title}’ 착공했어요</h1>
        <p className="muted">첫 퀘스트{p.quests[0] ? ` ‘${p.quests[0].title}’` : ''}를 끝내면 공사가 시작돼요.</p>
        {rest >= 0 && <button className="btn btn-primary" onClick={() => setAt(rest)}>다음 초안 ‘{edited[rest].title}’ 보기</button>}
        <Link className={`btn${rest >= 0 ? '' : ' btn-primary'}`} href="/pocket">오늘 퀘스트 보기</Link>
        <Link className="btn" href="/">마을에서 보기</Link>
        {rest < 0 && <button className="btn btn-ghost btn-sm" onClick={onRestart}>프로젝트 하나 더 만들기</button>}
      </section>
    );
  }

  const error = draftError(p);
  const guessed = Number(p.targetGuessed) + Number(p.buildingGuessed) + p.milestones.filter((m) => m.guessed).length + p.quests.filter((q) => q.guessed).length;
  const weeks = Math.max(1, Math.round(daysBetween(p.start, p.target) / 7));
  const setMs = (i: number, patch: Partial<DraftProject['milestones'][number]>) => set({ ...p, milestones: p.milestones.map((m, k) => (k === i ? { ...m, ...patch, guessed: false } : m)) });
  const setQ = (i: number, patch: Partial<DraftProject['quests'][number]>) => set({ ...p, quests: p.quests.map((q, k) => (k === i ? { ...q, ...patch, guessed: false } : q)) });
  const actions = (key: string, split: () => void, remove: (() => void) | null) => (
    <div className="im-actions">
      <button className="btn btn-sm" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>{open === key ? '닫기' : '고치기'}</button>
      <button className="btn btn-sm" onClick={() => { split(); setOpen(null); }}>더 잘게</button>
      {remove && <button className="btn btn-sm" onClick={() => { remove(); setOpen(null); }}>빼기</button>}
    </div>
  );

  return (
    <section className="pk-stack">
      {edited.length > 1 && (
        <div className="pk-chips" role="group" aria-label="초안 고르기">
          {edited.map((x, i) => <button key={i} className="pchip" aria-pressed={i === at} onClick={() => { setAt(i); setOpen(null); }}>{String(i) in built ? '✓ ' : ''}{x.title}</button>)}
        </div>
      )}
      <div className="im-head">
        <img src={`/assets/town/${p.building}-s3.png`} alt="" width={96} height={96} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <input className="input im-title" value={p.title} maxLength={60} aria-label="프로젝트 이름" onChange={(e) => set({ ...p, title: e.target.value })} />
          <p className="pk-note">{p.weeklyHours ? `일주일에 ${p.weeklyHours}시간씩 ${weeks}주, 약 ${Math.round(p.weeklyHours * weeks)}시간을 들여 ` : `${weeks}주 동안 `}<b>{md(p.target)}</b>에 끝나요</p>
        </div>
      </div>
      <p className="muted pk-note">{guessed ? <><Guess /> 표시 {guessed}곳은 자료에 없어 짐작한 값이에요. 거기만 확인하면 돼요.</> : '모두 자료에서 찾거나 직접 정한 값이에요.'}</p>
      {fixes.length > 0 && <details className="im-fixes"><summary>자동으로 고친 것 {fixes.length}개</summary><ul>{fixes.map((f) => <li key={f}>{f}</li>)}</ul></details>}

      <div className="im-grid">
        <div className="im-q">
          <span className="flabel">건물 {p.buildingGuessed && <Guess />}</span>
          <div className="pk-chips">{(Object.keys(BUILDING_INFO) as BuildingType[]).map((b) => <button key={b} className="pchip" aria-pressed={p.building === b} onClick={() => set({ ...p, building: b, buildingGuessed: false })}>{BUILDING_INFO[b].name}</button>)}</div>
        </div>
        <label className="im-q"><span className="flabel">끝났다고 말할 수 있는 순간</span><input className="input" value={p.goal} maxLength={200} placeholder="비워 두면 기본 문장을 넣어요" onChange={(e) => set({ ...p, goal: e.target.value })} /></label>
        <div className="im-dates">
          <label className="im-q"><span className="flabel">시작일</span><input className="input" type="date" value={p.start} onChange={(e) => e.target.value && set(rescale(p, e.target.value, p.target))} /></label>
          <label className="im-q"><span className="flabel">목표일 {p.targetGuessed && <Guess />}</span><input className="input" type="date" value={p.target} min={p.start} onChange={(e) => e.target.value && set(rescale(p, p.start, e.target.value))} /></label>
        </div>
        <span className="muted pk-note">날짜를 바꾸면 아래 마감일도 비율대로 따라와요.</span>
      </div>

      <div>
        <h2>중간 목표 {p.milestones.length}개 · 하나 끝낼 때마다 건물이 자라요</h2>
        <ol className="pk-list">
          {p.milestones.map((m, i) => (
            <li key={i} className={`card im-item${m.guessed ? ' guessed' : ''}`}>
              <div className="im-line"><span className="mono muted">{String(i + 1).padStart(2, '0')}</span><b>{m.title}</b><span className="muted">~{md(m.target)}</span>{m.guessed && <Guess />}</div>
              {m.criteria && open !== `m${i}` && <span className="muted pk-note">{m.criteria}</span>}
              {open === `m${i}` && (
                <div className="im-edit">
                  <input className="input" value={m.title} maxLength={80} aria-label="중간 목표 이름" onChange={(e) => setMs(i, { title: e.target.value })} />
                  <input className="input" value={m.criteria} maxLength={200} aria-label="완료 기준" placeholder="무엇을 보면 끝났다고 할 수 있나요?" onChange={(e) => setMs(i, { criteria: e.target.value })} />
                  <input className="input" type="date" value={m.target} min={i ? p.milestones[i - 1].target : p.start} max={p.target} aria-label="마감일" onChange={(e) => e.target.value && setMs(i, { target: e.target.value })} />
                </div>
              )}
              {actions(`m${i}`, () => p.milestones.length < 12 && set(splitMilestone(p, i)), p.milestones.length > 1 ? () => set(removeMilestone(p, i)) : null)}
            </li>
          ))}
        </ol>
      </div>

      <div>
        <h2>첫 퀘스트</h2>
        <ul className="pk-list">
          {p.quests.map((q, i) => (
            <li key={i} className={`card im-item${q.guessed ? ' guessed' : ''}`}>
              <div className="im-line"><b>{q.title}</b><span className="muted">{minutesLabel(q.minutes)}{q.due ? ` · ~${md(q.due)}` : ''}</span>{q.guessed && <Guess />}</div>
              {open === `q${i}` && (
                <div className="im-edit">
                  <input className="input" value={q.title} maxLength={80} aria-label="퀘스트 이름" onChange={(e) => setQ(i, { title: e.target.value })} />
                  <div className="pk-chips">{[15, 30, 45, 60, 90].map((n) => <button key={n} className="pchip" aria-pressed={q.minutes === n} onClick={() => setQ(i, { minutes: n })}>{n}분</button>)}</div>
                  <input className="input" type="date" value={q.due ?? ''} min={p.start} max={p.target} aria-label="마감일" onChange={(e) => setQ(i, { due: e.target.value || undefined })} />
                </div>
              )}
              {actions(`q${i}`, () => set(splitQuest(p, i)), () => set({ ...p, quests: p.quests.filter((_, k) => k !== i) }))}
            </li>
          ))}
        </ul>
        <button className="btn btn-ghost btn-sm" onClick={() => { set({ ...p, quests: [...p.quests, { title: '', minutes: 30, milestone: 0, guessed: false }] }); setOpen(`q${p.quests.length}`); }}>＋ 퀘스트 더하기</button>
      </div>

      {p.evidence.length > 0 && <details className="im-fixes"><summary>이렇게 읽은 근거</summary><ul>{p.evidence.map((e) => <li key={e}>{e}</li>)}</ul></details>}

      <div className="im-foot">
        {error && <span role="alert" className="pk-note" style={{ color: 'var(--coral)' }}>{error}</span>}
        <button
          className="btn btn-primary"
          disabled={!!error || busy}
          style={{ opacity: error ? 0.5 : 1 }}
          onClick={async () => {
            setBusy(true);
            const id = await useApp.getState().acceptDraft(draft.id, at, p, countEdits(draft.projects[at], p));
            setBusy(false);
            if (id) setBuilt({ ...built, [at]: id });
          }}
        >
          {busy ? '착공 중…' : '착공하기'}
        </button>
      </div>
    </section>
  );
}
