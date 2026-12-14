type RealtimeSocket = {
  readyState: number;
  send: (data: string) => void;
  on: (event: string, cb: (...args: any[]) => void) => void;
};

const clients = new Set<RealtimeSocket>();

export interface RealtimeEvent {
  type: string;
  payload: unknown;
  at: string;
}

export const realtime = {
  add(socket: RealtimeSocket) {
    clients.add(socket);
  },
  remove(socket: RealtimeSocket) {
    clients.delete(socket);
  },
  get clientCount() {
    return clients.size;
  },
  broadcast(type: string, payload: unknown = {}) {
    const message: RealtimeEvent = { type, payload, at: new Date().toISOString() };
    const raw = JSON.stringify(message);
    for (const client of clients) {
      try {
        if (client.readyState === 1) client.send(raw);
      } catch {
        clients.delete(client);
      }
    }
  }
};
