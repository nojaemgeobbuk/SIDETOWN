'use client';

import { useRouter } from 'next/navigation';
import { onboardingDone, onboardingSteps } from '@/lib/onboarding';
import { useApp } from '@/store/useApp';

/** 첫 7일 퀘스트. 다 하면 마을 입구에 개촌자 표지판이 선다 */
export default function FirstWeek({ go }: { go: (key: string) => void }) {
  const o = useApp((s) => s.signals.onboarding);
  const router = useRouter();
  if (!o || o.hidden || onboardingDone(o)) return null;
  const steps = onboardingSteps(o);
  const hide = () => {
    const s = useApp.getState();
    useApp.setState({ signals: { ...s.signals, onboarding: { ...o, hidden: true } } });
    s.logEvent('onboarding_hidden');
  };
  return (
    <section className="card pk-first" aria-label="첫 7일 퀘스트">
      <div className="pk-lantern-head"><b>첫 7일 퀘스트 {steps.filter((s) => s.done).length}/{steps.length}</b><button className="btn btn-ghost btn-sm" onClick={hide}>숨기기</button></div>
      <span className="muted pk-note">다 하면 마을 입구에 개촌자 표지판이 서요.</span>
      <ol>
        {steps.map((s) => (
          <li key={s.key}>
            <button disabled={s.done} className={s.done ? 'done' : ''} onClick={() => (s.key === 'project' ? router.push('/import') : go(s.key))}><span aria-hidden>{s.done ? '✓' : `${s.day}일`}</span>{s.label}</button>
          </li>
        ))}
      </ol>
    </section>
  );
}
