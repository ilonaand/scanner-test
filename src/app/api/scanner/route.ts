import { applicationHardware, workstation } from '@/server/application-hardware';
import type { Bindings } from '@/server/hardware/catalog.js';
import { linkStatus, state } from '@/server/hardware/station.js';

export const runtime = 'nodejs';

const deviceId = 'scanner';
const pending = new Map<string, Promise<Response>>();

function describeConnection(mode: 'real' | 'emulator', defaults: Record<string, string> = {}) {
  const bindings: Bindings = mode === 'real'
    ? JSON.parse(process.env.NAYTRON_HARDWARE_BINDINGS || '{}')
    : {};
  const settings = { ...defaults, ...bindings[deviceId]?.settings };
  const port = (settings.port || settings.path || '').trim();
  const parity = settings.parity || 'none';
  const format = `${settings.dataBits || '8'}${parity[0].toUpperCase()}${settings.stopBits || '1'}`;
  let endpoint = 'эмулятор';
  if (mode === 'real') {
    endpoint = port ? `порт ${port.replace(/^COM(?=\d+$)/i, '')}` : 'порт (номер не передан)';
  }
  return `${endpoint} · ${settings.baudRate || '9600'} · ${format}`;
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin || URL.parse(origin)?.host !== request.headers.get('host')) {
    return Response.json({ error: 'forbidden' }, { status: 403 });
  }

  const action = new URL(request.url).searchParams.get('action');
  if (action !== 'connect' && action !== 'disconnect') {
    return Response.json({ error: 'invalid_action' }, { status: 400 });
  }

  const { api, modules } = applicationHardware();
  const desktop = Boolean(modules);
  const mode = api.mode(deviceId);
  let station: string;
  try {
    station = workstation(request);
  } catch {
    return Response.json({ error: 'hardware_session_required' }, { status: 403 });
  }

  // Serialize transitions for the same workstation, including multiple tabs.
  const operation = (pending.get(station) ?? Promise.resolve()).then(async () => {
    if (action === 'disconnect') {
      try {
        // This application owns one input. Close the runtime's connector and discard its decoder.
        if (mode === 'real') await api.close();
        linkStatus(api.directory, station, deviceId, 'disconnected');
        return Response.json({ state: 'disconnected', desktop });
      } catch {
        return Response.json({ state: 'close-failed', desktop }, { status: 503 });
      }
    }

    try {
      const description = describeConnection(mode, api.device(deviceId).settings);
      if (mode === 'emulator') await api.command(station, deviceId, 'open', null);
      const minimumRevision = state(api.directory, station).revision;
      if (mode === 'real') {
        await api.openInput(station, deviceId);
      } else {
        linkStatus(api.directory, station, deviceId, 'connected');
      }
      return Response.json({ state: 'connected', desktop, mode, description, minimumRevision });
    } catch {
      return Response.json({ state: 'connect-failed', desktop }, { status: 409 });
    }
  });

  pending.set(station, operation);
  try {
    return await operation;
  } finally {
    if (pending.get(station) === operation) pending.delete(station);
  }
}
