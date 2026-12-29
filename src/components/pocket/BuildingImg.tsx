import { buildingStage } from '@/lib/schedule';
import type { Project } from '@/lib/types';

/** 프로젝트 건물 그림(단계·낡음·철거 반영) */
export default function BuildingImg({ project: p, size = 64, stage }: { project: Project; size?: number; stage?: number }) {
  const s = stage ?? (p.milestones.length ? buildingStage(p) : p.stage ?? 0);
  const worn = p.condition === 'decayed' && stage === undefined;
  const src = p.status === 'demolishing' ? 'demolition' : worn && p.building === 'workshop' ? 'workshop-decayed' : `${p.building}-s${s}`;
  return <img src={`/assets/town/${src}.png`} alt="" width={size} height={size} draggable={false} style={{ objectFit: 'contain', flexShrink: 0, filter: worn && p.building !== 'workshop' ? 'grayscale(0.8) brightness(0.6)' : undefined }} />;
}
