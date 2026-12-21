import React, { useEffect, useMemo, useRef, useState } from 'react';
import { marked } from 'marked';
import hljs from 'highlight.js';
import { Pin, Search } from 'lucide-react';
import { NoteItem, WidgetInstance } from '@shared/types';
import { useWidgetAction } from '../hooks/useWidgetAction';

marked.setOptions({
  breaks: true,
  gfm: true,
});

function renderMarkdownWithHighlight(md: string): string {
  const renderer = new marked.Renderer();
  renderer.code = ({ text, lang }) => {
    const valid = lang && hljs.getLanguage(lang) ? lang : 'plaintext';
    const highlighted = hljs.highlight(text, { language: valid }).value;
    return `<pre><code class="hljs language-${valid}">${highlighted}</code></pre>`;
  };
  return marked.parse(md, { renderer }) as string;
}

export const NotesWidget: React.FC<{ widget: WidgetInstance }> = ({ widget }) => {
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [search, setSearch] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [previewMode, setPreviewMode] = useState(Boolean(widget.config?.previewMode ?? false));
  const saveTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    void window.deskspace.notes.list().then((list) => {
      setNotes(list);
      if (list.length > 0 && !activeId) {
        const initial = list.find((n) => n.id === widget.config?.selectedNoteId) ?? list[0];
        setActiveId(initial.id);
        setTitle(initial.title);
        setContent(initial.contentMd);
      }
    });
    return window.deskspace.notes.onChange(setNotes);
  }, []);

  const activeNote = useMemo(() => notes.find((n) => n.id === activeId) ?? null, [notes, activeId]);

  const selectNote = (note: NoteItem) => {
    setActiveId(note.id);
    setTitle(note.title);
    setContent(note.contentMd);
  };

  useWidgetAction(widget.id, async (action) => {
    if (action === 'notes:new') {
      const created = await window.deskspace.notes.upsert({
        title: 'New Note',
        contentMd: '',
        tags: [],
      });
      selectNote(created);
      setPreviewMode(false);
    } else if (action === 'notes:toggle-preview') {
      setPreviewMode((v) => !v);
    } else if (action === 'notes:toggle-pin' && activeNote) {
      await window.deskspace.notes.upsert({
        id: activeNote.id,
        title,
        contentMd: content,
        isPinned: !activeNote.isPinned,
      });
    } else if (action === 'notes:attach' && activeNote) {
      await window.deskspace.notes.attachFile(activeNote.id);
    } else if (action === 'notes:toggle-search') {
      setShowSearch((v) => !v);
    }
  });

  const filteredNotes = useMemo(() => {
    if (!search.trim()) return notes;
    const q = search.trim().toLowerCase();
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.contentMd.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [notes, search]);

  const scheduleAutosave = (nextTitle: string, nextContent: string) => {
    if (!activeId) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      await window.deskspace.notes.upsert({
        id: activeId,
        title: nextTitle || 'Untitled Note',
        contentMd: nextContent,
        tags: activeNote?.tags ?? [],
      });
    }, 350);
  };

  const htmlPreview = useMemo(() => renderMarkdownWithHighlight(content), [content]);

  return (
    <div className="flex h-full min-w-0 flex-col gap-2 overflow-hidden">
      {showSearch && (
        <div className="shrink-0 space-y-1.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1.5 left-2.5 h-3 w-3 opacity-50" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes..."
              className="w-full rounded-full bg-white/10 py-1 pr-3 pl-7 text-[13px] outline-none"
            />
          </div>
          <div className="ds-scroll flex items-center gap-1 overflow-x-auto pb-0.5 text-[13px]">
            {filteredNotes.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  selectNote(n);
                  setShowSearch(false);
                }}
                className={`flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 ${
                  n.id === activeId ? 'bg-white/20 text-white' : 'bg-white/5 text-[var(--ds-text-secondary)]'
                }`}
              >
                {n.isPinned && <Pin className="h-2.5 w-2.5 text-[var(--ds-accent)]" />}
                <span className="max-w-[100px] truncate">{n.title || 'Untitled'}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {activeNote ? (
        <div className="flex min-h-0 flex-1 flex-col gap-1.5">
          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              scheduleAutosave(e.target.value, content);
            }}
            className="ds-widget-title w-full bg-transparent outline-none"
            placeholder="NOTE TITLE..."
          />

          {previewMode ? (
            <div
              className="ds-scroll ds-markdown min-h-0 flex-1 overflow-y-auto text-sm"
              dangerouslySetInnerHTML={{ __html: htmlPreview }}
            />
          ) : (
            <textarea
              value={content}
              onChange={(e) => {
                setContent(e.target.value);
                scheduleAutosave(title, e.target.value);
              }}
              placeholder="Write notes..."
              className="ds-scroll min-h-0 flex-1 resize-none bg-transparent text-sm leading-relaxed outline-none placeholder:text-[var(--ds-text-secondary)]"
            />
          )}
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center text-xs text-[var(--ds-text-secondary)]">
          Right-click → New Note
        </div>
      )}
    </div>
  );
};
