import crypto from 'node:crypto';
import { QuickLinkItem } from '@shared/types';
import { DatabaseLike } from '../sqlite';

export class QuickLinkRepository {
  constructor(private readonly db: DatabaseLike) {}

  list(groupName?: 'general' | 'developer'): QuickLinkItem[] {
    const rows = (
      groupName
        ? this.db
            .prepare('SELECT * FROM quick_links WHERE group_name = ? ORDER BY sort_order ASC')
            .all(groupName)
        : this.db.prepare('SELECT * FROM quick_links ORDER BY group_name ASC, sort_order ASC').all()
    ) as Array<{
      id: string;
      group_name: 'general' | 'developer';
      label: string;
      kind: 'url' | 'app' | 'folder' | 'file' | 'command';
      target: string;
      icon: string;
      sort_order: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      groupName: r.group_name,
      label: r.label,
      kind: r.kind,
      target: r.target,
      icon: r.icon,
      sortOrder: r.sort_order,
    }));
  }

  upsert(input: {
    id?: string;
    groupName: 'general' | 'developer';
    label: string;
    kind: 'url' | 'app' | 'folder' | 'file' | 'command';
    target: string;
    icon?: string;
  }): QuickLinkItem {
    const id = input.id ?? crypto.randomUUID();
    const existing = this.db.prepare('SELECT sort_order FROM quick_links WHERE id = ?').get(id) as
      | { sort_order: number }
      | undefined;
    const maxRow = this.db
      .prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM quick_links WHERE group_name = ?')
      .get(input.groupName) as { m: number };
    const sortOrder = existing ? existing.sort_order : Number(maxRow.m) + 1;

    this.db
      .prepare(`
        INSERT INTO quick_links (id, group_name, label, kind, target, icon, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          group_name = excluded.group_name,
          label = excluded.label,
          kind = excluded.kind,
          target = excluded.target,
          icon = excluded.icon
      `)
      .run(id, input.groupName, input.label, input.kind, input.target, input.icon ?? 'link', sortOrder);

    return this.list().find((l) => l.id === id)!;
  }

  reorder(orderedIds: string[]): void {
    const stmt = this.db.prepare('UPDATE quick_links SET sort_order = ? WHERE id = ?');
    this.db.transaction(() => {
      orderedIds.forEach((id, idx) => stmt.run(idx, id));
    })();
  }

  delete(id: string): boolean {
    const res = this.db.prepare('DELETE FROM quick_links WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }
}
