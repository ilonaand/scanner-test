import { randomBytes } from 'node:crypto';
import {
  applicationHardware,
  authorizeHardwareOperator,
  controlKey,
  issueSession,
  workstation,
} from '../../../../server/application-hardware';
import {
  state,
  listen,
  respond,
  stationId,
  behavior,
  httpReplyEnvelopeBytes,
} from '../../../../server/hardware/station.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ action: string }> };
async function handle(request: Request, context: Context) {
  try {
    const { action } = await context.params;
    const h = applicationHardware(),
      url = new URL(request.url);
    const trusted = controlKey(request.headers.get('authorization'));
    const json = (data: unknown, status = 200) =>
      Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
    if (request.method === 'GET') {
      if (action === 'pair') {
        const ticket = url.searchParams.get('ticket') || '';
        const pair = h.tickets.get(ticket);
        h.tickets.delete(ticket);
        if (!pair || pair.expires < Date.now())
          return json({ error: 'hardware_ticket_expired' }, 403);
        return new Response(null, {
          status: 303,
          headers: {
            location: '/',
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'no-referrer',
            'Set-Cookie': issueSession(pair.station, url.protocol === 'https:'),
          },
        });
      }
      const station = workstation(request);
      const publicState = (s: ReturnType<typeof state>) => ({
        revision: s.revision,
        readings: s.readings,
        connections: s.connections,
        modes: Object.fromEntries(
          h.api.catalog.devices.map((d) => [d.id, h.api.mode(d.id)])
        ),
      });
      if (action === 'state')
        return json(publicState(state(h.api.directory, station)));
      if (action === 'events') {
        let release: () => void = () => {};
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            const send = (s: ReturnType<typeof state>) =>
              controller.enqueue(
                new TextEncoder().encode(
                  'data: ' + JSON.stringify(publicState(s)) + '\n\n'
                )
              );
            const off = listen(h.api.directory, station, send);
            const finish = () => {
              release();
              try {
                controller.close();
              } catch {}
            };
            const timeout = setTimeout(finish, 55000);
            release = () => {
              off();
              clearTimeout(timeout);
              request.signal.removeEventListener('abort', finish);
            };
            request.signal.addEventListener('abort', finish, { once: true });
            send(state(h.api.directory, station));
          },
          cancel() {
            release();
          },
        });
        return new Response(stream, {
          headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-store',
          },
        });
      }
      return json({ error: 'hardware_action' }, 404);
    }
    const origin = request.headers.get('origin');
    if (
      !trusted &&
      (!origin || new URL(origin).host !== request.headers.get('host'))
    )
      return json({ error: 'hardware_forbidden' }, 403);
    if (action === 'session') {
      let cookie: string | undefined;
      try {
        workstation(request);
      } catch {
        cookie = issueSession(undefined, url.protocol === 'https:');
      }
      return new Response(null, {
        status: 204,
        headers: cookie ? { 'Set-Cookie': cookie } : {},
      });
    }
    if (!trusted && !(await authorizeHardwareOperator(request)))
      return json({ error: 'hardware_forbidden' }, 403);
    const limit =
      action === 'reply' || action === 'behavior'
        ? httpReplyEnvelopeBytes
        : 12000;
    if (Number(request.headers.get('content-length')) > limit)
      return json({ error: 'hardware_value' }, 413);
    const reader = request.body?.getReader();
    if (!reader) return json({ error: 'hardware_request' }, 400);
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > limit) {
          void reader.cancel().catch(() => undefined);
          return json({ error: 'hardware_value' }, 413);
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const b = JSON.parse(Buffer.concat(chunks, length).toString('utf8')),
      station = trusted
        ? h.api.initialize(stationId(b.station))
        : workstation(request);
    if (action === 'pair' && trusted) {
      const ticket = randomBytes(24).toString('hex');
      for (const [id, p] of h.tickets)
        if (p.expires < Date.now()) h.tickets.delete(id);
      h.tickets.set(ticket, { station, expires: Date.now() + 60000 });
      return json({ ticket });
    }
    if (action === 'inject') h.api.inject(station, b.device, b.event, b.value);
    else if (action === 'reply')
      respond(h.api.directory, station, b.operation, b.reply);
    else if (action === 'behavior' && h.api.mode(b.device) === 'emulator')
      behavior(
        h.api.directory,
        station,
        h.api.device(b.device),
        b.command,
        b.reply
      );
    else if (action !== 'inspect')
      return json({ error: 'hardware_action' }, 404);
    return json({
      catalog: h.api.catalog,
      sessionBehavior: true,
      issues: h.api.issues,
      modes: Object.fromEntries(
        h.api.catalog.devices.map((d) => [d.id, h.api.mode(d.id)])
      ),
      state: state(h.api.directory, station),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    return Response.json(
      { error: msg.startsWith('hardware_') ? msg : 'hardware_request' },
      { status: msg === 'hardware_reply_size' ? 413 : 400 }
    );
  }
}
export const GET = handle;
export const POST = handle;
