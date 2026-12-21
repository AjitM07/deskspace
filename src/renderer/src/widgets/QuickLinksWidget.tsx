import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { QuickLinkItem, WidgetInstance } from '@shared/types';
import { useElementSize } from '../hooks/useElementSize';
import { useWidgetAction } from '../hooks/useWidgetAction';

export const QuickLinksWidget: React.FC<{ widget: WidgetInstance }> = ({ widget }) => {
  const { ref, width } = useElementSize<HTMLDivElement>();
  const [links, setLinks] = useState<QuickLinkItem[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<QuickLinkItem['kind']>('url');
  const [target, setTarget] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);

  useWidgetAction(widget.id, (action) => {
    if (action === 'links:toggle-add') setShowAdd((v) => !v);
  });

  useEffect(() => {
    void window.deskspace.links.list('general').then(setLinks);
    return window.deskspace.links.onChange((all) =>
      setLinks(all.filter((l) => l.groupName === 'general'))
    );
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !target.trim()) return;
    await window.deskspace.links.upsert({
      groupName: 'general',
      label: label.trim(),
      kind,
      target: target.trim(),
    });
    setLabel('');
    setTarget('');
    setShowAdd(false);
  };

  const handleDrop = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    const ids = links.map((l) => l.id);
    const fromIdx = ids.indexOf(dragId);
    const toIdx = ids.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, dragId);
    void window.deskspace.links.reorder(ids);
    setDragId(null);
  };

  const containerW = width || Math.max(190, widget.width - 28);
  const gridColsClass = containerW < 215 ? 'grid-cols-1' : containerW >= 380 ? 'grid-cols-3' : 'grid-cols-2';

  return (
    <div ref={ref} className="flex h-full min-w-0 flex-col gap-2 overflow-hidden">
      <div className="ds-widget-title shrink-0 truncate">Quick Links</div>

      {showAdd && (
        <form onSubmit={handleAdd} className="ds-glass-card shrink-0 space-y-1.5 p-2 text-xs">
          <div className="flex flex-wrap gap-1">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Shortcut label..."
              className="min-w-0 flex-1 rounded bg-black/35 px-2 py-1 text-xs outline-none"
            />
            <select
              value={kind}
              style={{ colorScheme: 'dark' }}
              onChange={(e) => setKind(e.target.value as QuickLinkItem['kind'])}
              className="rounded bg-black/35 px-1.5 py-1 text-[13px]"
            >
              <option value="url">Website</option>
              <option value="folder">Folder</option>
              <option value="file">File</option>
              <option value="app">App</option>
            </select>
          </div>
          <div className="flex gap-1">
            <input
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder="https://... or C:\..."
              className="min-w-0 flex-1 rounded bg-black/35 px-2 py-1 text-xs outline-none"
            />
            <button type="submit" className="shrink-0 rounded-full bg-white/20 px-2.5 py-1 text-[13px] font-medium text-white hover:bg-white/30">
              Add
            </button>
          </div>
        </form>
      )}

      <div className={`ds-scroll grid min-h-0 flex-1 ${gridColsClass} content-start gap-1.5 overflow-y-auto pr-0.5`}>
        {links.map((item) => (
          <div
            key={item.id}
            draggable
            onDragStart={() => setDragId(item.id)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => handleDrop(item.id)}
            className="ds-glass-card group flex items-center justify-between gap-1 px-2.5 py-2 text-sm hover:bg-white/12"
          >
            <button
              type="button"
              onClick={() => void window.deskspace.links.open(item.kind, item.target)}
              className="flex min-w-0 flex-1 items-center text-left"
            >
              <span className="truncate font-medium">{item.label}</span>
            </button>
            <button
              type="button"
              onClick={() => void window.deskspace.links.delete(item.id)}
              className="hidden shrink-0 rounded p-0.5 opacity-60 group-hover:block hover:bg-white/15 hover:text-[var(--ds-text-primary)] hover:opacity-100"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
