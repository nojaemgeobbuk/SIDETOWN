'use client';

import { useState } from 'react';
import Link from 'next/link';
import { editable } from '@/lib/edit';
import { md } from '@/lib/plan';
import { nextQuest } from '@/lib/pocket';
import { actualProgress, buildingStage, expectedProgress, health } from '@/lib/schedule';
import { STAGE_NAMES } from '@/lib/templates';
import type { Milestone, Project } from '@/lib/types';
import { activeProjects, useApp } from '@/store/useApp';
import { IconChevron } from '../icons';
import Voyage from '../Voyage';
import BuildingImg from './BuildingImg';
import QuestRow from './QuestRow';

export default function ProjectsTab({ projectId, setProjectId, addTo }: { projectId: string | null; setProjectId: (id: string | null) => void; addTo: (id: string) => void }) {
  const projects = useApp((s) => s.projects);
  const today = useApp((s) => s.today);
  const list = activeProjects(projects);
  const cur = list.find((p) => p.id === projectId);
  if (cur) return <Detail p={cur} back={() => setProjectId(null)} addTo={addTo} />;
  return (
    <div className="pk-stack">
      <h1>프로젝트</h1>
      {list.map((p) => {
        const next = nextQuest(p);
        return (
          <button key={p.id} className="card pk-project" onClick={() => setProjectId(p.id)}>
            <BuildingImg project={p} size={72} />
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <b className="ellipsis">{p.title}</b>
              <Voyage progress={actualProgress(p)} expected={expectedProgress(p, today)} color={p.color} health={health(p, today)} width={170} height={30} />
              <span className="muted pk-note ellipsis">{p.status === 'demolishing' ? '철거 중' : p.status === 'paused' ? '항해 쉬는 중' : p.status === 'completed' ? '완공' : next ? `다음 · ${next.title}` : '다음 퀘스트를 적어 주세요'}</span>
            </span>
            <IconChevron />
          </button>
        );
      })}
      <Link className="btn" href="/import">＋ 새 프로젝트</Link>
    </div>
  );
}

function Detail({ p, back, addTo }: { p: Project; back: () => void; addTo: (id: string) => void }) {
  const today = useApp((s) => s.today);
  const can = editable(p);
  return (
    <div className="pk-stack">
      <button className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start', paddingLeft: 0 }} onClick={back}>‹ 프로젝트</button>
      <header style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <BuildingImg project={p} size={92} />
        <div style={{ minWidth: 0 }}>
          <h1 style={{ overflowWrap: 'anywhere' }}>{p.title}</h1>
          <span className="muted pk-note">{STAGE_NAMES[buildingStage(p)]} · 진행 {actualProgress(p)}% · 목표 {md(p.target)}</span>
        </div>
      </header>
      {p.condition === 'decayed' && <div className="notice warn">건물이 낡았어요. 퀘스트 하나를 끝내면 다시 불이 켜져요.</div>}
      {can && <button className="btn" onClick={() => addTo(p.id)}>＋ 이 프로젝트에 퀘스트 적기</button>}
      {p.milestones.map((m, i) => <MilestoneBlock key={m.id} p={p} m={m} index={i} can={can} today={today} />)}
      <Link className="muted pk-note" href={`/plan?project=${p.id}`}>날짜 조정·긴 계획은 웹의 계획 화면에서 ›</Link>
    </div>
  );
}

function MilestoneBlock({ p, m, index, can, today }: { p: Project; m: Milestone; index: number; can: boolean; today: string }) {
  const [evidence, setEvidence] = useState('');
  const qs = p.quests.filter((q) => q.milestoneId === m.id);
  const left = qs.filter((q) => q.status !== 'done');
  const doneCount = qs.length - left.length;
  const [open, setOpen] = useState(m.status === 'active');
  return (
    <section className="card pk-ms">
      <button className="pk-ms-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="mono muted">{String(index + 1).padStart(2, '0')}</span>
        <b style={{ flex: 1, textAlign: 'left', color: m.status === 'completed' ? 'var(--mint)' : undefined }}>{m.title}</b>
        <span className="muted pk-note">{m.status === 'completed' ? '완료' : `${md(m.target)}${qs.length ? ` · ${doneCount}/${qs.length}` : ''}`}</span>
      </button>
      {open && (
        <div className="pk-ms-body">
          {m.criteria && <span className="muted pk-note">완료 기준 · {m.criteria}</span>}
          {left.length > 0 && <ul className="pk-list">{left.map((q) => <QuestRow key={q.id} showProject={false} item={{ project: p, quest: q, lateDays: q.due && q.due < today ? Math.round((Date.parse(today) - Date.parse(q.due)) / 86_400_000) : 0 }} />)}</ul>}
          {m.evidence && <span className="pk-note">{m.evidence}</span>}
          {can && m.status === 'active' && left.length === 0 && (
            <form className="pk-stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); if (evidence.trim()) useApp.getState().completeMilestone(p.id, m.id, evidence.trim()); }}>
              <label className="flabel" htmlFor={`ev-${m.id}`}>{qs.length ? '남은 퀘스트가 없어요. ' : ''}무엇이 끝났는지 한 줄로 남기면 건물이 자라요</label>
              <input id={`ev-${m.id}`} className="input" value={evidence} maxLength={500} onChange={(e) => setEvidence(e.target.value)} placeholder="예: 초고 12편 완성, 폴더 링크" />
              <button className="btn btn-primary" disabled={!evidence.trim()} style={{ opacity: evidence.trim() ? 1 : 0.5 }}>중간 목표 완료</button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
