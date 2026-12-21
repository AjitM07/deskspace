import crypto from 'node:crypto';
import { LayoutProfile, LayoutVariant, WidgetInstance, WidgetSizePreset, WidgetType } from '@shared/types';
import { WIDGET_CATALOG, sizePresetToVariant } from '@shared/widgetRegistry';
import { DatabaseLike } from '../sqlite';

interface WidgetRow {
  id: string;
  profile_id: string;
  widget_type: WidgetType;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  layout_variant: LayoutVariant;
  is_visible: number;
  is_locked: number;
  opacity: number | null;
  accent_override: string | null;
  config_json: string;
  z_order: number;
  created_at: number;
  updated_at: number;
}

function mapWidgetRow(row: WidgetRow): WidgetInstance {
  let config: Record<string, unknown> = {};
  try {
    config = JSON.parse(row.config_json) as Record<string, unknown>;
  } catch {
    config = {};
  }
  return {
    id: row.id,
    profileId: row.profile_id,
    widgetType: row.widget_type,
    title: row.title,
    x: row.x,
    y: row.y,
    width: row.width,
    height: row.height,
    layoutVariant: row.layout_variant,
    isVisible: row.is_visible === 1,
    isLocked: row.is_locked === 1,
    opacity: row.opacity,
    accentOverride: row.accent_override,
    config,
    zOrder: row.z_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class WidgetRepository {
  constructor(private readonly db: DatabaseLike) {}

  listProfiles(): LayoutProfile[] {
    const rows = this.db
      .prepare('SELECT id, name, description, is_active, created_at FROM layout_profiles ORDER BY created_at ASC')
      .all() as Array<{
      id: string;
      name: string;
      description: string;
      is_active: number;
      created_at: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isActive: r.is_active === 1,
      createdAt: r.created_at,
    }));
  }

  getActiveProfile(): LayoutProfile {
    const profiles = this.listProfiles();
    return profiles.find((p) => p.isActive) ?? profiles[0];
  }

  createProfile(name: string, description = '', cloneFromProfileId?: string): LayoutProfile {
    const id = `profile-${crypto.randomUUID().slice(0, 8)}`;
    const now = Date.now();
    this.db.transaction(() => {
      this.db
        .prepare('INSERT INTO layout_profiles (id, name, description, is_active, created_at) VALUES (?, ?, ?, 0, ?)')
        .run(id, name, description, now);

      if (cloneFromProfileId) {
        const sourceWidgets = this.listWidgets(cloneFromProfileId);
        for (const w of sourceWidgets) {
          this.db
            .prepare(`
              INSERT INTO widget_instances (
                id, profile_id, widget_type, title, x, y, width, height,
                layout_variant, is_visible, is_locked, opacity, accent_override,
                config_json, z_order, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `)
            .run(
              crypto.randomUUID(),
              id,
              w.widgetType,
              w.title,
              w.x,
              w.y,
              w.width,
              w.height,
              w.layoutVariant,
              w.isVisible ? 1 : 0,
              w.isLocked ? 1 : 0,
              w.opacity,
              w.accentOverride,
              JSON.stringify(w.config),
              w.zOrder,
              now,
              now
            );
        }
      }
    })();

    return { id, name, description, isActive: false, createdAt: now };
  }

  activateProfile(profileId: string): LayoutProfile[] {
    this.db.transaction(() => {
      this.db.prepare('UPDATE layout_profiles SET is_active = 0').run();
      this.db.prepare('UPDATE layout_profiles SET is_active = 1 WHERE id = ?').run(profileId);
    })();
    return this.listProfiles();
  }

  deleteProfile(profileId: string): void {
    const profiles = this.listProfiles();
    if (profiles.length <= 1) {
      throw new Error('Cannot delete the last remaining layout profile');
    }
    const target = profiles.find((p) => p.id === profileId);
    if (!target) return;
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM layout_profiles WHERE id = ?').run(profileId);
      if (target.isActive) {
        const fallback = profiles.find((p) => p.id !== profileId);
        if (fallback) {
          this.db.prepare('UPDATE layout_profiles SET is_active = 1 WHERE id = ?').run(fallback.id);
        }
      }
    })();
  }

  listWidgets(profileId?: string): WidgetInstance[] {
    const targetProfileId = profileId ?? this.getActiveProfile()?.id;
    if (!targetProfileId) return [];
    const rows = this.db
      .prepare('SELECT * FROM widget_instances WHERE profile_id = ? ORDER BY z_order ASC, created_at ASC')
      .all(targetProfileId) as WidgetRow[];
    return rows.map(mapWidgetRow);
  }

  getWidget(id: string): WidgetInstance | null {
    const row = this.db.prepare('SELECT * FROM widget_instances WHERE id = ?').get(id) as WidgetRow | undefined;
    return row ? mapWidgetRow(row) : null;
  }

  createWidget(input: {
    widgetType: WidgetType;
    profileId?: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    layoutVariant?: LayoutVariant;
    sizePreset?: WidgetSizePreset;
    config?: Record<string, unknown>;
  }): WidgetInstance {
    const profileId = input.profileId ?? this.getActiveProfile().id;
    const meta = WIDGET_CATALOG[input.widgetType];
    const existing = this.listWidgets(profileId);
    const presetDims = input.sizePreset ? meta.sizes[input.sizePreset] : undefined;
    const width = input.width ?? presetDims?.width ?? meta.defaultWidth;
    const height = input.height ?? presetDims?.height ?? meta.defaultHeight;
    const layoutVariant =
      input.layoutVariant ?? (input.sizePreset ? sizePresetToVariant(input.sizePreset) : 'standard');

    // Find a non-overlapping placement if x/y weren't explicitly provided
    let posX = input.x;
    let posY = input.y;
    if (posX === undefined || posY === undefined) {
      const visible = existing.filter((w) => w.isVisible);
      const overlaps = (cx: number, cy: number) =>
        visible.some(
          (w) =>
            cx < w.x + w.width + 12 &&
            cx + width + 12 > w.x &&
            cy < w.y + w.height + 12 &&
            cy + height + 12 > w.y
        );

      let found: { x: number; y: number } | null = null;
      for (let y = 24; y <= 520 && !found; y += 32) {
        for (let x = 24; x <= 1120 && !found; x += 32) {
          if (!overlaps(x, y)) {
            found = { x, y };
          }
        }
      }
      const fallbackOffset = (existing.length % 6) * 28;
      posX = posX ?? found?.x ?? 80 + fallbackOffset;
      posY = posY ?? found?.y ?? 80 + fallbackOffset;
    }

    const now = Date.now();
    const id = `${input.widgetType}-${crypto.randomUUID().slice(0, 8)}`;

    const widget: WidgetInstance = {
      id,
      profileId,
      widgetType: input.widgetType,
      title: meta.name,
      x: posX,
      y: posY,
      width,
      height,
      layoutVariant,
      isVisible: true,
      isLocked: false,
      opacity: null,
      accentOverride: null,
      config: { ...meta.defaultConfig, ...(input.config ?? {}) },
      zOrder: existing.length,
      createdAt: now,
      updatedAt: now,
    };

    this.db
      .prepare(`
        INSERT INTO widget_instances (
          id, profile_id, widget_type, title, x, y, width, height,
          layout_variant, is_visible, is_locked, opacity, accent_override,
          config_json, z_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        widget.id,
        widget.profileId,
        widget.widgetType,
        widget.title,
        widget.x,
        widget.y,
        widget.width,
        widget.height,
        widget.layoutVariant,
        1,
        0,
        widget.opacity,
        widget.accentOverride,
        JSON.stringify(widget.config),
        widget.zOrder,
        widget.createdAt,
        widget.updatedAt
      );

    return widget;
  }

  duplicateWidget(id: string): WidgetInstance | null {
    const source = this.getWidget(id);
    if (!source) return null;
    return this.createWidget({
      widgetType: source.widgetType,
      profileId: source.profileId,
      x: source.x + 28,
      y: source.y + 28,
      width: source.width,
      height: source.height,
      layoutVariant: source.layoutVariant,
      config: source.config,
    });
  }

  updateWidget(
    id: string,
    patch: Partial<
      Pick<
        WidgetInstance,
        'title' | 'x' | 'y' | 'width' | 'height' | 'layoutVariant' | 'isVisible' | 'isLocked' | 'opacity' | 'accentOverride' | 'config'
      >
    >
  ): WidgetInstance | null {
    const current = this.getWidget(id);
    if (!current) return null;

    const meta = WIDGET_CATALOG[current.widgetType];
    const mergedConfig = patch.config ? { ...current.config, ...patch.config } : { ...current.config };
    if (patch.config && 'theme' in patch.config && patch.config.theme == null) {
      delete mergedConfig.theme;
    }
    const next: WidgetInstance = {
      ...current,
      ...patch,
      width: Math.max(meta.minWidth, patch.width ?? current.width),
      height: Math.max(meta.minHeight, patch.height ?? current.height),
      config: mergedConfig,
      updatedAt: Date.now(),
    };

    this.db
      .prepare(`
        UPDATE widget_instances SET
          title = ?, x = ?, y = ?, width = ?, height = ?,
          layout_variant = ?, is_visible = ?, is_locked = ?,
          opacity = ?, accent_override = ?, config_json = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        next.title,
        next.x,
        next.y,
        next.width,
        next.height,
        next.layoutVariant,
        next.isVisible ? 1 : 0,
        next.isLocked ? 1 : 0,
        next.opacity,
        next.accentOverride,
        JSON.stringify(next.config),
        next.updatedAt,
        id
      );

    return next;
  }

  setWidgetSize(id: string, size: WidgetSizePreset): WidgetInstance | null {
    const current = this.getWidget(id);
    if (!current) return null;
    const meta = WIDGET_CATALOG[current.widgetType];
    const dims = meta.sizes[size];
    return this.updateWidget(id, {
      width: dims.width,
      height: dims.height,
      layoutVariant: sizePresetToVariant(size),
    });
  }

  resetWidget(id: string): WidgetInstance | null {
    const current = this.getWidget(id);
    if (!current) return null;
    const meta = WIDGET_CATALOG[current.widgetType];
    return this.updateWidget(id, {
      width: meta.defaultWidth,
      height: meta.defaultHeight,
      layoutVariant: 'standard',
      isLocked: false,
      opacity: null,
      accentOverride: null,
      config: { ...meta.defaultConfig },
    });
  }

  deleteWidget(id: string): boolean {
    const res = this.db.prepare('DELETE FROM widget_instances WHERE id = ?').run(id);
    return Number(res.changes) > 0;
  }

  clearThemeOverrides(profileId?: string): WidgetInstance[] {
    const targetProfileId = profileId ?? this.getActiveProfile()?.id;
    if (!targetProfileId) return [];
    const widgets = this.listWidgets(targetProfileId);
    const now = Date.now();
    this.db.transaction(() => {
      for (const w of widgets) {
        if ('theme' in w.config) {
          const nextCfg = { ...w.config };
          delete nextCfg.theme;
          this.db
            .prepare('UPDATE widget_instances SET config_json = ?, updated_at = ? WHERE id = ?')
            .run(JSON.stringify(nextCfg), now, w.id);
        }
      }
    })();
    return this.listWidgets(targetProfileId);
  }
}
