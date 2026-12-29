'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { dowLabel, md, minutesLabel } from '@/lib/plan';
import { todayView, type TodayRef } from '@/lib/pocket';
import { activeProjects, useApp } from '@/store/useApp';
import BuildingImg from './BuildingImg';
import QuestRow from './QuestRow';

export default function TodayTab({ openProject, openInbox, openAdd }: { openProject: (id: string) => void; openInbox: () => void; openAdd: () => void; openSettings: () => void }) {
  const projects = useApp((s) => s.projects);
  const today = useApp((s) => s.today);
  const inbox = useApp((s) => s.inbox);
  const [cheer, setCheer] = useState<{ ref: TodayRef; at: number } | null>(null);
  const v = todayView(projects, today);
  const total = v.todo.length + v.done.length;
  const lit = v.done.length > 0;
  const none = activeProjects(projects).length === 0;

  useEffect(() => {
    if (!cheer) return;
    const t = setTimeout(() => setCheer(null), 1800);
    return () => clearTimeout(t);
  }, [cheer]);

  return (
    <div className="pk-stack">
      <section className={`pk-day${lit ? ' lit' : ''}`} aria-label="오늘 진행">
        <img src="/assets/town/lamp.png" alt="" width={44} height={64} className="pk-lamp" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <span className="muted pk-note">{md(today)} {dowLabel(today)}요일</span>
          <h1>{lit ? '가로등이 켜졌어요' : none ? '첫 건물을 지어 볼까요?' : '하나만 끝내면 불이 켜져요'}</h1>
          <div className="pk-bar" role="progressbar" aria-valuemin={0} aria-valuemax={Math.max(1, total)} aria-valuenow={v.done.length} aria-label={`오늘 ${total}개 중 ${v.done.length}개 완료`}>
            <span style={{ width: `${total ? (v.done.length / total) * 100 : 0}%` }} />
          </div>
          <span className="muted pk-note">{total ? `${v.done.length} / ${total} 퀘스트${v.todo.length ? ` · 남은 시간 ${minutesLabel(v.todo.reduce((s, t) => s + t.quest.estimatedMinutes, 0))}` : ' · 오늘 할 일을 다 했어요'}` : '오늘 잡아 둔 퀘스트가 없어요'}</span>
        </div>
        {cheer && (
          <div className="pk-hop" key={cheer.at} aria-hidden>
            <BuildingImg project={cheer.ref.project} size={84} />
            <b className="pixel">+10 XP</b>
          </div>
        )}
      </section>

      {v.todo.length > 0 && (
        <section aria-label="오늘 퀘스트">
          <ul className="pk-list">{v.todo.map((r) => <QuestRow key={r.quest.id} item={r} onDone={(ref) => setCheer({ ref, at: Date.now() })} />)}</ul>
          <p className="muted pk-hint">오른쪽으로 밀면 완료 · 왼쪽은 내일로 · 길게 누르면 집중</p>
        </section>
      )}

      {none ? (
        <section className="card pk-empty">
          <p>계획은 웹에서 천천히 세우고, 포켓에서는 기록하고 끝내기만 하면 돼요. 떠오른 일은 지금 받은함에 적어 둘 수 있어요.</p>
          <Link className="btn btn-primary" href="/">웹에서 첫 프로젝트 착공하기</Link>
          <button className="btn" onClick={openAdd}>한 줄 적어 두기</button>
        </section>
      ) : v.suggestions.length > 0 ? (
        <section>
          <h2>{v.todo.length ? '이것도 이어서 할 수 있어요' : '이어서 해 볼까요?'}</h2>
          <ul className="pk-list">{v.suggestions.slice(0, 4).map((r) => <QuestRow key={r.quest.id} item={r} onDone={(ref) => setCheer({ ref, at: Date.now() })} />)}</ul>
        </section>
      ) : v.todo.length === 0 && v.done.length === 0 && (
        <section className="card pk-empty">
          <p>다음 퀘스트를 한 줄로 적어 보세요. 15분짜리면 충분해요.</p>
          <button className="btn btn-primary" onClick={openAdd}>퀘스트 적기</button>
        </section>
      )}

      {inbox.length > 0 && <button className="card pk-link" onClick={openInbox}><span>받은함에 {inbox.length}개가 기다려요</span><span className="muted">정리하기</span></button>}

      {v.done.length > 0 && (
        <section>
          <h2>오늘 끝낸 일</h2>
          <ul className="pk-list">
            {v.done.map(({ project: p, quest: q }) => (
              <li key={q.id} className="pk-done">
                <button className="pk-check on" aria-label={`‘${q.title}’ 완료 취소`} onClick={() => useApp.getState().toggleQuest(p.id, q.id)}>✓</button>
                <button className="pk-row-body" onClick={() => openProject(p.id)}><span className="pk-row-title">{q.title}</span><span className="pk-row-meta"><span className="ellipsis">{p.title}</span></span></button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
