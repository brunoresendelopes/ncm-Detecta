import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export const CopyButton: React.FC<{ text: string; label?: string; title?: string; className?: string }> = ({
  text,
  label,
  title,
  className = '',
}) => {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      title={title || `Copiar ${text}`}
      onClick={(e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        });
      }}
      className={`inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 ${className}`}
    >
      {done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
      {label && <span>{done ? 'Copiado' : label}</span>}
    </button>
  );
};

/** Gera CSV com ; e BOM (abre direto no Excel em português). */
export function downloadCsv(filename: string, rows: Array<Array<string | number | null | undefined>>): void {
  const esc = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const content = '﻿' + rows.map((r) => r.map(esc).join(';')).join('\r\n');
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const Panel: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`rounded-xl border border-slate-200 bg-white ${className}`}>{children}</div>
);

export const EmptyState: React.FC<{ icon?: React.ReactNode; title: string; children?: React.ReactNode }> = ({
  icon,
  title,
  children,
}) => (
  <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
    {icon && <div className="mb-3 text-slate-300">{icon}</div>}
    <p className="text-sm font-medium text-slate-700">{title}</p>
    {children && <div className="mt-1 max-w-md text-xs text-slate-500">{children}</div>}
  </div>
);
