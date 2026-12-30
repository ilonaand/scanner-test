import { join } from 'node:path';
import { homedir } from 'node:os';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { createHardwareRuntime } from './hardware/runtime.js';
import {
  hardwareKey,
  readStationCookie,
  stationCookie,
} from './hardware/session.js';
import { drivers } from '../hardware/drivers';
export { authorizeHardwareOperator } from '../hardware/drivers';

const shared = globalThis as typeof globalThis & {
  naytronAppHardware?: ReturnType<typeof initialize>;
};
function initialize() {
  const root = process.cwd();
  const manifest = parse(readFileSync(join(root, 'app.manifest.yaml'), 'utf8'));
  if (
    manifest.hardware !== 'hardware/devices.json' ||
    !/^[a-f0-9]{32}$/.test(manifest.applicationId)
  )
    throw Error('hardware_not_configured');
  const appId: string = manifest.applicationId;
  const modules =
    process.env.NAYTRON_DESKTOP_DATA_DIR &&
    process.env.NAYTRON_HARDWARE_MODULES;
  const directory =
    process.env.NAYTRON_HARDWARE_DATA_DIR ||
    join(
      process.env.NAYTRON_DESKTOP_DATA_DIR ||
        join(homedir(), '.naytron', 'simulations'),
      appId
    );
  const api = createHardwareRuntime({
    root,
    directory,
    drivers,
    modules,
    bindings: modules
      ? JSON.parse(process.env.NAYTRON_HARDWARE_BINDINGS || '{}')
      : undefined,
  });
  const key = hardwareKey(directory);
  return {
    api,
    key,
    modules,
    cookie: 'naytron_hw_' + appId,
    tickets: new Map<string, { station: string; expires: number }>(),
  };
}
export const applicationHardware = () =>
  (shared.naytronAppHardware ??= initialize());
export function workstation(request: Request) {
  const h = applicationHardware();
  if (h.modules) return h.api.initialize('0'.repeat(32));
  const cookie = request.headers
    .get('cookie')
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(h.cookie + '='))
    ?.slice(h.cookie.length + 1);
  const id = readStationCookie(cookie || '', h.key);
  if (!id) throw Error('hardware_session_required');
  return h.api.initialize(id);
}
export function issueSession(
  station = randomBytes(16).toString('hex'),
  secure = false
) {
  const h = applicationHardware();
  return (
    h.cookie +
    '=' +
    stationCookie(station, h.key) +
    '; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000' +
    (secure ? '; Secure' : '')
  );
}
export function controlKey(header: string | null) {
  const key = process.env.NAYTRON_HARDWARE_CONTROL_KEY;
  return (
    !!key &&
    !!header &&
    timingSafeEqual(
      createHash('sha256').update(header).digest(),
      createHash('sha256').update('Bearer ' + key).digest()
    )
  );
}
