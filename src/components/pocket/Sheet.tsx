'use client';

import { useEffect, useRef } from 'react';
import { IconClose } from '../icons';

/** 아래에서 올라오는 창. 휴대폰 자판이 열리면 그 위로 따라 올라간다 */
export default function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(document.activeElement)) box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', key);
    const vv = window.visualViewport;
    const fit = () => {
      if (!vv || !box.current) return;
      box.current.style.bottom = `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`;
      box.current.style.maxHeight = `${vv.height - 24}px`;
    };
    fit();
    vv?.addEventListener('resize', fit);
    vv?.addEventListener('scroll', fit);
    return () => {
      window.removeEventListener('keydown', key);
      vv?.removeEventListener('resize', fit);
      vv?.removeEventListener('scroll', fit);
      before?.focus?.();
    };
  }, []);
  return (
    <>
      <div className="pk-dim" onClick={onClose} />
      <div ref={box} className="pk-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="pk-sheet-head">
          <b>{title}</b>
          <button className="icon-btn" aria-label="닫기" onClick={onClose}><IconClose /></button>
        </div>
        {children}
      </div>
    </>
  );
}
