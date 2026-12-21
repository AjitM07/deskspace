import crypto from 'node:crypto';
import { NoteAttachment, NoteItem } from '@shared/types';
import { DatabaseLike } from '../sqlite';

interface NoteRow {
  id: string;
  title: string;
  content_md: string;
  tags_json: string;
  is_pinned: number;
  attachments_json: string;
  created_at: number;
  updated_at: number;
}

function mapNote(r: NoteRow): NoteItem {
  let tags: string[] = [];
  let attachments: NoteAttachment[] = [];
  try {
    tags = JSON.parse(r.tags_json) as string[];
  } catch {
    tags = [];
  }
  try {
    attachments = JSON.parse(r.attachments_json) as NoteAttachment[];
  } catch {
    attachments = [];
  }
  return {
    id: r.id,
    title: r.title,
    contentMd: r.content_md,
    tags,
    isPinned: r.is_pinned === 1,
    attachments,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export class NoteRepository {
  constructor(private readonly db: DatabaseLike) {}

  list(query?: string): NoteItem[] {
    const rows = this.db
      .prepare('SELECT * FROM notes ORDER BY is_pinned DESC, updated_at DESC')
      .all() as NoteRow[];
    const notes = rows.map(mapNote);
    if (!query || !query.trim()) return notes;
    const q = query.trim().toLowerCase();
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.contentMd.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
    );
  }

  getById(id: string): NoteItem | null {
    const row = this.db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as NoteRow | undefined;
    return row ? mapNote(row) : null;
  }

  upsert(input: {
    id?: string;
    title?: string;
    contentMd?: string;
    tags?: string[];
    isPinned?: boolean;
  }): NoteItem {
    const now = Date.now();
    const existing = input.id ? this.getById(input.id) : null;
    const id = existing?.id ?? input.id ?? crypto.randomUUID();

    if (!existing) {
      this.db
        .prepare(
          'INSERT INTO notes (id, title, content_md, tags_json, is_pinned, attachments_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          id,
          input.title ?? 'Untitled Note',
          input.contentMd ?? '',
          JSON.stringify(input.tags ?? []),
          input.isPinned ? 1 : 0,
          '[]',
          now,
          now
        );
    } else {
      this.db
        .prepare(
          'UPDATE notes SET title = ?, content_md = ?, tags_json = ?, is_pinned = ?, updated_at = ? WHERE id = ?'
        )
        .run(
          input.title ?? existing.title,
          input.contentMd ?? existing.contentMd,
          JSON.stringify(input.tags ?? existing.tags),
          (input.isPinned ?? existing.isPinned) ? 1 : 0,
          now,
          id
        );
    }

    return this.getById(id)!;
  }

  addAttachment(noteId: string, attachment: NoteAttachment): NoteItem | null {
    const note = this.getById(noteId);
    if (!note) return null;
    const next = [...note.attachments, attachment];
    this.db
      .prepare('UPDATE notes SET attachments_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(next), Date.now(), noteId);
    return this.getById(noteId);
  }

  removeAttachment(noteId: string, attachmentId: string): NoteItem | null {
    const note = this.getById(noteId);
    if (!note) return null;
    const next = note.attachments.filter((a) => a.id !== attachmentId);
    this.db
      .prepare('UPDATE notes SET attachments_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(next), Date.now(), noteId);
    return this.getById(noteId);
  }

  delete(id: string): boolean {
    const res = this.db.prepare('DELETE FROM notes WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }
}
