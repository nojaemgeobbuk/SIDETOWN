'use client';

import { useEffect, useState } from 'react';
import { isIOS, isStandalone } from './install';

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
}

// 설치 신호는 화면보다 먼저 올 수 있어 모듈에서 붙잡아 둔다
let saved: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    saved = e as InstallEvent;
    listeners.forEach((f) => f());
  });
  window.addEventListener('appinstalled', () => {
    saved = null;
    listeners.forEach((f) => f());
  });
}

/** 홈 화면에 추가 안내. iPhone은 버튼으로 설치할 수 없어 방법을 글로 알려 준다 */
export default function InstallGuide() {
  const [state, setState] = useState<'loading' | 'installed' | 'ios' | 'prompt' | 'manual'>('loading');
  useEffect(() => {
    const f = () => setState(isStandalone() ? 'installed' : isIOS() ? 'ios' : saved ? 'prompt' : 'manual');
    f();
    listeners.add(f);
    return () => void listeners.delete(f);
  }, []);
  if (state === 'loading') return null;
  if (state === 'installed') return <p className="pk-note muted">홈 화면 앱으로 쓰고 있어요.</p>;
  return (
    <section className="card pk-install">
      <b>홈 화면에 추가하면 앱처럼 열려요</b>
      {state === 'prompt' ? (
        <button className="btn btn-primary" onClick={() => void saved?.prompt()}>홈 화면에 추가</button>
      ) : state === 'ios' ? (
        <ol>
          <li>Safari 아래쪽(또는 위쪽)의 <b>공유</b> 버튼을 눌러요</li>
          <li><b>홈 화면에 추가</b>를 골라요</li>
          <li>홈 화면의 SideTown 아이콘으로 다시 열어요</li>
        </ol>
      ) : (
        <p className="pk-note muted">브라우저 메뉴에서 ‘앱 설치’ 또는 ‘홈 화면에 추가’를 눌러 주세요.</p>
      )}
    </section>
  );
}
