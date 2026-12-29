'use client';

import { useEffect, useState } from 'react';
import { STAGE_NAMES } from '@/lib/templates';
import { useApp } from '@/store/useApp';
import BuildingImg from './BuildingImg';

/** 중간 목표를 끝내 건물이 한 단계 자랐을 때의 전체 화면 장면 */
export default function GrowthScene() {
  const growth = useApp((s) => s.lastGrowth);
  const project = useApp((s) => s.projects.find((p) => p.id === s.lastGrowth?.projectId));
  const [seen, setSeen] = useState(growth?.at ?? 0);
  const show = !!growth && growth.at !== seen && !!project;
  const close = () => setSeen(growth?.at ?? 0);
  useEffect(() => {
    if (!show) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setSeen(growth!.at);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [show, growth]);
  if (!show || !project) return null;
  return (
    <div className="pk-growth" role="dialog" aria-modal="true" aria-label="건물이 자랐어요">
      <div className="pk-growth-art">
        <span className="from"><BuildingImg project={project} size={260} stage={Math.max(0, growth.stage - 1)} /></span>
        <span className="to"><BuildingImg project={project} size={260} stage={growth.stage} /></span>
      </div>
      <span className="pixel" style={{ color: 'var(--amber)' }}>STAGE {growth.stage}</span>
      <h1>{project.title}</h1>
      <p>{growth.stage === 3 ? '완공! 랜드마크가 됐어요' : `‘${STAGE_NAMES[growth.stage as 0]}’ 단계로 자랐어요`}</p>
      <button className="btn btn-primary" autoFocus onClick={close} style={{ minWidth: 180 }}>좋아요</button>
    </div>
  );
}
