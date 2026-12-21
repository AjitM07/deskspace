import React from 'react';
import { WidgetInstance } from '@shared/types';
import { CalendarWidget } from './CalendarWidget';
import { ClockWidget } from './ClockWidget';
import { CodingHeatmapWidget } from './CodingHeatmapWidget';
import { CountdownWidget } from './CountdownWidget';
import { DevQuickAccessWidget } from './DevQuickAccessWidget';
import { NotesWidget } from './NotesWidget';
import { PomodoroWidget } from './PomodoroWidget';
import { ProductivityScoreWidget } from './ProductivityScoreWidget';
import { QuickLinksWidget } from './QuickLinksWidget';
import { TodoWidget } from './TodoWidget';
import { WeatherWidget } from './WeatherWidget';

export const WidgetRouter: React.FC<{ widget: WidgetInstance }> = ({ widget }) => {
  switch (widget.widgetType) {
    case 'clock':
      return <ClockWidget widget={widget} />;
    case 'calendar':
      return <CalendarWidget widget={widget} />;
    case 'todo':
      return <TodoWidget widget={widget} />;
    case 'notes':
      return <NotesWidget widget={widget} />;
    case 'pomodoro':
      return <PomodoroWidget widget={widget} />;
    case 'coding-heatmap':
      return <CodingHeatmapWidget widget={widget} />;
    case 'dev-quick-access':
      return <DevQuickAccessWidget widget={widget} />;
    case 'productivity-score':
      return <ProductivityScoreWidget widget={widget} />;
    case 'weather':
      return <WeatherWidget widget={widget} />;
    case 'quick-links':
      return <QuickLinksWidget widget={widget} />;
    case 'countdown':
      return <CountdownWidget widget={widget} />;
    default:
      return <div className="text-xs opacity-60">Unknown widget type</div>;
  }
};
