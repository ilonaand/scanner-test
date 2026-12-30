'use client';

import { useEffect, useState } from 'react';

type Mode = 'real' | 'emulator';
type Connected = { state: 'connected'; mode: Mode; description: string; minimumRevision: number };
type Connection = Connected | {
  state: 'connecting' | 'disconnecting' | 'disconnected' | 'connect-failed' | 'close-failed';
};
type Snapshot = {
  revision: number;
  modes: { scanner?: Mode };
  readings: Record<string, { mode: Mode; value: unknown; sequence?: number }>;
  connections?: { scanner?: 'connected' | 'disconnected' | 'invalid_frame' | 'connection_failed' };
};

type Reply = Connection & { desktop?: boolean };

type Action = 'connect' | 'disconnect';
const labels = {
  connecting: 'Подключение…',
  disconnecting: 'Освобождение порта…',
  disconnected: 'Отключено — порт свободен',
  'connect-failed': 'Не удалось подключиться: порт занят или не существует',
  'close-failed': 'Не удалось освободить порт. Повторите отключение.',
  lost: 'Связь со сканером потеряна',
};

async function requestConnection(action: Action): Promise<Reply> {
  const fallback = action === 'connect' ? 'connect-failed' : 'close-failed';
  try {
    if (action === 'connect') {
      const session = await fetch('/api/hardware/session', { method: 'POST' });
      if (!session.ok) return { state: fallback };
    }
    const response = await fetch(`/api/scanner?action=${action}`, { method: 'POST' });
    const reply = await response.json() as Reply;
    if (response.ok || reply.state === fallback) return reply;
  } catch {
    // A transport error is never shown as a successful open or close.
  }
  return { state: fallback };
}

export default function Scanner() {
  const [connection, setConnection] = useState<Connection>({ state: 'connecting' });
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [lastReading, setLastReading] = useState<{ value: string; sequence: number }>();
  const [desktop, setDesktop] = useState(false);
  const [events, setEvents] = useState(false);

  useEffect(() => {
    let mounted = true;
    // Scheduled after mounting so a discarded development render cannot open the port.
    void Promise.resolve().then(async () => {
      if (!mounted) return;
      const reply = await requestConnection('connect');
      if (!mounted) return;
      setConnection(reply);
      setDesktop(reply.desktop ?? false);
      setEvents(Boolean(reply.desktop !== undefined));
    });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!events) return;
    const stream = new EventSource('/api/hardware/events');
    stream.onmessage = ({ data }) => {
      try {
        setSnapshot(JSON.parse(data) as Snapshot);
      } catch {
        // The next valid snapshot can be consumed independently.
      }
    };
    return () => stream.close();
  }, [events]);

  const link = snapshot?.connections?.scanner;
  const lost = connection.state === 'connected'
    && snapshot !== undefined
    && snapshot.revision > connection.minimumRevision
    && (link === 'disconnected' || link === 'connection_failed');

  useEffect(() => {
    if (connection.state !== 'connected' || lost || snapshot?.modes.scanner !== connection.mode) return;
    const reading = snapshot.readings['scanner/barcode'];
    if (!reading || reading.mode !== connection.mode || typeof reading.value !== 'string'
      || reading.value === '' || reading.sequence === undefined || reading.sequence <= connection.minimumRevision) return;
    const { value, sequence } = reading;
    setLastReading((previous) => previous?.sequence === sequence ? previous : { value, sequence });
  }, [connection, lost, snapshot]);

  async function changeConnection(action: Action) {
    setConnection({ state: action === 'connect' ? 'connecting' : 'disconnecting' });
    const reply = await requestConnection(action);
    if (reply.desktop !== undefined) {
      setDesktop(reply.desktop);
      setEvents(true);
    }
    setConnection(reply);
  }

  const phase = lost ? 'lost' : connection.state;
  const status = phase === 'connected' && connection.state === 'connected'
    ? `Подключено: ${connection.description}`
    : labels[phase === 'connected' ? 'connecting' : phase];
  const pending = phase === 'connecting' || phase === 'disconnecting';
  const canDisconnect = phase === 'connected' || phase === 'close-failed';

  return (
    <main className="scanner">
      <header className="scanner-header">
        <span className="scanner-brand"><span className="barcode-mark" aria-hidden="true" />Тест сканера</span>
        <span className="scanner-model">DBS-3208</span>
      </header>

      <h1>Сканер</h1>
      <section className="display" aria-label="Последний штрихкод">
        <p className="display-label">Последний штрихкод</p>
        <output className={lastReading ? 'code' : 'placeholder'} aria-label="Код" dir="auto">
          {lastReading?.value ?? 'Отсканируйте штрихкод'}
        </output>
      </section>

      <div className="connection-panel">
        <div className="connection-state" data-state={phase}>
          <span className="status-dot" aria-hidden="true" />
          <p role="status">{status}</p>
        </div>
        <div className="actions">
          <button type="button" className="primary" disabled={pending || canDisconnect} onClick={() => void changeConnection('connect')}>
            Подключить
          </button>
          <button type="button" disabled={!canDisconnect} onClick={() => void changeConnection('disconnect')}>
            Отключить
          </button>
        </div>
      </div>
      {desktop && <a className="settings-link" href="/hardware-settings">Режим оборудования <span aria-hidden="true">↗</span></a>}
    </main>
  );
}
