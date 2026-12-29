'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { MESSAGE_MAX, relTime, thread } from '@/lib/social';
import { useApp } from '@/store/useApp';

// 마을 그림(PixiJS)은 이 탭을 열 때만 불러온다
const TownCanvas = dynamic(() => import('../TownCanvas'), { ssr: false, loading: () => <span className="pk-skel" style={{ position: 'absolute', inset: 0 }} /> });

export default function TownTab() {
  const listMode = useApp((s) => s.listMode);
  const townName = useApp((s) => s.townName);
  const friends = useApp((s) => s.friends);
  const online = friends.filter((f) => f.status !== 'offline');
  return (
    <div className="pk-stack">
      <h1>{townName}</h1>
      {!listMode && <div className="pk-town"><TownCanvas panelOpen={false} /></div>}
      {online.length > 0 && <p className="muted pk-note">지금 {online.map((f) => `${f.name}${f.status === 'focus' ? '(집중 중)' : ''}`).join(', ')}</p>}
      <Messages />
    </div>
  );
}

function Messages() {
  const friends = useApp((s) => s.friends);
  const messages = useApp((s) => s.messages);
  const me = useApp((s) => s.meId);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');
  if (!friends.length) return <section className="card pk-empty"><p>아직 혼자 사는 마을이에요. 웹의 카페에서 초대 링크를 만들어 친구를 불러 보세요.</p></section>;
  return (
    <section>
      <h2>쪽지</h2>
      <ul className="pk-list">
        {friends.map((f) => {
          const t = thread(messages, f.id, me);
          const last = t.at(-1);
          const unread = t.filter((m) => m.to === me && !m.read).length;
          return (
            <li key={f.id} className="card">
              <button className="pk-friend" aria-expanded={open === f.id} onClick={() => { setOpen(open === f.id ? null : f.id); setText(''); if (unread) useApp.getState().markRead(f.id); }}>
                <span className="avatar" style={{ background: f.bg, color: f.fg }}>{f.initial}</span>
                <span style={{ flex: 1, minWidth: 0 }}><b>{f.name}</b><span className="muted pk-note ellipsis" style={{ display: 'block' }}>{last ? last.text : '아직 주고받은 쪽지가 없어요'}</span></span>
                {unread > 0 && <span className="badge mono" style={{ position: 'static' }}>{unread}</span>}
              </button>
              {open === f.id && (
                <div className="pk-thread">
                  {t.slice(-6).map((m) => <p key={m.id} className={m.from === me ? 'mine' : ''}>{m.text}<span className="muted">{relTime(m.at)}</span></p>)}
                  <form onSubmit={(e) => { e.preventDefault(); if (useApp.getState().sendMessage(f.id, text)) setText(''); }}>
                    <input className="input" value={text} maxLength={MESSAGE_MAX} onChange={(e) => setText(e.target.value)} placeholder={`${f.name}에게 답장`} aria-label={`${f.name}에게 쪽지`} />
                    <button className="btn btn-primary" disabled={!text.trim()}>보내기</button>
                  </form>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
