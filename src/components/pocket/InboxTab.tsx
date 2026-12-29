'use client';

import Link from 'next/link';
import { useState } from 'react';
import { editable } from '@/lib/edit';
import { dowLabel, md, minutesLabel } from '@/lib/plan';
import { openMilestone } from '@/lib/pocket';
import { parseQuick } from '@/lib/quick-parse';
import { addDays } from '@/lib/schedule';
import { relTime } from '@/lib/social';
import type { InboxItem, Project } from '@/lib/types';
import { useApp } from '@/store/useApp';

const linkIn = (s: string) => s.match(/https?:\/\/[^\s<>"']+/)?.[0];

export default function InboxTab() {
  const inbox = useApp((s) => s.inbox);
  const projects = useApp((s) => s.projects);
  const drafts = useApp((s) => s.drafts);
  const usable = projects.filter((p) => editable(p) && openMilestone(p));
  return (
    <div className="pk-stack">
      <header>
        <h1>받은함</h1>
        <p className="muted pk-note">프로젝트를 고르면 퀘스트가 돼요. 적힌 시간·날짜는 알아서 읽어요.</p>
      </header>
      {drafts.length > 0 && (
        <section>
          <h2>착공을 기다리는 초안</h2>
          <ul className="pk-list">
            {drafts.map((d) => (
              <li key={d.id} className="card pk-draft">
                <Link href={`/import?draft=${d.id}`}>
                  <b>{d.projects.map((p) => p.title).join(', ')}</b>
                  <span className="muted pk-note">{relTime(d.at)} · 고치고 착공하기 ›</span>
                </Link>
                <button className="btn btn-ghost btn-sm" onClick={() => useApp.getState().discardDraft(d.id)}>지우기</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {inbox.length === 0 ? (
        <section className="card pk-empty"><p>비어 있어요. 떠오른 일을 ＋ 버튼으로 적어 두면 여기 모여요.</p></section>
      ) : (
        <ul className="pk-list">{inbox.map((i) => <Item key={i.id} item={i} projects={usable} />)}</ul>
      )}
    </div>
  );
}

function Item({ item, projects }: { item: InboxItem; projects: Project[] }) {
  const today = useApp((s) => s.today);
  const read = parseQuick(item.body, projects, today);
  const [pid, setPid] = useState(read.projectId ?? (projects.length === 1 ? projects[0].id : ''));
  const [when, setWhen] = useState<string>(read.date ?? read.due ?? '');
  const link = linkIn(item.body);
  const days = [...new Set([today, addDays(today, 1), ...(when ? [when] : [])])];
  return (
    <li className="card pk-inbox">
      <span className="pk-row-title" style={{ overflowWrap: 'anywhere' }}>{read.title}</span>
      <span className="muted pk-note">{relTime(item.at)}{item.source === 'share' ? ' · 공유로 담음' : item.source === 'mcp' ? ' · 내 AI가 담음' : ''}{read.minutes ? ` · ${minutesLabel(read.minutes)}` : ''}{link && <> · <a href={link} target="_blank" rel="noopener noreferrer">링크 열기</a></>}</span>
      <div className="pk-chips">
        {projects.map((p) => (
          <button key={p.id} className="pchip" aria-pressed={pid === p.id} onClick={() => setPid(pid === p.id ? '' : p.id)}><span className="pdot" style={{ background: p.color }} /><span className="ellipsis" style={{ maxWidth: 160 }}>{p.title}</span></button>
        ))}
      </div>
      {pid && (
        <div className="pk-chips">
          {days.map((d) => <button key={d} className="pchip" aria-pressed={when === d} onClick={() => setWhen(when === d ? '' : d)}>{d === today ? '오늘' : d === addDays(today, 1) ? '내일' : `${md(d)} ${dowLabel(d)}`}</button>)}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          className="btn btn-primary btn-sm"
          disabled={!pid}
          style={{ flex: 1, height: 40, opacity: pid ? 1 : 0.5 }}
          onClick={() => useApp.getState().triage(item.id, pid, { title: read.title, estimatedMinutes: read.minutes, ...(when && when === read.due ? { due: when } : { scheduledStart: when || undefined }) })}
        >
          퀘스트로 넣기
        </button>
        <button className="btn btn-ghost btn-sm" style={{ height: 40 }} onClick={() => useApp.getState().dismissInbox(item.id)}>지우기</button>
      </div>
    </li>
  );
}
