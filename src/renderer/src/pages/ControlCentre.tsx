import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Keyboard,
  Layers,
  LayoutGrid,
  Lock,
  Menu,
  Minus,
  Monitor,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Settings,
  Shield,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppSettings,
  BackupMetadata,
  CodingStatsSummary,
  isWidgetTheme,
  LayoutProfile,
  ProductivityOverview,
  WIDGET_THEMES,
  WidgetInstance,
  WidgetSizePreset,
  WidgetTheme,
  WidgetType,
} from '@shared/types';
import { WIDGET_CATALOG, variantToSizePreset } from '@shared/widgetRegistry';
import { OverviewDashboard } from '../components/OverviewDashboard';
import { WidgetPreviewThumbnail } from '../components/WidgetPreviewCard';
import { applyThemeCssVars } from '../hooks/useAppSettings';
import { formatBytes } from '../utils/formatters';

type TabId = 'overview' | 'widgets' | 'layouts' | 'analytics' | 'appearance' | 'system';
type GalleryCategory = 'All' | 'Productivity' | 'Developer' | 'Analytics' | 'Utilities';

const PANEL =
  'rounded-2xl border border-white/[0.07] bg-[#111319] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]';
const SUBPANEL =
  'rounded-xl border border-white/[0.07] bg-[#0D0F14]';
const INPUT_CLS =
  'rounded-lg border border-white/[0.09] bg-[#0A0C10] px-2.5 py-1.5 text-xs text-zinc-100 outline-none transition focus:border-white/25';
const BTN_PRIMARY =
  'rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-zinc-200';
const BTN_GLASS =
  'rounded-lg border border-white/[0.1] bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-white/[0.18] hover:bg-white/[0.09]';

export const ControlCentre: React.FC = () => {
  const [tab, setTab] = useState<TabId>('overview');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [draftSettings, setDraftSettings] = useState<AppSettings | null>(null);
  const [profiles, setProfiles] = useState<LayoutProfile[]>([]);
  const [widgets, setWidgets] = useState<WidgetInstance[]>([]);
  const [productivity, setProductivity] = useState<ProductivityOverview | null>(null);
  const [coding, setCoding] = useState<CodingStatsSummary | null>(null);
  const [backups, setBackups] = useState<BackupMetadata[]>([]);
  const [appInfo, setAppInfo] = useState<{ version: string; isPackaged: boolean; dataDir: string } | null>(null);

  const [galleryCategory, setGalleryCategory] = useState<GalleryCategory>('All');
  const [newProfileName, setNewProfileName] = useState('');
  const [gallerySizeChoice, setGallerySizeChoice] = useState<Record<string, WidgetSizePreset>>({});
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const refreshAll = async () => {
    const [s, p, w, prod, cod, bk, info] = await Promise.all([
      window.deskspace.settings.get(),
      window.deskspace.profiles.list(),
      window.deskspace.widgets.list(),
      window.deskspace.productivity.overview(),
      window.deskspace.coding.summary(),
      window.deskspace.backup.list(),
      window.deskspace.app.info(),
    ]);
    setSettings(s);
    setDraftSettings(s);
    applyThemeCssVars(s);
    setProfiles(p);
    setWidgets(w);
    setProductivity(prod);
    setCoding(cod);
    setBackups(bk);
    setAppInfo(info);
  };

  useEffect(() => {
    void refreshAll();
    const unsubs = [
      window.deskspace.settings.onChange((s) => {
        setSettings(s);
        setDraftSettings(s);
        applyThemeCssVars(s);
      }),
      window.deskspace.profiles.onChange(setProfiles),
      window.deskspace.widgets.onChange(setWidgets),
      window.deskspace.productivity.onChange(setProductivity),
      window.deskspace.coding.onChange(setCoding),
      window.deskspace.app.onNavTab((t) => {
        if (t === 'widgets' || t === 'layouts' || t === 'analytics' || t === 'appearance' || t === 'system') {
          setTab(t);
        } else {
          setTab('overview');
        }
      }),
    ];
    return () => {
      unsubs.forEach((u) => u());
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const activeProfile = useMemo(() => profiles.find((p) => p.isActive) ?? profiles[0], [profiles]);

  const updateSettings = async (patch: Partial<AppSettings>, toastMsg?: string) => {
    const next = await window.deskspace.settings.update(patch);
    setSettings(next);
    setDraftSettings(next);
    if (toastMsg) notifyBanner(toastMsg);
    return next;
  };

  const notifyBanner = (msg: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), message: msg });
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  };

  const updateAppearanceDraft = (patch: Partial<AppSettings>) => {
    setDraftSettings((prev) => {
      if (!prev) return prev;
      const nextDraft = { ...prev, ...patch };
      applyThemeCssVars(nextDraft);
      void window.deskspace.settings.preview({
        widgetTheme: nextDraft.widgetTheme,
        themeMode: nextDraft.themeMode,
        glassOpacity: nextDraft.glassOpacity,
        cornerRadius: nextDraft.cornerRadius,
        fontPreset: nextDraft.fontPreset,
        layeringMode: nextDraft.layeringMode,
        snapToGrid: nextDraft.snapToGrid,
      });
      return nextDraft;
    });
  };

  if (!settings || !draftSettings) {
    return (
      <div className="flex h-full items-center justify-center bg-[#090A0E] text-xs text-zinc-400">
        Loading DESKSPACE...
      </div>
    );
  }

  const weightsDirty =
    JSON.stringify(draftSettings.scoringWeights) !== JSON.stringify(settings.scoringWeights) ||
    draftSettings.weeklyGoalFocusMinutes !== settings.weeklyGoalFocusMinutes;
  const appearanceDirty =
    draftSettings.widgetTheme !== settings.widgetTheme ||
    draftSettings.themeMode !== settings.themeMode ||
    draftSettings.glassOpacity !== settings.glassOpacity ||
    draftSettings.cornerRadius !== settings.cornerRadius ||
    draftSettings.fontPreset !== settings.fontPreset ||
    draftSettings.layeringMode !== settings.layeringMode ||
    draftSettings.snapToGrid !== settings.snapToGrid;
  const windowsDirty =
    draftSettings.launchAtStartup !== settings.launchAtStartup ||
    JSON.stringify(draftSettings.shortcuts) !== JSON.stringify(settings.shortcuts);
  const integrationsDirty =
    JSON.stringify(draftSettings.integrations) !== JSON.stringify(settings.integrations) ||
    draftSettings.weather.unit !== settings.weather.unit;

  const navItems: Array<{ id: TabId; label: string; icon: React.ReactNode }> = [
    { id: 'overview', label: 'Overview', icon: <Sparkles className="h-4 w-4" /> },
    { id: 'widgets', label: 'Widget Gallery', icon: <LayoutGrid className="h-4 w-4" /> },
    { id: 'layouts', label: 'Layout Profiles', icon: <Layers className="h-4 w-4" /> },
    { id: 'analytics', label: 'Scoring Weights', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'appearance', label: 'Appearance', icon: <Palette className="h-4 w-4" /> },
    { id: 'system', label: 'System & Backups', icon: <Settings className="h-4 w-4" /> },
  ];

  const filteredWidgetTypes = (Object.keys(WIDGET_CATALOG) as WidgetType[]).filter((t) => {
    if (galleryCategory === 'All') return true;
    return WIDGET_CATALOG[t].category === galleryCategory;
  });

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#090B0F] text-zinc-100">
      {/* Minimal Enterprise Titlebar */}
      <header className="ds-drag-region flex h-14 shrink-0 items-center justify-between gap-2 border-b border-white/[0.06] bg-[#0B0D12] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            className="ds-no-drag rounded-lg p-1.5 text-zinc-300 transition hover:bg-white/[0.07] hover:text-white md:hidden"
            aria-label="Toggle navigation"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/[0.08] text-xs font-semibold text-white">
            D
          </div>
          <span className="truncate text-[15px] font-semibold tracking-tight text-white">DESKSPACE</span>
          <span className="hidden rounded-md border border-white/[0.07] bg-white/[0.03] px-2 py-0.5 text-[12px] font-medium text-zinc-400 sm:inline-block">
            {activeProfile?.name ?? 'Default'}
          </span>
        </div>

        <div className="ds-no-drag flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => void window.deskspace.widgets.peek()}
            className={BTN_GLASS}
            title="Temporarily bring widgets above all windows"
          >
            <span className="sm:hidden">Peek</span>
            <span className="hidden sm:inline">Peek Desktop</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void updateSettings(
                { widgetsVisible: !settings.widgetsVisible },
                settings.widgetsVisible ? 'Desktop widgets hidden.' : 'Desktop widgets shown.'
              )
            }
            className={`${BTN_GLASS} flex items-center gap-1.5`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${settings.widgetsVisible ? 'bg-emerald-400' : 'bg-zinc-500'
                }`}
            />
            <span className="sm:hidden">{settings.widgetsVisible ? 'On' : 'Off'}</span>
            <span className="hidden sm:inline">{settings.widgetsVisible ? 'Widgets On' : 'Widgets Hidden'}</span>
          </button>
          <div className="mx-0.5 h-4 w-px bg-white/[0.08] sm:mx-1" />
          <button
            type="button"
            onClick={() => void window.deskspace.app.controlCentreAction('minimize')}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.07] hover:text-white"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void window.deskspace.app.controlCentreAction('maximize')}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.07] hover:text-white"
          >
            <Square className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void window.deskspace.app.controlCentreAction('close')}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-300"
            title="Hide Control Centre to Tray"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="relative flex min-h-0 flex-1">
        {/* Mobile Drawer Backdrop */}
        {mobileNavOpen && (
          <div
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-x-0 top-14 bottom-0 z-30 bg-black/60 backdrop-blur-xs md:hidden"
          />
        )}

        {/* Sidebar (desktop rail + mobile slide-over) */}
        <aside
          className={`${mobileNavOpen
              ? 'fixed top-14 bottom-0 left-0 z-40 flex w-60 shadow-2xl'
              : 'hidden'
            } shrink-0 flex-col justify-between border-r border-white/[0.06] bg-[#0B0D12] p-3 md:static md:flex md:w-56`}
        >
          <nav className="space-y-1">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition ${active
                      ? 'border border-white/[0.1] bg-white/[0.08] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                      : 'border border-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                    }`}
                >
                  <span className={active ? 'text-white' : 'text-zinc-500'}>{item.icon}</span>
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="rounded-xl border border-white/[0.06] bg-[#111319] p-3 text-[13px] text-zinc-400">
            <div className="flex items-center gap-1.5 font-medium text-zinc-200">
              <Shield className="h-3.5 w-3.5 text-emerald-400" /> Local SQLite
            </div>
            <div className="mt-0.5 text-[12px] text-zinc-500">v{appInfo?.version ?? '1.0.0'} · Offline Ready</div>
            <div className="mt-1 truncate text-[12px] text-zinc-600" title={appInfo?.dataDir}>
              {appInfo?.dataDir}
            </div>
          </div>
        </aside>

        {/* Content Area */}
        <main className="ds-scroll min-h-0 flex-1 overflow-y-auto bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.025),transparent_55%)] p-3.5 sm:p-5 lg:p-6">

          {tab === 'overview' && (
            <OverviewDashboard
              settings={settings}
              activeProfile={activeProfile}
              widgets={widgets}
              productivity={productivity}
              coding={coding}
              onNavigate={(nextTab) => setTab(nextTab)}
              onNotify={notifyBanner}
            />
          )}

          {tab === 'widgets' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="text-lg font-semibold tracking-tight text-white">Widget Gallery</h1>
                  <p className="text-xs text-zinc-400">
                    Preview each desktop widget, choose its size, and place it into {activeProfile?.name}.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.07] bg-[#111319] p-1 text-xs">
                  {(['All', 'Productivity', 'Developer', 'Analytics', 'Utilities'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setGalleryCategory(cat)}
                      className={`rounded-lg px-2.5 py-1 text-[13px] font-medium transition ${galleryCategory === cat
                          ? 'bg-white text-zinc-950'
                          : 'text-zinc-400 hover:text-white'
                        }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-x-5 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">
                {filteredWidgetTypes.map((type) => {
                  const meta = WIDGET_CATALOG[type];
                  const selectedSize = gallerySizeChoice[type] ?? 'medium';
                  const isAddedOnScreen = widgets.some((w) => w.widgetType === type && w.isVisible);
                  return (
                    <div key={type} className="group flex flex-col gap-2.5">
                      <WidgetPreviewThumbnail type={type} />

                      <div className="flex items-center justify-between gap-2 px-1">
                        <span className="truncate text-xs font-medium text-zinc-200">{meta.name}</span>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <div
                            className="flex rounded-lg border border-white/[0.08] bg-[#0B0D12] p-0.5 text-[12px]"
                            title={`${meta.sizes[selectedSize].width}×${meta.sizes[selectedSize].height}`}
                          >
                            {(['small', 'medium', 'large'] as const).map((sz) => (
                              <button
                                key={sz}
                                type="button"
                                onClick={() =>
                                  setGallerySizeChoice((prev) => ({ ...prev, [type]: sz }))
                                }
                                className={`rounded-md px-1.5 py-0.5 font-medium uppercase transition ${selectedSize === sz
                                    ? 'bg-white/[0.16] text-white'
                                    : 'text-zinc-500 hover:text-zinc-200'
                                  }`}
                              >
                                {sz[0]}
                              </button>
                            ))}
                          </div>

                          {isAddedOnScreen ? (
                            <span
                              className="flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[13px] font-semibold text-zinc-950 select-none"
                              title="Already active on your desktop"
                            >
                              <Check className="h-3.5 w-3.5" /> Added
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={async () => {
                                await window.deskspace.widgets.create({
                                  widgetType: type,
                                  sizePreset: selectedSize,
                                });
                                notifyBanner(`Added ${meta.name} (${selectedSize}) to your desktop.`);
                              }}
                              className="flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[13px] font-semibold text-zinc-950 transition hover:bg-zinc-200"
                            >
                              <Plus className="h-3.5 w-3.5" /> Add
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2.5 pt-2">
                <h2 className="text-sm font-semibold text-zinc-200">Manage Active Instances</h2>
                <div className="space-y-1.5">
                  {widgets.map((w) => {
                    const activeSz = variantToSizePreset(w.layoutVariant);
                    const customTheme = isWidgetTheme(w.config?.theme) ? w.config.theme : '';
                    return (
                      <div key={w.id} className={`${PANEL} flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 text-xs`}>
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="truncate font-medium text-white">{w.title}</span>
                          <span className="shrink-0 text-[13px] text-zinc-500 tabular-nums">
                            {activeSz} · {w.width}×{w.height}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            aria-label={`Theme for ${w.title}`}
                            value={customTheme}
                            style={{ colorScheme: 'dark' }}
                            onChange={async (e) => {
                              const val = e.target.value;
                              await window.deskspace.widgets.update({
                                id: w.id,
                                config: { ...w.config, theme: isWidgetTheme(val) ? val : null },
                              });
                              const label = isWidgetTheme(val)
                                ? WIDGET_THEMES.find((t) => t.id === val)?.label ?? val
                                : 'Global Theme';
                              notifyBanner(`${w.title} theme updated to ${label}.`);
                            }}
                            className={INPUT_CLS}
                          >
                            <option value="">Global Theme</option>
                            {WIDGET_THEMES.map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                          <div className="flex rounded-lg border border-white/[0.07] bg-[#0A0C10] p-0.5 text-[13px]">
                            {(['small', 'medium', 'large'] as const).map((sz) => (
                              <button
                                key={sz}
                                type="button"
                                onClick={async () => {
                                  await window.deskspace.widgets.setSize(w.id, sz);
                                  notifyBanner(`Resized ${w.title} to ${sz}.`);
                                }}
                                className={`rounded-md px-2 py-0.5 capitalize transition ${activeSz === sz
                                    ? 'bg-white font-semibold text-zinc-950'
                                    : 'text-zinc-400 hover:text-white'
                                  }`}
                              >
                                {sz}
                              </button>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await window.deskspace.widgets.duplicate(w.id);
                              notifyBanner(`Duplicated ${w.title}.`);
                            }}
                            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.07] hover:text-white"
                            title="Duplicate"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await window.deskspace.widgets.reset(w.id);
                              notifyBanner(`Reset ${w.title} to default size & settings.`);
                            }}
                            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.07] hover:text-white"
                            title="Reset size & settings"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await window.deskspace.widgets.update({ id: w.id, isVisible: !w.isVisible });
                              notifyBanner(`${w.isVisible ? 'Hidden' : 'Shown'} ${w.title}.`);
                            }}
                            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/[0.07] hover:text-white"
                            title={w.isVisible ? 'Hide' : 'Show'}
                          >
                            {w.isVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await window.deskspace.widgets.delete(w.id);
                              notifyBanner(`Removed ${w.title} from desktop.`);
                            }}
                            className="rounded-lg p-1.5 text-rose-400/80 transition hover:bg-rose-500/15 hover:text-rose-300"
                            title="Remove"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === 'layouts' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-lg font-semibold tracking-tight text-white">Desktop Layout Profiles</h1>
                <p className="text-xs text-zinc-400">
                  Switch between curated workspaces or clone your current layout.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {profiles.map((p) => (
                  <div
                    key={p.id}
                    className={`${PANEL} flex flex-col justify-between gap-4 p-4 ${p.isActive ? 'border-white/25' : ''
                      }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-white">{p.name}</span>
                        {p.isActive && (
                          <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[12px] font-medium text-emerald-300">
                            Active
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-zinc-400">{p.description}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      {!p.isActive && (
                        <button
                          type="button"
                          onClick={async () => {
                            await window.deskspace.profiles.activate(p.id);
                            notifyBanner(`Switched to ${p.name} layout.`);
                          }}
                          className={BTN_PRIMARY}
                        >
                          Activate Layout
                        </button>
                      )}
                      {profiles.length > 1 && (
                        <button
                          type="button"
                          onClick={async () => {
                            await window.deskspace.profiles.delete(p.id);
                            notifyBanner(`Deleted ${p.name} profile.`);
                          }}
                          className="rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-xs text-rose-300 transition hover:bg-rose-500/15"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newProfileName.trim()) return;
                  await window.deskspace.profiles.create({
                    name: newProfileName.trim(),
                    description: 'Custom cloned desktop layout',
                    cloneFromProfileId: activeProfile?.id,
                  });
                  setNewProfileName('');
                  notifyBanner('Saved new custom profile cloned from current layout.');
                }}
                className={`${PANEL} flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center`}
              >
                <input
                  type="text"
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  placeholder="New profile name (clones current widgets)..."
                  className={`${INPUT_CLS} w-full flex-1 py-2`}
                />
                <button type="submit" className={BTN_PRIMARY}>
                  Save Current Layout
                </button>
              </form>
            </div>
          )}

          {tab === 'analytics' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="text-lg font-semibold tracking-tight text-white">Productivity Scoring Weights</h1>
                  <p className="text-xs text-zinc-400">
                    All weekly productivity history and scoring weights stay strictly inside your local SQLite database.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {weightsDirty && (
                    <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[12px] font-medium text-amber-300">
                      Unsaved changes
                    </span>
                  )}
                  {weightsDirty && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraftSettings((prev) =>
                          prev
                            ? {
                              ...prev,
                              scoringWeights: settings.scoringWeights,
                              weeklyGoalFocusMinutes: settings.weeklyGoalFocusMinutes,
                            }
                            : prev
                        )
                      }
                      className={BTN_GLASS}
                    >
                      Discard
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void updateSettings(
                        {
                          scoringWeights: draftSettings.scoringWeights,
                          weeklyGoalFocusMinutes: draftSettings.weeklyGoalFocusMinutes,
                        },
                        'Scoring weights & weekly focus target saved.'
                      )
                    }
                    className={`${BTN_PRIMARY} inline-flex items-center gap-1.5`}
                  >
                    <Save className="h-3.5 w-3.5" /> Save Changes
                  </button>
                </div>
              </div>

              <div className={`${PANEL} space-y-3 p-4`}>
                <h2 className="text-sm font-semibold text-white">Score Model Weights (%)</h2>
                <p className="text-[13px] text-zinc-400">
                  Personal heuristic weights (normalised automatically to 0–100; resets every Monday morning).
                </p>
                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  {(['tasks', 'coding', 'focus', 'goals'] as const).map((k) => (
                    <label key={k} className={`${SUBPANEL} p-3 capitalize text-zinc-300`}>
                      {k}
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={draftSettings.scoringWeights[k]}
                        onChange={(e) =>
                          setDraftSettings((prev) =>
                            prev
                              ? {
                                ...prev,
                                scoringWeights: {
                                  ...prev.scoringWeights,
                                  [k]: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                                },
                              }
                              : prev
                          )
                        }
                        className={`${INPUT_CLS} mt-1.5 w-full`}
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className={`${PANEL} space-y-3 p-4`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-white">Focus Mode — Weekly Target</h2>
                    <p className="text-[13px] text-zinc-400">
                      Time passed on the Focus timer counts continuously toward this Monday–Sunday goal.
                    </p>
                  </div>
                  <span className="rounded-md border border-white/[0.08] bg-[#0B0D12] px-2.5 py-1 text-xs font-medium text-zinc-200 tabular-nums">
                    {Math.floor(draftSettings.weeklyGoalFocusMinutes / 60)}h {draftSettings.weeklyGoalFocusMinutes % 60}m / week ({draftSettings.weeklyGoalFocusMinutes} min)
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <label className={`${SUBPANEL} p-3 text-zinc-300`}>
                    Target Hours
                    <input
                      type="number"
                      min={0}
                      max={168}
                      value={Math.floor(draftSettings.weeklyGoalFocusMinutes / 60)}
                      onChange={(e) => {
                        const hrs = Math.max(0, Math.min(168, Math.floor(Number(e.target.value) || 0)));
                        const mins = draftSettings.weeklyGoalFocusMinutes % 60;
                        const total = Math.max(15, Math.min(10080, hrs * 60 + mins));
                        setDraftSettings((prev) =>
                          prev ? { ...prev, weeklyGoalFocusMinutes: total } : prev
                        );
                      }}
                      className={`${INPUT_CLS} mt-1.5 w-full`}
                    />
                  </label>
                  <label className={`${SUBPANEL} p-3 text-zinc-300`}>
                    Additional Minutes
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={draftSettings.weeklyGoalFocusMinutes % 60}
                      onChange={(e) => {
                        const hrs = Math.floor(draftSettings.weeklyGoalFocusMinutes / 60);
                        const mins = Math.max(0, Math.min(59, Math.floor(Number(e.target.value) || 0)));
                        const total = Math.max(15, Math.min(10080, hrs * 60 + mins));
                        setDraftSettings((prev) =>
                          prev ? { ...prev, weeklyGoalFocusMinutes: total } : prev
                        );
                      }}
                      className={`${INPUT_CLS} mt-1.5 w-full`}
                    />
                  </label>
                </div>

                <div className="flex justify-end border-t border-white/[0.06] pt-3">
                  <button
                    type="button"
                    onClick={() =>
                      void updateSettings(
                        { weeklyGoalFocusMinutes: draftSettings.weeklyGoalFocusMinutes },
                        `Weekly focus target saved (${Math.floor(draftSettings.weeklyGoalFocusMinutes / 60)}h ${draftSettings.weeklyGoalFocusMinutes % 60}m).`
                      )
                    }
                    className={`${BTN_PRIMARY} inline-flex items-center gap-1.5`}
                  >
                    <Save className="h-3.5 w-3.5" /> Save Weekly Target
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'appearance' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="text-lg font-semibold tracking-tight text-white">Appearance & Layering</h1>

                </div>
                <div className="flex items-center gap-2">
                  {appearanceDirty && (
                    <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2.5 py-0.5 text-[12px] font-medium text-amber-300">
                      Unsaved changes
                    </span>
                  )}
                  {appearanceDirty && (
                    <button
                      type="button"
                      onClick={() => {
                        setDraftSettings((prev) => {
                          if (!prev) return prev;
                          const reverted = {
                            ...prev,
                            widgetTheme: settings.widgetTheme,
                            themeMode: settings.themeMode,
                            glassOpacity: settings.glassOpacity,
                            cornerRadius: settings.cornerRadius,
                            fontPreset: settings.fontPreset,
                            layeringMode: settings.layeringMode,
                            snapToGrid: settings.snapToGrid,
                          };
                          applyThemeCssVars(reverted);
                          return reverted;
                        });
                        void window.deskspace.settings.preview(null);
                        notifyBanner('Reverted unsaved appearance changes.');
                      }}
                      className={BTN_GLASS}
                    >
                      Discard
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void updateSettings(
                        {
                          widgetTheme: draftSettings.widgetTheme,
                          themeMode: draftSettings.themeMode,
                          glassOpacity: draftSettings.glassOpacity,
                          cornerRadius: draftSettings.cornerRadius,
                          fontPreset: draftSettings.fontPreset,
                          layeringMode: draftSettings.layeringMode,
                          snapToGrid: draftSettings.snapToGrid,
                        },
                        'Appearance & layering settings saved.'
                      )
                    }
                    className={`${BTN_PRIMARY} inline-flex items-center gap-1.5`}
                  >
                    <Save className="h-3.5 w-3.5" /> Save Settings
                  </button>
                </div>
              </div>

              {/* Widget Theme Selector */}
              <div className={`${PANEL} space-y-3.5 p-4 text-xs`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-white">Global Widget Theme</div>

                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await updateSettings({ widgetTheme: draftSettings.widgetTheme });
                      await window.deskspace.widgets.applyThemeAll(draftSettings.widgetTheme);
                      const label =
                        WIDGET_THEMES.find((t) => t.id === draftSettings.widgetTheme)?.label ??
                        draftSettings.widgetTheme;
                      notifyBanner(`Saved & applied "${label}" theme to all desktop widgets.`);
                    }}
                    className={BTN_GLASS}
                  >
                    Apply to All Widgets
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {WIDGET_THEMES.map((t) => {
                    const selected = draftSettings.widgetTheme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => updateAppearanceDraft({ widgetTheme: t.id as WidgetTheme })}
                        className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${selected
                            ? 'border-white/35 bg-white/[0.09] text-white'
                            : 'border-white/[0.07] bg-[#0D0F14] text-zinc-300 hover:border-white/[0.15]'
                          }`}
                      >
                        <div className="flex w-full items-center justify-between">
                          <span className="font-semibold">{t.label}</span>
                          {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                        </div>
                        <span className="mt-1 text-[12px] text-zinc-400">{t.tagline}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className={`${PANEL} space-y-3.5 p-4 text-xs`}>
                  <div className="font-semibold text-white">Theme Mode & Glass Opacity</div>
                  <div className="flex gap-2">
                    {(['dark', 'light', 'transparent'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => updateAppearanceDraft({ themeMode: m })}
                        className={`flex-1 rounded-lg py-1.5 font-medium capitalize transition ${draftSettings.themeMode === m
                            ? 'bg-white text-zinc-950'
                            : 'border border-white/[0.07] bg-[#0D0F14] text-zinc-300 hover:border-white/[0.15]'
                          }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>

                  <div className="pt-2">
                    <div className="flex justify-between text-zinc-300">
                      <span>Glass Opacity</span>
                      <span className="tabular-nums">{Math.round(draftSettings.glassOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.04}
                      max={0.95}
                      step={0.02}
                      value={draftSettings.glassOpacity}
                      onChange={(e) =>
                        updateAppearanceDraft({ glassOpacity: Number(e.target.value) })
                      }
                      className="mt-2 w-full accent-white"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#0D0F14] px-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-white/25 shadow-sm"
                        style={{ backgroundColor: 'var(--ds-accent)' }}
                      />
                      <div className="min-w-0">
                        <div className="font-medium text-white">Wallpaper-Adaptive Accent</div>
                        <div className="truncate text-[11px] text-zinc-400">
                          Auto-synced from your Windows background ({settings.accentColor})
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        const synced = await window.deskspace.settings.syncWallpaperAccent();
                        setSettings(synced);
                        setDraftSettings(synced);
                        applyThemeCssVars(synced);
                        notifyBanner(`Accent synced to wallpaper (${synced.accentColor}).`);
                      }}
                      className={`${BTN_GLASS} shrink-0 px-2.5 py-1 text-[11px]`}
                    >
                      Resync
                    </button>
                  </div>
                </div>

                <div className={`${PANEL} space-y-3.5 p-4 text-xs`}>
                  <div className="font-semibold text-white">Corner Radius & Typography</div>
                  <div className="flex gap-2">
                    {(['sharp', 'rounded', 'pill'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => updateAppearanceDraft({ cornerRadius: r })}
                        className={`flex-1 rounded-lg py-1.5 font-medium capitalize transition ${draftSettings.cornerRadius === r
                            ? 'bg-white text-zinc-950'
                            : 'border border-white/[0.07] bg-[#0D0F14] text-zinc-300 hover:border-white/[0.15]'
                          }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>

                  <select
                    value={draftSettings.fontPreset}
                    style={{ colorScheme: 'dark' }}
                    onChange={(e) =>
                      updateAppearanceDraft({
                        fontPreset: e.target.value as AppSettings['fontPreset'],
                      })
                    }
                    className={`${INPUT_CLS} w-full py-2`}
                  >
                    <option value="google-sans">Google Sans Style (Plus Jakarta)</option>
                    <option value="geist">DM Sans (Geometric Clean)</option>
                    <option value="jetbrains">JetBrains Mono (Developer)</option>
                    <option value="system">Windows System UI</option>
                  </select>

                  <div className="pt-1 font-semibold text-white">Windows Desktop Layering Mode</div>
                  <div className="space-y-1.5">
                    {(
                      [
                        ['desktop', 'Desktop Layer (Default)', 'Stays behind normal apps, above wallpaper, Win+D resilient'],
                        ['pinned', 'Pinned to Desktop (WorkerW)', 'Attaches to WorkerW on Win10 / Win11 23H2; auto-falls back to Desktop Layer on Win11 24H2+'],
                        ['floating', 'Floating Overlay (Fallback)', 'Floats above normal windows for quick HUD access'],
                      ] as const
                    ).map(([mode, title, desc]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => updateAppearanceDraft({ layeringMode: mode })}
                        className={`w-full rounded-xl border p-2.5 text-left transition ${draftSettings.layeringMode === mode
                            ? 'border-white/30 bg-white/[0.08] text-white'
                            : 'border-white/[0.06] bg-[#0D0F14] text-zinc-300 hover:border-white/[0.14]'
                          }`}
                      >
                        <div className="font-medium">{title}</div>
                        <div className="mt-0.5 text-[12px] text-zinc-400">{desc}</div>
                      </button>
                    ))}
                  </div>

                  <label className="flex items-center justify-between pt-1 text-zinc-300">
                    <span>Snap widgets to {draftSettings.gridSize}px grid</span>
                    <input
                      type="checkbox"
                      checked={draftSettings.snapToGrid}
                      onChange={(e) => updateAppearanceDraft({ snapToGrid: e.target.checked })}
                      className="accent-white"
                    />
                  </label>
                </div>
              </div>
            </div>
          )}

          {tab === 'system' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-lg font-semibold tracking-tight text-white">System, Integrations & Backups</h1>
                <p className="text-xs text-zinc-400">
                  Configure Windows startup, global shortcuts, developer profiles, and local backups.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 text-xs lg:grid-cols-2">
                {/* Startup & Shortcuts */}
                <div className={`${PANEL} flex flex-col justify-between gap-3 p-4`}>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-semibold text-white">
                        <Monitor className="h-4 w-4 text-zinc-300" /> Windows Integration
                      </div>
                      {windowsDirty && (
                        <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                          Unsaved
                        </span>
                      )}
                    </div>
                    <label className="flex items-center justify-between text-zinc-300">
                      <span>Launch DESKSPACE automatically at Windows startup</span>
                      <input
                        type="checkbox"
                        checked={draftSettings.launchAtStartup}
                        onChange={(e) =>
                          setDraftSettings((prev) =>
                            prev ? { ...prev, launchAtStartup: e.target.checked } : prev
                          )
                        }
                        className="accent-white"
                      />
                    </label>

                    <div className="flex items-center gap-2 pt-2 font-semibold text-white">
                      <Keyboard className="h-4 w-4 text-zinc-300" /> Global Shortcuts
                    </div>
                    {(
                      [
                        ['toggleControlCentre', 'Open Control Centre'],
                        ['toggleWidgetsVisibility', 'Show/Hide Widgets'],
                        ['peekWidgets', 'Peek Widgets Forward'],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                        <span className="text-zinc-400">{label}</span>
                        <input
                          type="text"
                          value={draftSettings.shortcuts[key] ?? ''}
                          onChange={(e) =>
                            setDraftSettings((prev) =>
                              prev
                                ? {
                                  ...prev,
                                  shortcuts: { ...prev.shortcuts, [key]: e.target.value },
                                }
                                : prev
                            )
                          }
                          className={`${INPUT_CLS} w-full font-mono text-[13px] sm:w-56`}
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end border-t border-white/[0.06] pt-3">
                    <button
                      type="button"
                      onClick={() =>
                        void updateSettings(
                          {
                            launchAtStartup: draftSettings.launchAtStartup,
                            shortcuts: draftSettings.shortcuts,
                          },
                          'Windows & shortcut settings saved.'
                        )
                      }
                      className={`${BTN_PRIMARY} inline-flex items-center gap-1.5`}
                    >
                      <Save className="h-3.5 w-3.5" /> Save Windows & Shortcuts
                    </button>
                  </div>
                </div>

                {/* Integrations & Weather */}
                <div className={`${PANEL} flex flex-col justify-between gap-3 p-4`}>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-semibold text-white">
                        <Activity className="h-4 w-4 text-zinc-300" /> Developer & Weather Config
                      </div>
                      {integrationsDirty && (
                        <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                          Unsaved
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 text-zinc-400 sm:grid-cols-2">
                      <label>
                        GitHub Username
                        <input
                          type="text"
                          value={draftSettings.integrations.githubUsername}
                          onChange={(e) =>
                            setDraftSettings((prev) =>
                              prev
                                ? {
                                  ...prev,
                                  integrations: { ...prev.integrations, githubUsername: e.target.value },
                                }
                                : prev
                            )
                          }
                          className={`${INPUT_CLS} mt-1 w-full`}
                        />
                      </label>
                      <label>
                        LeetCode Username
                        <input
                          type="text"
                          value={draftSettings.integrations.leetcodeUsername}
                          onChange={(e) =>
                            setDraftSettings((prev) =>
                              prev
                                ? {
                                  ...prev,
                                  integrations: { ...prev.integrations, leetcodeUsername: e.target.value },
                                }
                                : prev
                            )
                          }
                          className={`${INPUT_CLS} mt-1 w-full`}
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <div className="font-semibold text-white">Temperature Unit</div>
                      <div className="flex rounded-lg border border-white/[0.08] bg-[#0A0C10] p-0.5 text-[12px]">
                        {(['celsius', 'fahrenheit'] as const).map((unit) => (
                          <button
                            key={unit}
                            type="button"
                            onClick={() =>
                              setDraftSettings((prev) =>
                                prev ? { ...prev, weather: { ...prev.weather, unit } } : prev
                              )
                            }
                            className={`rounded-md px-2 py-0.5 transition ${draftSettings.weather.unit === unit
                                ? 'bg-white font-semibold text-zinc-950'
                                : 'text-zinc-400 hover:text-white'
                              }`}
                          >
                            {unit === 'celsius' ? '°C' : '°F'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end border-t border-white/[0.06] pt-3">
                    <button
                      type="button"
                      onClick={async () => {
                        await updateSettings(
                          {
                            integrations: draftSettings.integrations,
                            weather: {
                              ...settings.weather,
                              unit: draftSettings.weather.unit,
                            },
                          },
                          'Developer & weather settings saved.'
                        );
                        if (draftSettings.weather.unit !== settings.weather.unit) {
                          await window.deskspace.weather.get(true);
                        }
                      }}
                      className={`${BTN_PRIMARY} inline-flex items-center gap-1.5`}
                    >
                      <Save className="h-3.5 w-3.5" /> Save Config
                    </button>
                  </div>
                </div>
              </div>

              {/* Backup & Restore */}
              <div className={`${PANEL} space-y-3 p-4 text-xs`}>
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <Database className="h-4 w-4 text-zinc-300" /> Backup, Export & Restore
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const created = await window.deskspace.backup.create();
                        setBackups(await window.deskspace.backup.list());
                        notifyBanner(`Backup created: ${created.filename}`);
                      }}
                      className={BTN_PRIMARY}
                    >
                      Backup Now
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const p = await window.deskspace.backup.exportJson();
                        if (p) notifyBanner(`Exported JSON to ${p}`);
                      }}
                      className={`${BTN_GLASS} flex items-center gap-1`}
                    >
                      <Download className="h-3.5 w-3.5" /> Export JSON
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const p = await window.deskspace.backup.exportTasksCsv();
                        if (p) notifyBanner(`Exported tasks CSV to ${p}`);
                      }}
                      className={`${BTN_GLASS} flex items-center gap-1`}
                    >
                      <Download className="h-3.5 w-3.5" /> Tasks CSV
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await window.deskspace.backup.restoreFile();
                        if (ok) {
                          await refreshAll();
                          notifyBanner('Backup restored.');
                        }
                      }}
                      className={`${BTN_GLASS} flex items-center gap-1`}
                    >
                      <Upload className="h-3.5 w-3.5" /> Restore File
                    </button>
                    {appInfo?.dataDir && (
                      <button
                        type="button"
                        onClick={() => void window.deskspace.links.open('folder', appInfo.dataDir)}
                        className={`${BTN_GLASS} flex items-center gap-1`}
                      >
                        <FolderOpen className="h-3.5 w-3.5" /> Open Data Dir
                      </button>
                    )}
                  </div>
                </div>

                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  {backups.map((b) => (
                    <div
                      key={b.filename}
                      className={`${SUBPANEL} flex flex-wrap items-center justify-between gap-2 px-3 py-2`}
                    >
                      <span className="min-w-0 truncate font-mono text-[13px] text-zinc-200">{b.filename}</span>
                      <div className="flex flex-wrap items-center gap-3 text-zinc-400">
                        <span>{formatBytes(b.sizeBytes)}</span>
                        <span>{new Date(b.createdAt).toLocaleString()}</span>
                        <button
                          type="button"
                          onClick={async () => {
                            await window.deskspace.backup.restoreFile(b.path);
                            await refreshAll();
                            notifyBanner(`Restored backup: ${b.filename}`);
                          }}
                          className="font-medium text-white hover:underline"
                        >
                          Restore
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Floating Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className="fixed right-5 bottom-5 z-50 flex max-w-md items-center gap-2.5 rounded-xl border border-emerald-400/30 bg-[#111622]/95 px-4 py-2.5 text-xs font-medium text-zinc-100 shadow-[0_14px_34px_rgba(0,0,0,0.6)] backdrop-blur-xl"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span className="min-w-0 flex-1">{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="rounded p-0.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
