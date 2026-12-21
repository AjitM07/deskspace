import React, { useEffect, useState } from 'react';
import {
  Award,
  Code2,
  Cpu,
  Folder,
  GitBranch,
  Github,
  Globe,
  Terminal,
  Trash2,
  Trophy,
} from 'lucide-react';
import { AppSettings, QuickLinkItem, WidgetInstance } from '@shared/types';
import { useElementSize } from '../hooks/useElementSize';
import { useWidgetAction } from '../hooks/useWidgetAction';

function renderDevIcon(iconName: string) {
  switch (iconName) {
    case 'code':
      return <Code2 className="h-3.5 w-3.5 text-[var(--ds-accent)] opacity-90" />;
    case 'terminal':
      return <Terminal className="h-3.5 w-3.5 text-[var(--ds-accent)] opacity-90" />;
    case 'git-branch':
      return <GitBranch className="h-3.5 w-3.5 text-[var(--ds-accent)] opacity-90" />;
    case 'github':
      return <Github className="h-3.5 w-3.5 text-[var(--ds-text-primary)] opacity-90" />;
    case 'cpu':
      return <Cpu className="h-3.5 w-3.5 text-[var(--ds-accent)] opacity-90" />;
    case 'trophy':
      return <Trophy className="h-3.5 w-3.5 text-[var(--ds-accent)] opacity-90" />;
    case 'award':
      return <Award className="h-3.5 w-3.5 text-[var(--ds-accent)] opacity-90" />;
    case 'folder':
      return <Folder className="h-3.5 w-3.5 text-[var(--ds-accent)] opacity-90" />;
    default:
      return <Globe className="h-3.5 w-3.5 text-[var(--ds-accent)] opacity-90" />;
  }
}

export const DevQuickAccessWidget: React.FC<{ widget: WidgetInstance }> = ({ widget }) => {
  const { ref, width } = useElementSize<HTMLDivElement>();
  const [links, setLinks] = useState<QuickLinkItem[]>([]);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [label, setLabel] = useState('');
  const [kind, setKind] = useState<QuickLinkItem['kind']>('url');
  const [target, setTarget] = useState('');

  useWidgetAction(widget.id, (action) => {
    if (action === 'links:toggle-add') setShowAdd((v) => !v);
  });

  useEffect(() => {
    void window.deskspace.links.list('developer').then(setLinks);
    void window.deskspace.settings.get().then(setSettings);
    const u1 = window.deskspace.links.onChange((all) =>
      setLinks(all.filter((l) => l.groupName === 'developer'))
    );
    const u2 = window.deskspace.settings.onChange(setSettings);
    return () => {
      u1();
      u2();
    };
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim() || !target.trim()) return;
    await window.deskspace.links.upsert({
      groupName: 'developer',
      label: label.trim(),
      kind,
      target: target.trim(),
      icon: kind === 'folder' ? 'folder' : kind === 'command' ? 'terminal' : 'globe',
    });
    setLabel('');
    setTarget('');
    setShowAdd(false);
  };

  const profileShortcutUrl = (id: 'github' | 'leetcode') => {
    const ints = settings?.integrations;
    if (!ints) return null;
    if (id === 'github' && ints.githubUsername) return `https://github.com/${ints.githubUsername}`;
    if (id === 'leetcode' && ints.leetcodeUsername) return `https://leetcode.com/u/${ints.leetcodeUsername}/`;
    return null;
  };

  const containerW = width || Math.max(190, widget.width - 28);
  const gridColsClass = containerW < 215 ? 'grid-cols-1' : containerW >= 380 ? 'grid-cols-3' : 'grid-cols-2';

  return (
    <div ref={ref} className="flex h-full min-w-0 flex-col gap-2 overflow-hidden">
      <div className="ds-widget-title shrink-0 truncate">Developer</div>

      {showAdd && (
        <form onSubmit={handleAdd} className="ds-glass-card shrink-0 space-y-1.5 p-2 text-xs">
          <div className="flex flex-wrap gap-1">
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Label..."
              className="min-w-0 flex-1 rounded bg-black/35 px-2 py-1 text-xs outline-none"
            />
            <select
              value={kind}
              style={{ colorScheme: 'dark' }}
              onChange={(e) => setKind(e.target.value as QuickLinkItem['kind'])}
              className="rounded bg-black/35 px-1.5 py-1 text-[13px]"
            >
              <option value="url">URL</option>
              <option value="folder">Folder</option>
              <option value="app">App</option>
              <option value="command">CLI</option>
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
            <button type="submit" className="shrink-0 rounded-full bg-[var(--ds-accent)] px-2.5 py-1 text-[13px] font-semibold text-[var(--ds-accent-fg)]">
              Add
            </button>
          </div>
        </form>
      )}

      <div className={`ds-scroll grid min-h-0 flex-1 ${gridColsClass} content-start gap-1.5 overflow-y-auto pr-0.5`}>
        {links.map((item) => {
          const resolvedTarget =
            item.label === 'GitHub' && profileShortcutUrl('github')
              ? profileShortcutUrl('github')!
              : item.label === 'LeetCode' && profileShortcutUrl('leetcode')
              ? profileShortcutUrl('leetcode')!
              : item.target;

          return (
            <div
              key={item.id}
              className="ds-glass-card group flex items-center justify-between gap-1 px-2.5 py-2 text-sm hover:bg-white/12"
            >
              <button
                type="button"
                onClick={() => void window.deskspace.links.open(item.kind, resolvedTarget)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <span className="shrink-0">{renderDevIcon(item.icon)}</span>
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
          );
        })}
      </div>
    </div>
  );
};
