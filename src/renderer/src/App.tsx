import React, { useEffect, useState } from 'react';
import { ControlCentre } from './pages/ControlCentre';
import { WidgetPage } from './pages/WidgetPage';

type AppRoute = { view: 'control-centre' } | { view: 'widget'; widgetId: string };

function parseHashRoute(): AppRoute {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash.startsWith('/widget/')) {
    const widgetId = hash.slice('/widget/'.length);
    if (widgetId) return { view: 'widget', widgetId };
  }
  return { view: 'control-centre' };
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<AppRoute>(parseHashRoute);

  useEffect(() => {
    const onHash = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (route.view === 'widget') {
    return <WidgetPage widgetId={route.widgetId} />;
  }

  return <ControlCentre />;
};
