'use client';

import { useMemo, useState } from 'react';
import { editable } from '@/lib/edit';
import { dowLabel, md, minutesLabel } from '@/lib/plan';
import { openMilestone } from '@/lib/pocket';
import { parseQuick, type QuickParsed } from '@/lib/quick-parse';
import { addDays } from '@/lib/schedule';
import { useApp } from '@/store/useApp';
import Sheet from './Sheet';

type Chip = 'project' | 'minutes' | 'date' | null;
const MINUTES = [10, 15, 30, 45, 60, 90, 120];

/**
 * 한 줄 빠른 추가. 읽은 결과가 칩으로 보이고, 틀리면 칩만 눌러 고친다.
 * 칩을 직접 고른 값이 글자에서 읽은 값보다 우선한다. 넣은 뒤에도 창을 닫지 않아 연달아 적을 수 있다.
 */
export default function QuickAdd({ initial, projectId, source, onClose }: { initial: string; projectId?: string; source: 'pocket' | 'share'; onClose: () => void }) {
  const projects = useApp((s) => s.projects);
  const today = useApp((s) => s.today);
  const [text, setText] = useState(initial);
  const [chip, setChip] = useState<Chip>(null);
  const [over, setOver] = useState<{ projectId?: string | null; minutes?: number; when?: { date?: string; due?: string } }>(projectId ? { projectId } : {});
  const [added, setAdded] = useState('');
  const usable = useMemo(() => projects.filter((p) => editable(p) && openMilestone(p)), [projects]);
  const read = useMemo(() => parseQuick(text, usable, today), [text, usable, today]);
  const parsed: QuickParsed = {
    title: read.title,
    projectId: over.projectId === undefined ? read.projectId : over.projectId ?? undefined,
    minutes: over.minutes ?? read.minutes,
    ...(over.when ?? { date: read.date, due: read.due }),
  };
  const project = usable.find((p) => p.id === parsed.projectId);
  const day = parsed.date ?? parsed.due;
  const dayText = !day ? '언제' : `${day === today ? '오늘' : day === addDays(today, 1) ? '내일' : `${md(day)} (${dowLabel(day)})`}${parsed.due ? '까지' : ''}`;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const to = useApp.getState().quickAdd(text, parsed, source);
    if (!to) return;
    setAdded(to === 'quest' ? `‘${parsed.title}’ → ${project?.title}` : `‘${parsed.title}’ → 받은함`);
    setText('');
    setChip(null);
    setOver(projectId ? { projectId } : {});
  };
  const toggle = (c: Chip) => setChip(chip === c ? null : c);

  return (
    <Sheet title="빠른 추가" onClose={onClose}>
      <form onSubmit={submit} className="pk-stack">
        <input className="input pk-quick" autoFocus value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="예: 에세이 3장 초고 30분 금요일" aria-label="할 일 한 줄" enterKeyHint="done" autoComplete="off" />
        <div className="pk-chips" aria-label="읽은 내용">
          <button type="button" className="pchip" aria-pressed={!!project} aria-expanded={chip === 'project'} onClick={() => toggle('project')}>
            {project ? <><span className="pdot" style={{ background: project.color }} /><span className="ellipsis" style={{ maxWidth: 150 }}>{project.title}</span></> : '받은함'}
          </button>
          <button type="button" className="pchip" aria-pressed={!!parsed.minutes} aria-expanded={chip === 'minutes'} onClick={() => toggle('minutes')}>{parsed.minutes ? minutesLabel(parsed.minutes) : '30분'}</button>
          <button type="button" className="pchip" aria-pressed={!!day} aria-expanded={chip === 'date'} onClick={() => toggle('date')}>{dayText}</button>
        </div>
        {chip === 'project' && (
          <div className="pk-chips pk-options">
            <button type="button" className="pchip" onClick={() => { setOver({ ...over, projectId: null }); setChip(null); }}>받은함</button>
            {usable.map((p) => (
              <button type="button" key={p.id} className="pchip" onClick={() => { setOver({ ...over, projectId: p.id }); setChip(null); }}><span className="pdot" style={{ background: p.color }} />{p.title}</button>
            ))}
          </div>
        )}
        {chip === 'minutes' && (
          <div className="pk-chips pk-options">{MINUTES.map((m) => <button type="button" key={m} className="pchip" onClick={() => { setOver({ ...over, minutes: m }); setChip(null); }}>{minutesLabel(m)}</button>)}</div>
        )}
        {chip === 'date' && (
          <div className="pk-chips pk-options">
            {[0, 1, 2, 3, 4, 5, 6].map((n) => {
              const d = addDays(today, n);
              return <button type="button" key={n} className="pchip" onClick={() => { setOver({ ...over, when: { date: d } }); setChip(null); }}>{n === 0 ? '오늘' : n === 1 ? '내일' : `${md(d)} ${dowLabel(d)}`}</button>;
            })}
            <button type="button" className="pchip" onClick={() => { setOver({ ...over, when: {} }); setChip(null); }}>날짜 없음</button>
            {day && <button type="button" className="pchip" onClick={() => { setOver({ ...over, when: parsed.due ? { date: day } : { due: day } }); setChip(null); }}>{parsed.due ? '이날 하기로' : '이날까지로'}</button>}
          </div>
        )}
        <button className="btn btn-primary" disabled={!text.trim()} style={{ opacity: text.trim() ? 1 : 0.5 }}>{project ? '퀘스트로 넣기' : '받은함에 넣기'}</button>
        <span className="muted pk-note" role="status" aria-live="polite">{added ? `넣었어요 · ${added}` : '프로젝트를 몰라도 괜찮아요. 받은함에 두고 나중에 정리해요.'}</span>
      </form>
    </Sheet>
  );
}
