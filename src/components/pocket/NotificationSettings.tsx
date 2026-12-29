'use client';

import { useEffect, useState } from 'react';
import { friendlyError, live } from '@/lib/live';
import type { NotificationPrefs } from '@/lib/types';
import { useApp } from '@/store/useApp';
import { isIOS, isStandalone } from './install';
import { disablePush, enablePush, pushConfigured, pushState, type PushState } from './push';

const DEFAULTS: NotificationPrefs = { morning: true, morningAt: '08:30', evening: true, eveningAt: '21:30', friends: true, decay: true, weekly: true };

export function NotificationSettings() {
  const saved = useApp((s) => s.signals.notifyPrefs);
  const [state, setState] = useState<PushState | 'loading'>('loading');
  const [needInstall, setNeedInstall] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setNeedInstall(isIOS() && !isStandalone());
    void pushState().then(setState);
  }, []);
  if (!pushConfigured || state === 'loading') return null;
  const p = saved ?? DEFAULTS;
  const save = (patch: Partial<NotificationPrefs>) => useApp.getState().saveNotifyPrefs({ ...p, ...patch });
  const run = async (f: () => Promise<PushState>) => {
    setBusy(true);
    try {
      setState(await f());
      void useApp.getState().reload();
    } catch (e) {
      useApp.getState().notify(friendlyError(e), 'warn');
    } finally {
      setBusy(false);
    }
  };
  const row = (key: 'morning' | 'evening' | 'friends' | 'decay' | 'weekly', label: string, hint: string, at?: 'morningAt' | 'eveningAt') => (
    <li>
      <label><input type="checkbox" checked={p[key]} onChange={(e) => save({ [key]: e.target.checked })} /><span><b>{label}</b><span className="muted pk-note">{hint}</span></span></label>
      {at && p[key] && <input className="input" type="time" step={900} value={p[at]} aria-label={`${label} 시각`} onChange={(e) => e.target.value && save({ [at]: e.target.value })} />}
    </li>
  );
  return (
    <section className="card pk-install">
      <b>알림</b>
      <p className="muted pk-note">하루에 많아도 2번만 보내요. 세 번 연달아 안 누르면 저녁 알림을 스스로 줄여요.</p>
      {needInstall ? <p className="pk-note">iPhone은 홈 화면에 추가한 앱에서만 알림을 받을 수 있어요. 위 방법으로 추가한 뒤 다시 열어 주세요.</p>
        : state === 'unsupported' ? <p className="pk-note">이 브라우저는 알림을 지원하지 않아요. 아래 캘린더 구독을 써 보세요.</p>
        : state === 'denied' ? <p className="pk-note">알림이 차단돼 있어요. 휴대폰·브라우저 설정에서 SideTown 알림을 허용한 뒤 다시 열어 주세요.</p>
        : state === 'off' ? <button className="btn btn-primary" disabled={busy} onClick={() => void run(enablePush)}>{busy ? '켜는 중…' : '이 기기에서 알림 받기'}</button>
        : (
          <>
            <ul className="pk-prefs">
              {row('morning', '아침 한 줄', '할 퀘스트가 있는 날만', 'morningAt')}
              {row('evening', '저녁 마무리', '그날 끝낸 것이 없을 때만', 'eveningAt')}
              {row('friends', '친구 소식', '중간 목표·완공·응원')}
              {row('decay', '건물 경고', '낡기 닷새 전에 한 번')}
              {row('weekly', '주간 리포트', '일요일 저녁 7시')}
            </ul>
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void run(disablePush)}>이 기기에서 알림 끄기</button>
          </>
        )}
    </section>
  );
}

export function CalendarSettings() {
  const [url, setUrl] = useState('');
  const get = async (rotate: boolean) => {
    try {
      const token = await live.calendarToken(rotate);
      setUrl(`${window.location.origin}/api/calendar/${token}.ics`);
      if (rotate) useApp.getState().notify('새 주소를 만들었어요. 예전 주소는 더 이상 열리지 않아요');
    } catch (e) {
      useApp.getState().notify(friendlyError(e), 'warn');
    }
  };
  return (
    <section className="card pk-install">
      <b>캘린더 구독</b>
      <p className="muted pk-note">퀘스트와 마감일이 구글·애플 캘린더에 보여요. 새로 고침 주기는 캘린더 앱이 정해 몇 시간 늦을 수 있어요.</p>
      {url ? (
        <>
          <a className="btn btn-primary" href={url.replace(/^https?:/, 'webcal:')}>애플 캘린더에 추가</a>
          <a className="btn" target="_blank" rel="noopener noreferrer" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(url.replace(/^https?:/, 'webcal:'))}`}>구글 캘린더에 추가</a>
          <button className="btn" onClick={() => void navigator.clipboard.writeText(url).then(() => useApp.getState().notify('주소를 복사했어요'), () => useApp.getState().notify('복사하지 못했어요', 'warn'))}>주소 복사</button>
          <p className="muted pk-note">이 주소를 아는 사람은 내 일정을 볼 수 있어요. 새어 나갔다면 <button className="pk-inline" onClick={() => void get(true)}>새 주소로 바꾸기</button></p>
        </>
      ) : <button className="btn" onClick={() => void get(false)}>구독 주소 만들기</button>}
    </section>
  );
}
