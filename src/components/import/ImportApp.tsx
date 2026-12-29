'use client';

import '../pocket/pocket.css';
import './import.css';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { decodeHash, fromQuestions, guessBuilding, readPlanText, type DraftProject, type ReadResult } from '@/lib/import-plan';
import { askSentence, forAiGuide } from '@/lib/for-ai';
import type { DraftResponse } from '@/lib/plan-draft';
import type { Draft, DraftSource } from '@/lib/live';
import { addDays } from '@/lib/schedule';
import { BUILDING_INFO } from '@/lib/templates';
import type { BuildingType } from '@/lib/types';
import { useApp, type Mode } from '@/store/useApp';
import { Toaster } from '../AppChrome';
import LiveSync from '../LiveSync';
import DraftReview from './DraftReview';

const STASH = 'sidetown-import';
const STASH_MS = 24 * 60 * 60 * 1000;

function stash(text: string) {
  try {
    localStorage.setItem(STASH, JSON.stringify({ text, at: Date.now() }));
  } catch {
    /* 저장할 수 없으면 로그인 뒤 다시 붙여넣는다 */
  }
}
function takeStash(): string {
  try {
    const v = JSON.parse(localStorage.getItem(STASH) ?? 'null');
    localStorage.removeItem(STASH);
    return v && Date.now() - v.at < STASH_MS ? String(v.text) : '';
  } catch {
    return '';
  }
}

type Step = 'pick' | 'questions' | 'ai';

export default function ImportApp({ gate, mode, meId, draftId }: { gate: 'ok' | 'login' | 'town'; mode: Mode; meId?: string; draftId?: string }) {
  const [step, setStep] = useState<Step>('pick');
  const [pasted, setPasted] = useState('');
  const [draft, setDraft] = useState<{ d: Draft; fixes: string[] } | null>(null);
  const [holding, setHolding] = useState(false);
  const ready = useApp((s) => s.booted && (s.mode === 'demo' || !!s.townId));
  const saved = useApp((s) => (draftId ? s.drafts.find((d) => d.id === draftId) : undefined));

  // 링크로 들어온 내용: 이 기기에만 담고 주소에서는 지운다(뒤로 가기·공유로 새지 않게)
  useEffect(() => {
    const read = () => {
      const text = decodeHash(window.location.hash);
      if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search);
      if (gate !== 'ok') {
        if (text) stash(text);
        setHolding(!!text || !!localStorage.getItem(STASH));
        return;
      }
      const t = text || takeStash();
      if (!t) return;
      setPasted(t);
      setStep('ai');
      setDraft(null);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [gate]);

  // 받은함에서 고른 초안을 연다. 착공해 목록에서 빠져도 화면은 그대로 둔다
  useEffect(() => {
    if (saved) setDraft((cur) => cur ?? { d: saved, fixes: [] });
  }, [saved]);

  const open = async (projects: DraftProject[], source: DraftSource, fixes: string[] = []) => {
    const d = await useApp.getState().saveDraft(projects, source);
    if (d) setDraft({ d, fixes });
    return !!d;
  };
  const restart = () => {
    setDraft(null);
    setPasted('');
    setStep('pick');
    window.history.replaceState(null, '', '/import');
  };

  return (
    <div className="pocket">
      {gate === 'ok' && <LiveSync mode={mode} meId={meId} />}
      <header className="pk-top im-top">
        <Link href="/pocket" className="brand">SIDETOWN</Link>
        <span style={{ flex: 1 }} />
        {gate === 'ok' && (draft || step !== 'pick') && <button className="btn btn-ghost btn-sm" onClick={restart}>처음으로</button>}
      </header>
      <main className="pk-main">
        {gate !== 'ok' ? (
          <section className="pk-stack">
            <h1>{holding ? '계획을 받아 뒀어요' : '초안으로 프로젝트 시작하기'}</h1>
            <p className="muted">{holding ? '내용은 이 기기에만 있어요. ' : ''}{gate === 'login' ? '로그인하면 바로 이어서 고칠 수 있어요.' : '마을을 만들면 바로 이어서 고칠 수 있어요.'}</p>
            <a className="btn btn-primary" href={gate === 'login' ? '/login?next=/import' : '/onboarding?next=/import'}>{gate === 'login' ? '로그인하고 이어서 하기' : '내 마을 만들기'}</a>
          </section>
        ) : !ready ? (
          <div className="pk-stack" aria-busy="true" aria-label="불러오는 중"><span className="pk-skel" style={{ height: 120 }} /></div>
        ) : draft ? (
          <DraftReview key={draft.d.id} draft={draft.d} fixes={draft.fixes} onRestart={restart} />
        ) : step === 'questions' ? (
          <Questions onDraft={(p) => open([p], 'questions')} />
        ) : step === 'ai' ? (
          <MyAi initial={pasted} onDraft={(r) => open(r.projects, 'my_ai', r.fixes)} />
        ) : (
          <section className="pk-stack">
            <div>
              <h1>계획은 쓰지 말고 고치기만 하세요</h1>
              <p className="muted pk-note">어느 쪽이든 초안이 먼저 나와요. 착공은 직접 눌러야 시작돼요.</p>
            </div>
            <button className="card im-pick" onClick={() => setStep('questions')}><b>질문 3개로 시작</b><span className="muted">무엇을, 언제까지, 일주일에 몇 시간. 아직 머릿속에만 있을 때</span></button>
            <button className="card im-pick" onClick={() => setStep('ai')}><b>내 AI로 정리하기</b><span className="muted">ChatGPT·Claude·Gemini에 이미 나눈 대화나 기획안이 있을 때</span></button>
          </section>
        )}
      </main>
      <Toaster />
    </div>
  );
}

// ───────── 입구 A ─────────

function Questions({ onDraft }: { onDraft: (p: DraftProject) => Promise<boolean> }) {
  const today = useApp((s) => s.today);
  const [title, setTitle] = useState('');
  const [picked, setPicked] = useState<BuildingType | null>(null);
  const [target, setTarget] = useState(addDays(today, 90));
  const [touched, setTouched] = useState(false);
  const [hours, setHours] = useState(5);
  const [busy, setBusy] = useState(false);
  const guess = guessBuilding(title);
  const building = picked ?? guess ?? 'workshop';
  const ok = !!title.trim() && target > today;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    try {
      const res = await fetch('/api/plans/draft', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title, building, today, target, hoursPerWeek: hours }) });
      if (!res.ok) throw new Error(String(res.status));
      const d = (await res.json()) as DraftResponse & { limited?: boolean };
      if (d.source === 'template') useApp.getState().notify(d.limited ? '오늘 AI 초안을 많이 받아 기본 템플릿으로 만들었어요' : '지금은 AI를 쓸 수 없어 기본 템플릿으로 만들었어요');
      await onDraft(fromQuestions({ title: title.trim(), building, buildingGuessed: !picked, start: today, target, targetGuessed: !touched, weeklyHours: hours }, d));
    } catch {
      useApp.getState().notify('초안을 받지 못했어요. 연결을 확인하고 다시 눌러 주세요', 'warn');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="pk-stack im-form" onSubmit={submit}>
      <label className="im-q">
        <h1>무엇을 만드나요?</h1>
        <input className="input" autoFocus value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} placeholder="예: 첫 에세이집 독립출판" />
      </label>
      <div className="pk-chips" role="group" aria-label="건물">
        {(Object.keys(BUILDING_INFO) as BuildingType[]).map((b) => <button type="button" key={b} className="pchip" aria-pressed={building === b} onClick={() => setPicked(b)}>{BUILDING_INFO[b].name}<span className="muted">{BUILDING_INFO[b].examples.split('·')[0]}</span></button>)}
      </div>
      <div className="im-q">
        <h1>언제까지요?</h1>
        <div className="pk-chips">
          {([['한 달', 30], ['세 달', 90], ['여섯 달', 180]] as const).map(([label, n]) => <button type="button" key={n} className="pchip" aria-pressed={target === addDays(today, n)} onClick={() => { setTarget(addDays(today, n)); setTouched(true); }}>{label}</button>)}
          <input className="input im-date" type="date" aria-label="목표일 직접 고르기" value={target} min={addDays(today, 1)} onChange={(e) => { setTarget(e.target.value); setTouched(true); }} />
        </div>
      </div>
      <div className="im-q">
        <h1>일주일에 몇 시간 쓸 수 있나요?</h1>
        <div className="pk-chips">{[2, 3, 5, 8, 12].map((n) => <button type="button" key={n} className="pchip" aria-pressed={hours === n} onClick={() => setHours(n)}>{n}시간</button>)}</div>
      </div>
      <button className="btn btn-primary" disabled={!ok || busy} style={{ opacity: ok ? 1 : 0.5 }}>{busy ? '초안 쓰는 중…' : '초안 받기'}</button>
    </form>
  );
}

// ───────── 입구 C ─────────

function CopyButton({ text, children, primary }: { text: () => string; children: React.ReactNode; primary?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className={`btn${primary ? ' btn-primary' : ''}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text());
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        } catch {
          useApp.getState().notify('복사하지 못했어요. 글을 길게 눌러 직접 복사해 주세요', 'warn');
        }
      }}
    >
      {done ? '복사했어요' : children}
    </button>
  );
}

function MyAi({ initial, onDraft }: { initial: string; onDraft: (r: Extract<ReadResult, { ok: true }>) => Promise<boolean> }) {
  const today = useApp((s) => s.today);
  const [text, setText] = useState(initial);
  const [bad, setBad] = useState<Extract<ReadResult, { ok: false }> | null>(null);
  const [busy, setBusy] = useState(false);
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const auto = useRef('');

  const read = async (value: string) => {
    const r = readPlanText(value, today);
    if (!r.ok) {
      setBad(r);
      return;
    }
    setBad(null);
    setBusy(true);
    await onDraft(r);
    setBusy(false);
  };
  // 링크로 들어왔으면 붙여넣기 없이 바로 읽는다
  useEffect(() => {
    if (!initial || auto.current === initial) return;
    auto.current = initial;
    setText(initial);
    void read(initial);
  }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="pk-stack">
      <div className="im-q">
        <h1>쓰던 AI에게 이 문장을 보내세요</h1>
        <p className="card im-sentence">{askSentence(origin)}</p>
        <CopyButton primary text={() => askSentence(origin)}>문장 복사</CopyButton>
        <CopyButton text={() => `${forAiGuide(origin, today)}\n---\n위 안내대로, 이 대화(또는 첨부한 기획안)를 정리해줘.`}>AI가 주소를 못 읽으면: 안내문 전체 복사</CopyButton>
      </div>
      <form className="im-q" onSubmit={(e) => { e.preventDefault(); void read(text); }}>
        <h1>받은 답을 통째로 붙여넣으세요</h1>
        <textarea className="input" rows={6} value={text} onChange={(e) => { setText(e.target.value); setBad(null); }} onPaste={(e) => { const v = e.clipboardData.getData('text'); if (!text && v) { e.preventDefault(); setText(v); void read(v); } }} placeholder="앞뒤에 다른 말이 섞여 있어도 괜찮아요" aria-label="AI의 답" />
        {bad && (
          <div className="notice warn im-bad" role="alert">
            <b>아직 초안으로 만들 수 없어요</b>
            <ul>{bad.problems.map((p) => <li key={p}>{p}</li>)}</ul>
            <CopyButton text={() => bad.resend}>AI에게 다시 보낼 문장 복사</CopyButton>
          </div>
        )}
        <button className="btn btn-primary" disabled={!text.trim() || busy} style={{ opacity: text.trim() ? 1 : 0.5 }}>{busy ? '읽는 중…' : '초안 만들기'}</button>
      </form>
    </section>
  );
}
