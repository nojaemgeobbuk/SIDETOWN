'use client';

import Link from 'next/link';
import type { Mode } from '@/store/useApp';
import { CalendarSettings, NotificationSettings } from './NotificationSettings';
import InstallGuide from './InstallGuide';
import Sheet from './Sheet';

export default function SettingsSheet({ mode, onClose }: { mode: Mode; onClose: () => void }) {
  return (
    <Sheet title="포켓 설정" onClose={onClose}>
      <div className="pk-stack">
        <InstallGuide />
        {mode === 'live' && <><NotificationSettings /><CalendarSettings /></>}
        <Link className="btn" href="/">웹 마을 열기</Link>
        {mode === 'live' && <form action="/auth/signout" method="post"><button className="btn btn-ghost btn-sm">로그아웃</button></form>}
      </div>
    </Sheet>
  );
}
