import React, { useEffect, useState } from 'react';
import { WidgetInstance } from '@shared/types';
import { WidgetShell } from '../components/WidgetShell';
import { useAppSettings } from '../hooks/useAppSettings';
import { WidgetRouter } from '../widgets/WidgetRouter';

export const WidgetPage: React.FC<{ widgetId: string }> = ({ widgetId }) => {
  const settings = useAppSettings();
  const [widget, setWidget] = useState<WidgetInstance | null>(null);

  useEffect(() => {
    void window.deskspace.widgets.get(widgetId).then(setWidget);
    return window.deskspace.widgets.onChange((list) => {
      const found = list.find((w) => w.id === widgetId);
      if (found) setWidget(found);
    });
  }, [widgetId]);

  if (!settings || !widget) {
    return <div className="h-full w-full bg-transparent" />;
  }

  return (
    <WidgetShell widget={widget} settings={settings}>
      <WidgetRouter widget={widget} />
    </WidgetShell>
  );
};
