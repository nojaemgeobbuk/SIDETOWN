'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { MESSAGE_MAX, relTime, thread } from '@/lib/social';
import type { FeedItem } from '@/lib/types';
import { useApp } from '@/store/useApp';

// 마을 그림(PixiJS)은 이 탭을 열 때만 불러온다
const TownCanvas = dynamic(() => import('../TownCanvas'), { ssr: false, loading: () => <span className="pk-skel" style={{ position: 'absolute', inset: 0 }} /> });

export default function TownTab() {
  const listMode = useApp((s) => s.listMode);
  const townName = useApp((s) => s.townName);
  const friends = useApp((s) => s.friends);
  const lamps = useApp((s) => s.signals.lanterns);
  const total = Object.keys(lamps).length;
  const online = friends.filter((f) => f.status !== 'offline');
  return (
    <div className="pk-stack">
      <h1>{townName}</h1>
      {!listMode && <div className="pk-town"><TownCanvas panelOpen={false} /></div>}
      {total > 1 && <p className="pk-note">오늘 마을 등불 <b style={{ color: 'var(--amber)' }}>{Object.values(lamps).filter(Boolean).length}</b> / {total}</p>}
      {online.length > 0 && <p className="muted pk-note">지금 {online.map((f) => `${f.name}${f.status === 'focus' ? '(집중 중)' : ''}`).join(', ')}</p>}
      <Feed />
      <Messages />
      <Invite />
    </div>
  );
}

const DID: Record<FeedItem['kind'], (f: FeedItem) => string> = {
  quest: (f) => `‘${f.title}’ 퀘스트를 끝냈어요`,
  milestone: (f) => (f.title ? `‘${f.title}’ 단계를 끝내 건물이 자랐어요` : '건물이 한 단계 나아갔어요'),
  project: () => '완공했어요!',
};

/** 친구 소식 + 응원 한 번. 무엇이 보이는지는 친구가 정한 공개 범위를 서버가 지킨다 */
function Feed() {
  const feed = useApp((s) => s.signals.feed);
  const friends = useApp((s) => s.friends);
  if (!feed.length) return null;
  return (
    <section>
      <h2>친구 소식</h2>
      <ul className="pk-list">
        {feed.slice(0, 12).map((f) => (
          <li key={f.id} className="card pk-feed">
            <span style={{ flex: 1, minWidth: 0 }}><b>{friends.find((x) => x.id === f.userId)?.name ?? '이웃'}</b>님이 {DID[f.kind](f)}<span className="muted pk-note" style={{ display: 'block' }}>{f.projectTitle} · {relTime(f.at)}</span></span>
            <button className="btn btn-sm" disabled={f.cheered} onClick={() => useApp.getState().cheer(f.projectId)}>{f.cheered ? '응원했어요' : '응원'}</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Invite() {
  const [busy, setBusy] = useState(false);
  const share = async () => {
    setBusy(true);
    const url = await useApp.getState().createInvite();
    setBusy(false);
    if (!url) return;
    try {
      if (navigator.share) await navigator.share({ title: 'SideTown 마을 초대', text: '같은 마을에서 사이드 프로젝트 같이 해요', url });
      else {
        await navigator.clipboard.writeText(url);
        useApp.getState().notify('초대 링크를 복사했어요', 'good');
      }
    } catch (e) {
      // 공유 창을 그냥 닫은 것은 오류가 아니다
      if (!(e instanceof Error && e.name === 'AbortError')) useApp.getState().notify(`초대 링크: ${url}`);
    }
  };
  return <button className="btn" disabled={busy} onClick={() => void share()}>{busy ? '링크 만드는 중…' : '친구 초대하기'}</button>;
}

function Messages() {
  const friends = useApp((s) => s.friends);
  const messages = useApp((s) => s.messages);
  const me = useApp((s) => s.meId);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState('');
  if (!friends.length) return <section className="card pk-empty"><p>아직 혼자 사는 마을이에요. 친구를 부르면 서로의 건물과 등불이 보여요.</p></section>;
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
