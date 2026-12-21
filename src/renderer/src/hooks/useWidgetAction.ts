import { useEffect, useRef } from 'react';

export function useWidgetAction(
  widgetId: string,
  handler: (action: string, payload?: unknown) => void
) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const listener = (ev: Event) => {
      const detail = (ev as CustomEvent<{ widgetId: string; action: string; payload?: unknown }>).detail;
      if (detail?.widgetId === widgetId) {
        handlerRef.current(detail.action, detail.payload);
      }
    };
    window.addEventListener('deskspace:widget-action', listener);
    return () => window.removeEventListener('deskspace:widget-action', listener);
  }, [widgetId]);
}
