'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils.js';

/**
 * 6px draggable hot zone with a hidden 2px visual line. Statically the line is
 * invisible; it glows on hover and lights up with a brand halo while dragging.
 * Double-click resets to the default width. Widths persist to localStorage.
 */
export default function ResizeHandle({
  width,
  min = 176,
  max = 360,
  defaultValue = 216,
  onChange,
  storageKey,
  side = 'right',
  className,
  ariaLabel = '拖拽调整宽度 · 双击复位',
}) {
  const [dragging, setDragging] = useState(false);
  const latestRef = useRef(width);
  const startRef = useRef({ x: 0, w: 0 });

  useEffect(() => {
    latestRef.current = width;
  }, [width]);

  // Restore persisted width once on mount.
  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved = Number(localStorage.getItem(storageKey));
      if (Number.isFinite(saved) && saved >= min && saved <= max) {
        onChange?.(saved);
      }
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  const persist = useCallback(
    (value) => {
      if (!storageKey) return;
      try {
        localStorage.setItem(storageKey, String(Math.round(value)));
      } catch {
        /* ignore */
      }
    },
    [storageKey],
  );

  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    startRef.current = { x: event.clientX, w: width };
    latestRef.current = width;
    setDragging(true);
    const previousCursor = document.body.style.cursor;
    const previousSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev) => {
      const delta = side === 'left' ? startRef.current.x - ev.clientX : ev.clientX - startRef.current.x;
      const next = Math.max(min, Math.min(max, startRef.current.w + delta));
      latestRef.current = next;
      onChange?.(Math.round(next));
    };
    const onUp = () => {
      setDragging(false);
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousSelect;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      persist(latestRef.current);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const onDoubleClick = () => {
    latestRef.current = defaultValue;
    onChange?.(defaultValue);
    persist(defaultValue);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={ariaLabel}
      title={ariaLabel}
      onPointerDown={onPointerDown}
      onDoubleClick={onDoubleClick}
      className={cn(
        'group relative z-20 -ml-[3px] w-[6px] shrink-0 touch-none cursor-col-resize select-none',
        className,
      )}
    >
      <span
        className={cn(
          'pointer-events-none absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 rounded-full transition-all duration-150',
          dragging ? 'bg-brand shadow-[0_0_8px_var(--brand)]' : 'bg-transparent group-hover:bg-brand/70',
        )}
      />
      {/* wider invisible glow hot zone */}
      <span
        className={cn(
          'pointer-events-none absolute inset-y-0 -left-[3px] -right-[3px] rounded-full transition-opacity duration-150',
          dragging ? 'opacity-100 shadow-[0_0_12px_var(--brand)]' : 'opacity-0 group-hover:opacity-100',
        )}
      />
    </div>
  );
}
