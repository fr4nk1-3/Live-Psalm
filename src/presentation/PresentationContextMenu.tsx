import React from 'react';
import { cn } from '../lib/utils';

export interface ContextMenuItem {
  id: string;
  label: string;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
}

/** Lightweight right-click menu. Closes on outside click, Escape, scroll or resize. */
export const PresentationContextMenu: React.FC<{
  x: number;
  y: number;
  items: ContextMenuItem[];
  onSelect: (id: string) => void;
  onClose: () => void;
}> = ({ x, y, items, onSelect, onClose }) => {
  const menuRef = React.useRef<HTMLDivElement>(null);
  const [position, setPosition] = React.useState({ left: x, top: y });

  React.useLayoutEffect(() => {
    const element = menuRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    setPosition({
      left: Math.max(4, Math.min(x, window.innerWidth - rect.width - 6)),
      top: Math.max(4, Math.min(y, window.innerHeight - rect.height - 6))
    });
  }, [x, y]);

  React.useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onClose, true);
    window.addEventListener('resize', onClose);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onClose, true);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      role="menu"
      className="fixed z-[90] min-w-[210px] overflow-hidden rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-overlay"
      style={{ left: position.left, top: position.top }}
      onContextMenu={event => event.preventDefault()}
    >
      {items.map(item => (
        <React.Fragment key={item.id}>
          {item.separatorBefore ? <div className="my-1 h-px bg-border" /> : null}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              onSelect(item.id);
              onClose();
            }}
            className={cn(
              'flex w-full items-center gap-3 rounded-sm px-2 py-1.5 text-left text-xs outline-none transition-colors',
              'hover:bg-accent focus-visible:bg-accent disabled:pointer-events-none disabled:opacity-40',
              item.danger ? 'text-destructive' : 'text-foreground'
            )}
          >
            <span className="flex-1">{item.label}</span>
            {item.shortcut ? <span className="text-2xs text-muted-foreground">{item.shortcut}</span> : null}
          </button>
        </React.Fragment>
      ))}
    </div>
  );
};
