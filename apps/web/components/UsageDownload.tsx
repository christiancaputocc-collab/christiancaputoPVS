'use client';

import { P } from '@pvs/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './ui';

export function UsageDownload({
  ariaLabel,
  screenHelp,
  entriesHelp,
  screenDisabled,
  entriesDisabled,
  screenDisabledHelp,
  entriesDisabledHelp,
  hrefFor,
  onDone,
  onFail,
  disabled,
}: {
  ariaLabel: string;
  screenHelp: string;
  entriesHelp: string;
  screenDisabled?: boolean;
  entriesDisabled?: boolean;
  screenDisabledHelp?: string;
  entriesDisabledHelp?: string;
  hrefFor: (choice: 'screen' | 'entries') => string;
  onDone: () => void;
  onFail: () => void;
  disabled?: boolean;
}) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const items = [
    {
      choice: 'screen' as const,
      label: P.usageDownloadScreen,
      help: screenDisabled ? (screenDisabledHelp ?? screenHelp) : screenHelp,
      disabled: Boolean(screenDisabled),
    },
    {
      choice: 'entries' as const,
      label: P.usageDownloadEntries,
      help: entriesDisabled ? (entriesDisabledHelp ?? entriesHelp) : entriesHelp,
      disabled: Boolean(entriesDisabled),
    },
  ];

  useEffect(() => {
    if (!open) return;
    const first = menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]');
    first?.focus();
    const onDoc = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node) && e.target !== btnRef.current) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const close = (focusButton: boolean) => {
    setOpen(false);
    if (focusButton) btnRef.current?.focus();
  };

  const download = async (choice: 'screen' | 'entries', blocked: boolean) => {
    if (blocked || busy) return;
    setBusy(true);
    close(true);
    try {
      const res = await fetch(hrefFor(choice), { credentials: 'same-origin' });
      if (res.status === 403) {
        onFail();
        return;
      }
      if (!res.ok) {
        onFail();
        return;
      }
      const blob = await res.blob();
      const disp = res.headers.get('Content-Disposition') ?? '';
      const match = disp.match(/filename="([^"]+)"/);
      const name = match?.[1] ?? 'download.csv';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
      onDone();
    } catch {
      onFail();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="usage-download">
      <button
        ref={btnRef}
        type="button"
        className="btn btn-secondary"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={ariaLabel}
        aria-disabled={disabled || busy || undefined}
        aria-busy={busy || undefined}
        onClick={() => {
          if (disabled || busy) return;
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (disabled || busy) return;
          if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen(true);
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <Icon name="download" />
        {busy ? P.usagePreparingCsv : P.usageDownload}
        <Icon name="chevron-down" />
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={ariaLabel}
          className="usage-download-menu"
          onKeyDown={(e) => {
            const nodes = Array.from(
              menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
            );
            const i = nodes.indexOf(document.activeElement as HTMLElement);
            if (e.key === 'Escape') {
              e.preventDefault();
              close(true);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              nodes[(i + 1) % nodes.length]?.focus();
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              nodes[(i - 1 + nodes.length) % nodes.length]?.focus();
            } else if (e.key === 'Home') {
              e.preventDefault();
              nodes[0]?.focus();
            } else if (e.key === 'End') {
              e.preventDefault();
              nodes[nodes.length - 1]?.focus();
            } else if (e.key === 'Tab') {
              close(false);
            }
          }}
        >
          {items.map((item) => (
            <button
              key={item.choice}
              type="button"
              role="menuitem"
              className="usage-download-item"
              aria-disabled={item.disabled || undefined}
              onClick={() => void download(item.choice, item.disabled)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  void download(item.choice, item.disabled);
                }
              }}
            >
              <span>{item.label}</span>
              <span className="muted font-small">{item.help}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
