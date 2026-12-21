import fs from 'node:fs';
import path from 'node:path';
import { BackupMetadata } from '@shared/types';
import { DatabaseLike } from '../db/sqlite';

export class BackupService {
  constructor(
    private readonly db: DatabaseLike,
    private readonly dbPath: string,
    private readonly backupDir: string
  ) {
    fs.mkdirSync(this.backupDir, { recursive: true });
  }

  listBackups(): BackupMetadata[] {
    if (!fs.existsSync(this.backupDir)) return [];
    const files = fs
      .readdirSync(this.backupDir)
      .filter((f) => f.endsWith('.db') || f.endsWith('.json'))
      .map((filename) => {
        const full = path.join(this.backupDir, filename);
        const stat = fs.statSync(full);
        return {
          filename,
          path: full,
          sizeBytes: stat.size,
          createdAt: stat.mtimeMs,
        };
      })
      .sort((a, b) => b.createdAt - a.createdAt);
    return files;
  }

  async createSqliteBackup(prefix = 'auto'): Promise<BackupMetadata> {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const filename = `deskspace-${prefix}-${stamp}.db`;
    const destPath = path.join(this.backupDir, filename);
    await this.db.backupTo(destPath);
    this.pruneOldAutoBackups(10);
    const stat = fs.statSync(destPath);
    return {
      filename,
      path: destPath,
      sizeBytes: stat.size,
      createdAt: stat.mtimeMs,
    };
  }

  private pruneOldAutoBackups(keepCount: number): void {
    const autos = this.listBackups().filter((b) => b.filename.startsWith('deskspace-auto-'));
    for (const old of autos.slice(keepCount)) {
      try {
        fs.unlinkSync(old.path);
      } catch {
        // ignore
      }
    }
  }

  exportFullJson(destPath: string): string {
    const tables = [
      'app_settings',
      'layout_profiles',
      'widget_instances',
      'tasks',
      'task_subtasks',
      'notes',
      'calendar_events',
      'countdowns',
      'habits',
      'habit_logs',
      'timer_presets',
      'focus_sessions',
      'coding_logs',
      'app_categories',
      'productivity_daily',
      'productivity_weekly',
      'quick_links',
    ];
    const dump: Record<string, unknown[]> = {};
    for (const t of tables) {
      dump[t] = this.db.prepare(`SELECT * FROM ${t}`).all();
    }
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'DESKSPACE',
      version: 1,
      data: dump,
    };
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, JSON.stringify(payload, null, 2), 'utf8');
    return destPath;
  }

  exportTasksCsv(destPath: string): string {
    const rows = this.db.prepare('SELECT id, title, category, project, priority, status, due_at, created_at FROM tasks').all() as Array<Record<string, unknown>>;
    const header = 'id,title,category,project,priority,status,due_at,created_at';
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = rows.map((r) =>
      [r.id, r.title, r.category, r.project, r.priority, r.status, r.due_at, r.created_at].map(esc).join(',')
    );
    fs.writeFileSync(destPath, [header, ...lines].join('\n'), 'utf8');
    return destPath;
  }

  restoreFromBackupFile(sourcePath: string): void {
    if (!fs.existsSync(sourcePath)) {
      throw new Error('Backup file does not exist');
    }
    if (sourcePath.endsWith('.db')) {
      this.db.close();
      fs.copyFileSync(sourcePath, this.dbPath);
      return;
    }
    if (sourcePath.endsWith('.json')) {
      const parsed = JSON.parse(fs.readFileSync(sourcePath, 'utf8')) as {
        data?: Record<string, Array<Record<string, unknown>>>;
      };
      if (!parsed.data) throw new Error('Invalid JSON backup structure');

      const orderedTables = [
        'app_settings',
        'layout_profiles',
        'widget_instances',
        'tasks',
        'task_subtasks',
        'notes',
        'calendar_events',
        'countdowns',
        'habits',
        'habit_logs',
        'timer_presets',
        'focus_sessions',
        'coding_logs',
        'app_categories',
        'productivity_daily',
        'productivity_weekly',
        'quick_links',
      ];

      this.db.transaction(() => {
        for (const t of [...orderedTables].reverse()) {
          this.db.prepare(`DELETE FROM ${t}`).run();
        }
        for (const t of orderedTables) {
          const rows = parsed.data?.[t] ?? [];
          for (const row of rows) {
            const cols = Object.keys(row);
            if (cols.length === 0) continue;
            const placeholders = cols.map(() => '?').join(', ');
            const sql = `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${placeholders})`;
            this.db.prepare(sql).run(...cols.map((c) => row[c]));
          }
        }
      })();
      return;
    }
    throw new Error('Unsupported backup format. Select a .db or .json backup.');
  }
}
