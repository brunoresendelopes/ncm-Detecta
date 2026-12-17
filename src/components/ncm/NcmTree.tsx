import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { getChildren, NcmIndex, NcmNode, sectionForChapter } from '../../engines/ncmEngine';

interface NcmTreeProps {
  index: NcmIndex;
  focusCode: string | null; // abre a árvore até este código
  selectedCode: string | null;
  onSelect: (code: string) => void;
}

const TreeNode: React.FC<{
  index: NcmIndex;
  node: NcmNode;
  depth: number;
  expanded: Set<string>;
  toggle: (code: string) => void;
  selectedCode: string | null;
  onSelect: (code: string) => void;
}> = ({ index, node, depth, expanded, toggle, selectedCode, onSelect }) => {
  const isLeaf = node.code.length === 8;
  const open = expanded.has(node.code);
  const children = open ? getChildren(index, node.code) : [];
  const active = selectedCode === node.code;
  return (
    <li>
      <div
        className={`flex cursor-pointer items-start gap-1.5 rounded px-1.5 py-1 text-sm ${active ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
        onClick={() => (isLeaf ? onSelect(node.code) : toggle(node.code))}
        id={`tree-${node.code}`}
      >
        <span className="mt-0.5 w-4 shrink-0 text-slate-400">
          {!isLeaf && (open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />)}
        </span>
        <span className={`shrink-0 font-mono text-xs font-semibold leading-5 ${isLeaf ? 'text-blue-700' : 'text-slate-900'}`}>
          {node.formatted}
        </span>
        <span className={`min-w-0 leading-5 ${isLeaf ? 'text-slate-700' : 'text-slate-800'}`}>{node.description}</span>
      </div>
      {open && children.length > 0 && (
        <ul>
          {children.map((c) => (
            <TreeNode
              key={c.code}
              index={index}
              node={c}
              depth={depth + 1}
              expanded={expanded}
              toggle={toggle}
              selectedCode={selectedCode}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}
    </li>
  );
};

export const NcmTree: React.FC<NcmTreeProps> = ({ index, focusCode, selectedCode, onSelect }) => {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!focusCode) return;
    const next = new Set(expanded);
    for (const len of [2, 4, 5, 6, 7]) if (len < focusCode.length || (len === focusCode.length && len < 8)) next.add(focusCode.slice(0, len));
    setExpanded(next);
    setTimeout(() => document.getElementById(`tree-${focusCode}`)?.scrollIntoView({ block: 'center' }), 50);
  }, [focusCode]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (code: string) =>
    setExpanded((prev) => {
      const n = new Set(prev);
      if (n.has(code)) n.delete(code);
      else n.add(code);
      return n;
    });

  const chapters = getChildren(index, '');
  let lastSection = '';

  return (
    <div>
      <p className="mb-2 text-xs text-slate-500">
        Navegue do capítulo até o subitem. Clique num código de 8 dígitos para abrir a ficha.
      </p>
      <ul className="max-h-[70vh] overflow-y-auto rounded-lg border border-slate-200 bg-white p-1">
        {chapters.map((ch) => {
          const sec = sectionForChapter(ch.code);
          const header = sec.roman !== lastSection;
          lastSection = sec.roman;
          return (
            <React.Fragment key={ch.code}>
              {header && (
                <li className="sticky top-0 z-10 bg-white px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Seção {sec.roman} — {sec.title}
                </li>
              )}
              <TreeNode
                index={index}
                node={ch}
                depth={0}
                expanded={expanded}
                toggle={toggle}
                selectedCode={selectedCode}
                onSelect={onSelect}
              />
            </React.Fragment>
          );
        })}
      </ul>
    </div>
  );
};
