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

function pocketTab(value: string | null): Tab {
  return TABS.find((tab) => tab === value) ?? 'today';
}

/** SideTown 포켓: 휴대폰에서 기록·처리·확인만 빠르게(기획서 v2.0 해결책 1). 데이터는 웹과 같은 스토어를 쓴다 */
export default function PocketApp({ mode, meId }: { mode: Mode; meId?: string }) {
  const [tab, setTab] = useState<Tab>('today');
  const [adding, setAdding] = useState<{ text: string; projectId?: string; source: 'pocket' | 'share' } | null>(null);
  const [settings, setSettings] = useState(false);
  const [report, setReport] = useState(false);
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
  }, []);

  // 실제 주소에서 읽어야 오프라인 화면에서도 새 공유·바로가기의 내용이 들어온다
  useEffect(() => {
    const mark = (id: string | null) => {
      if (mode === 'live' && id && /^[0-9a-f-]{36}$/.test(id)) live.markClicked(id).catch(() => undefined);
    };
    if (window.location.search) {
      const query = new URLSearchParams(window.location.search);
      const shared = [...new Set(['share_title', 'share_text', 'share_url'].map((key) => query.get(key)?.trim()).filter(Boolean))].join(' ').slice(0, 500);
      if (shared || query.get('add') === '1') {
        setAdding({ text: shared, source: shared ? 'share' : 'pocket' });
      }
      setTab(pocketTab(query.get('tab')));
      setReport(query.get('view') === 'week');
      mark(query.get('n'));
      window.history.replaceState(null, '', '/pocket');
    }

    if (mode !== 'live') return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'notification') return;
      const query = new URL(String(e.data.url), window.location.origin).searchParams;
      mark(query.get('n'));
      setTab(pocketTab(query.get('tab')));
      setReport(query.get('view') === 'week');
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, [mode]);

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
    <div className="pk-stack">
      <div className="pk-stack" aria-busy="true" aria-label="불러오는 중">
        {[72, 64, 64].map((h, i) => <span key={i} className="pk-skel" style={{ height: h }} />)}
      </div>
      <button className="btn" onClick={() => void useApp.getState().reload()}>다시 불러오기</button>
    </div>
  );
}
