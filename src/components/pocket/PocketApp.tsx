'use client';

import './pocket.css';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { todayView } from '@/lib/pocket';
import { useApp, type Mode } from '@/store/useApp';
import { Toaster } from '../AppChrome';
import LiveSync from '../LiveSync';
import { IconInbox, IconList, IconPlus, IconSun, IconTown, IconUser } from '../icons';
import FocusBar from './FocusBar';
import GrowthScene from './GrowthScene';
import InboxTab from './InboxTab';
import ProjectsTab from './ProjectsTab';
import QuickAdd from './QuickAdd';
import SettingsSheet from './SettingsSheet';
import TodayTab from './TodayTab';
import TownTab from './TownTab';
import WeeklyReport from './WeeklyReport';
import { isStandalone } from './install';
import { live } from '@/lib/live';

export type Tab = 'today' | 'inbox' | 'projects' | 'town';
const TABS: Tab[] = ['today', 'inbox', 'projects', 'town'];

/** SideTown 포켓: 휴대폰에서 기록·처리·확인만 빠르게(기획서 v2.0 해결책 1). 데이터는 웹과 같은 스토어를 쓴다 */
export default function PocketApp({ mode, meId, shared, openAdd, tab: initialTab, view, clicked }: { mode: Mode; meId?: string; shared: string; openAdd: boolean; tab: string; view: string; clicked: string }) {
  const [tab, setTab] = useState<Tab>(TABS.includes(initialTab as Tab) ? (initialTab as Tab) : 'today');
  const [adding, setAdding] = useState<{ text: string; projectId?: string; source: 'pocket' | 'share' } | null>(openAdd ? { text: shared, source: shared ? 'share' : 'pocket' } : null);
  const [settings, setSettings] = useState(false);
  const [report, setReport] = useState(view === 'week');
  const [projectId, setProjectId] = useState<string | null>(null);
  const projects = useApp((s) => s.projects);
  const today = useApp((s) => s.today);
  const inbox = useApp((s) => s.inbox);
  const drafts = useApp((s) => s.drafts);
  const xp = useApp((s) => s.xp);
  const pending = useApp((s) => s.pending);
  const townId = useApp((s) => s.townId);
  const selectedId = useApp((s) => s.selectedId);
  const left = todayView(projects, today).todo.length;

  useEffect(() => {
    useApp.setState({ surface: 'pocket' });
    // 개발 중에는 서비스 워커가 옛 파일을 붙들어 헷갈리므로 배포판에서만 켠다
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => undefined);
    // 공유·바로가기로 들어온 주소는 정리해, 새로고침 때 같은 내용이 또 열리지 않게 한다
    if (window.location.search) window.history.replaceState(null, '', '/pocket');
  }, []);

  // 알림을 눌러 들어온 경우: 누름을 기록하고(저녁 알림 자동 줄이기에 쓰임) 그 화면으로
  useEffect(() => {
    if (mode !== 'live') return;
    const mark = (id: string | null) => {
      if (id && /^[0-9a-f-]{36}$/.test(id)) live.markClicked(id).catch(() => undefined);
    };
    mark(clicked);
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'notification') return;
      const q = new URL(String(e.data.url), window.location.origin).searchParams;
      mark(q.get('n'));
      const t = q.get('tab') as Tab | null;
      setTab(t && TABS.includes(t) ? t : 'today');
      setReport(q.get('view') === 'week');
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, [mode, clicked]);

  // 하루에 한 번 이상 열었는지(재방문 지표)
  const ready = mode === 'live' && !!townId;
  useEffect(() => {
    if (!ready) return;
    useApp.getState().logEvent('open', { standalone: isStandalone() });
    if (isStandalone()) useApp.getState().logEvent('installed');
  }, [ready]);

  // 앱 아이콘 배지: 오늘 남은 퀘스트 수
  useEffect(() => {
    if (mode === 'live' && !townId) return;
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    void (left ? nav.setAppBadge?.(left) : nav.clearAppBadge?.())?.catch(() => undefined);
  }, [left, mode, townId]);

  // 마을 그림에서 내 건물을 누르면 그 프로젝트로
  useEffect(() => {
    if (!selectedId) return;
    if (projects.some((p) => p.id === selectedId)) {
      setProjectId(selectedId);
      setTab('projects');
    }
    useApp.getState().select(null);
  }, [selectedId, projects]);

  const go = (t: Tab) => {
    if (t === 'projects') setProjectId(null);
    setTab(t);
  };
  const openProject = (id: string) => {
    setProjectId(id);
    setTab('projects');
  };
  const nav = (t: Tab, label: string, icon: React.ReactNode, badge = 0) => (
    <button className="pk-nav-item" aria-current={tab === t ? 'page' : undefined} onClick={() => go(t)}>
      <span style={{ position: 'relative' }}>{icon}{badge > 0 && <span className="badge mono">{badge > 99 ? '99+' : badge}</span>}</span>
      <span>{label}</span>
    </button>
  );

  return (
    <div className="pocket">
      <LiveSync mode={mode} meId={meId} />
      <header className="pk-top">
        <Link href="/" className="brand" aria-label="웹 마을로 가기">SIDETOWN</Link>
        {pending > 0 && <span className="pk-pending" role="status">보낼 것 {pending}</span>}
        {mode === 'demo' && <span className="pk-pending">데모</span>}
        <span style={{ flex: 1 }} />
        <span className="pixel pk-lv">LV {1 + Math.floor(xp / 100)}</span>
        <button className="icon-btn" aria-label="포켓 설정" onClick={() => setSettings(true)}><IconUser /></button>
      </header>

      <main className="pk-main">
        {mode === 'live' && !townId ? <Loading /> : tab === 'today' ? <TodayTab openProject={openProject} openInbox={() => go('inbox')} openAdd={() => setAdding({ text: '', source: 'pocket' })} openSettings={() => setSettings(true)} openTown={() => go('town')} openReport={() => setReport(true)} />
          : tab === 'inbox' ? <InboxTab />
          : tab === 'projects' ? <ProjectsTab projectId={projectId} setProjectId={setProjectId} addTo={(id) => setAdding({ text: '', projectId: id, source: 'pocket' })} />
          : <TownTab />}
      </main>

      <FocusBar />
      <button className="pk-fab" aria-label="빠른 추가" onClick={() => setAdding({ text: '', projectId: tab === 'projects' ? projectId ?? undefined : undefined, source: 'pocket' })}><IconPlus width={26} height={26} /></button>
      <nav className="pk-nav" aria-label="포켓 메뉴">
        {nav('today', '오늘', <IconSun />)}
        {nav('inbox', '받은함', <IconInbox />, inbox.length + drafts.length)}
        {nav('projects', '프로젝트', <IconList />)}
        {nav('town', '마을', <IconTown />)}
      </nav>

      {adding && <QuickAdd key={adding.text + (adding.projectId ?? '')} initial={adding.text} projectId={adding.projectId} source={adding.source} onClose={() => setAdding(null)} />}
      {settings && <SettingsSheet mode={mode} onClose={() => setSettings(false)} />}
      {report && (mode === 'demo' || townId) && <WeeklyReport onClose={() => setReport(false)} />}
      <GrowthScene />
      <Toaster />
    </div>
  );
}

function Loading() {
  return (
    <div className="pk-stack" aria-busy="true" aria-label="불러오는 중">
      {[72, 64, 64].map((h, i) => <span key={i} className="pk-skel" style={{ height: h }} />)}
    </div>
  );
}
