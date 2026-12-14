import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

export interface RealtimeEvent {
  type: string;
  payload: any;
  at: string;
}

interface RealtimeApi {
  connected: boolean;
  lastEvent: RealtimeEvent | null;
  version: number;
}

const RealtimeContext = createContext<RealtimeApi>({ connected: false, lastEvent: null, version: 0 });

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [lastEvent, setLastEvent] = useState<RealtimeEvent | null>(null);
  const [version, setVersion] = useState(0);
  const socketRef = useRef<WebSocket | null>(null);
  const attempts = useRef(0);

  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      try {
        const ws = new WebSocket(`${protocol}://${window.location.host}/ws`);
        socketRef.current = ws;

        ws.onopen = () => {
          attempts.current = 0;
          setConnected(true);
        };
        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data) as RealtimeEvent;
            setLastEvent(data);
            setVersion((v) => v + 1);
          } catch {
            /* ignore */
          }
        };
        ws.onclose = () => {
          setConnected(false);
          if (closed) return;
          attempts.current += 1;
          const delay = Math.min(8000, 1000 * attempts.current);
          reconnectTimer = setTimeout(connect, delay);
        };
        ws.onerror = () => ws.close();
      } catch {
        reconnectTimer = setTimeout(connect, 3000);
      }
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      socketRef.current?.close();
    };
  }, []);

  return (
    <RealtimeContext.Provider value={{ connected, lastEvent, version }}>{children}</RealtimeContext.Provider>
  );
}

export function useRealtime() {
  return useContext(RealtimeContext);
}
