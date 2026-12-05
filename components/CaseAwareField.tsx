import React, { useState, useRef, useEffect, useCallback } from 'react';
import { CaseSensitive } from 'lucide-react';

type CaseMode = 'upper' | 'lower' | 'title';

interface CaseAwareFieldProps {
  as?: 'input' | 'textarea';
  label?: string;
  placeholder?: string;
  required?: boolean;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  showQuickToggle?: boolean;
}

const toTitleCase = (text: string): string =>
  text
    .toLowerCase()
    .replace(/(^|[\s,/\-(.])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());

const detectCase = (text: string): CaseMode | 'mixed' | null => {
  if (!/[a-zA-Z]/.test(text)) return null;
  if (text === text.toUpperCase()) return 'upper';
  if (text === text.toLowerCase()) return 'lower';
  if (text === toTitleCase(text)) return 'title';
  return 'mixed';
};

const CaseAwareField: React.FC<CaseAwareFieldProps> = ({
  as = 'input',
  label,
  placeholder,
  required = false,
  value,
  onChange,
  className = '',
  showQuickToggle = true,
}) => {
  const fieldRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selection, setSelection] = useState<{ start: number; end: number } | null>(null);

  const syncSelection = useCallback(() => {
    const el = fieldRef.current;
    if (!el || document.activeElement !== el) {
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    if (start !== null && end !== null && end > start) {
      setSelection({ start, end });
    } else {
      setSelection(null);
    }
  }, []);

  useEffect(() => {
    const handleSelectionChange = () => {
      syncSelection();
    };
    document.addEventListener('selectionchange', handleSelectionChange);
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [syncSelection]);

  const applyCase = (mode: CaseMode, scope: 'selection' | 'all') => {
    const transform = (str: string) => {
      if (mode === 'upper') return str.toUpperCase();
      if (mode === 'lower') return str.toLowerCase();
      return toTitleCase(str);
    };

    if (scope === 'selection' && selection && selection.end > selection.start) {
      const { start, end } = selection;
      const before = value.slice(0, start);
      const selected = value.slice(start, end);
      const after = value.slice(end);
      const transformed = transform(selected);
      const nextValue = before + transformed + after;
      const nextEnd = start + transformed.length;

      onChange(nextValue);
      setSelection({ start, end: nextEnd });

      requestAnimationFrame(() => {
        const el = fieldRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(start, nextEnd);
        }
      });
      return;
    }

    onChange(transform(value));
  };

  const selectedText =
    selection && selection.end > selection.start
      ? value.slice(selection.start, selection.end)
      : '';
  const hasSelection = selectedText.length > 0;
  const activeSelectionCase = hasSelection ? detectCase(selectedText) : null;
  const activeWholeFieldCase = value.trim().length > 0 ? detectCase(value) : null;

  const commonProps = {
    placeholder,
    required,
    className,
    value,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      onChange(e.target.value);
      setSelection(null);
    },
    onSelect: syncSelection,
    onMouseUp: syncSelection,
    onKeyUp: syncSelection,
    onTouchEnd: syncSelection,
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (!containerRef.current?.contains(e.relatedTarget as Node | null)) {
        setSelection(null);
      }
    },
  };

  return (
    <div ref={containerRef} className="space-y-1">
      {(label || showQuickToggle) && (
        <div className="flex items-center justify-between gap-2">
          {label ? (
            <label className="text-[11px] font-black text-gray-600 uppercase tracking-wider">
              {label}
              {required && <span className="text-orange-600 ml-0.5">*</span>}
            </label>
          ) : (
            <span />
          )}

          {showQuickToggle && (
            <div
              className="inline-flex items-center rounded-lg border border-amber-200 bg-amber-50/80 p-0.5 gap-0.5"
              title="Change letter case for entire field (or select specific text inside field)"
            >
              <CaseSensitive size={13} className="text-amber-600 mx-1 shrink-0" />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyCase('upper', hasSelection ? 'selection' : 'all')}
                disabled={!value}
                title="Convert to CAPITAL LETTERS (UPPERCASE)"
                className={`px-1.5 py-0.5 rounded text-[10px] font-black transition-all disabled:opacity-40 ${
                  (hasSelection ? activeSelectionCase : activeWholeFieldCase) === 'upper'
                    ? 'bg-orange-600 text-white shadow-sm'
                    : 'text-slate-700 hover:bg-amber-200/70'
                }`}
              >
                AA
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyCase('lower', hasSelection ? 'selection' : 'all')}
                disabled={!value}
                title="Convert to small letters (lowercase)"
                className={`px-1.5 py-0.5 rounded text-[10px] font-black transition-all disabled:opacity-40 ${
                  (hasSelection ? activeSelectionCase : activeWholeFieldCase) === 'lower'
                    ? 'bg-orange-600 text-white shadow-sm'
                    : 'text-slate-700 hover:bg-amber-200/70'
                }`}
              >
                aa
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyCase('title', hasSelection ? 'selection' : 'all')}
                disabled={!value}
                title="Convert to Title Case"
                className={`px-1.5 py-0.5 rounded text-[10px] font-black transition-all disabled:opacity-40 ${
                  (hasSelection ? activeSelectionCase : activeWholeFieldCase) === 'title'
                    ? 'bg-orange-600 text-white shadow-sm'
                    : 'text-slate-700 hover:bg-amber-200/70'
                }`}
              >
                Aa
              </button>
            </div>
          )}
        </div>
      )}

      <div className="relative">
        {/* Floating Selection Case Toggle (appears automatically when user selects text) */}
        {hasSelection && (
          <div
            role="toolbar"
            aria-label="Selected text case toggle"
            className="absolute -top-11 right-0 z-30 flex items-center gap-1 bg-slate-900 text-white px-2 py-1.5 rounded-xl shadow-2xl border border-orange-500/60 animate-in fade-in zoom-in-95 duration-150"
          >
            <span className="text-[10px] font-bold text-orange-300 px-1 whitespace-nowrap">
              Case:
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCase('upper', 'selection')}
              title="Change selected text to CAPITAL LETTERS"
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black transition-all whitespace-nowrap cursor-pointer ${
                activeSelectionCase === 'upper'
                  ? 'bg-orange-500 text-white shadow-sm'
                  : 'bg-white/10 text-zinc-100 hover:bg-orange-500/80 hover:text-white'
              }`}
            >
              AA Capital
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCase('lower', 'selection')}
              title="Change selected text to small letters"
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black transition-all whitespace-nowrap cursor-pointer ${
                activeSelectionCase === 'lower'
                  ? 'bg-orange-500 text-white shadow-sm'
                  : 'bg-white/10 text-zinc-100 hover:bg-orange-500/80 hover:text-white'
              }`}
            >
              aa Small
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyCase('title', 'selection')}
              title="Change selected text to Title Case"
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black transition-all whitespace-nowrap cursor-pointer ${
                activeSelectionCase === 'title'
                  ? 'bg-orange-500 text-white shadow-sm'
                  : 'bg-white/10 text-zinc-100 hover:bg-orange-500/80 hover:text-white'
              }`}
            >
              Aa Title
            </button>
            {/* Pointer arrow */}
            <div className="absolute -bottom-1.5 right-6 w-2.5 h-2.5 bg-slate-900 border-r border-b border-orange-500/60 rotate-45 pointer-events-none" />
          </div>
        )}

        {as === 'textarea' ? (
          <textarea
            ref={(node) => {
              fieldRef.current = node;
            }}
            {...commonProps}
          />
        ) : (
          <input
            ref={(node) => {
              fieldRef.current = node;
            }}
            type="text"
            {...commonProps}
          />
        )}
      </div>
    </div>
  );
};

export default CaseAwareField;
