import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync, rmSync, } from 'node:fs';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import httpLimits from './http-limits.json' with { type: 'json' };
// A raw HTTP body inside a JSON operator request can expand to six bytes per byte.
export const httpReplyEnvelopeBytes = 6 * httpLimits.responseBytes + 16384;
const stationSnapshotBytes = 64 * 1024 * 1024;
export const stationId = (id) => {
    if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id))
        throw Error('hardware_station');
    return id;
};
export function boundedValue(value) {
    const json = JSON.stringify(value);
    if (!json || Buffer.byteLength(json) > 8192)
        throw Error('hardware_value');
    return JSON.parse(json);
}
function httpValue(value, limit, error) {
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    if (text === undefined || Buffer.byteLength(text) > limit)
        throw Error(error);
    return typeof value === 'string' ? value : JSON.parse(text);
}
export function commandInput(device, value) {
    return device.connection === 'http'
        ? httpValue(value, httpLimits.requestBytes, 'hardware_request_size')
        : boundedValue(value);
}
function replyValue(value, http) {
    if (!http)
        return boundedValue(value);
    if (value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        typeof value.status === 'number' &&
        typeof value.body === 'string' &&
        Object.keys(value).length === 2) {
        return {
            status: value.status,
            body: httpValue(value.body, httpLimits.responseBytes, 'hardware_reply_size'),
        };
    }
    return httpValue(value, httpLimits.responseBytes, 'hardware_reply_size');
}
const busKey = Symbol.for('naytron.hardware.events.v1');
const globals = globalThis;
const bus = (globals[busKey] ??= new EventEmitter());
function file(directory, id) {
    return join(directory, stationId(id) + '.json');
}
export function state(directory, id) {
    try {
        const saved = JSON.parse(readFileSync(file(directory, id), 'utf8'));
        for (const operation of saved.operations)
            if (operation.status === 'pending' && Date.now() > operation.deadline)
                operation.status = 'timeout';
        return saved;
    }
    catch (e) {
        if (e.code !== 'ENOENT')
            throw e;
        return { revision: 0, readings: {}, operations: [] };
    }
}
function update(directory, id, change, limitPayload = false) {
    const path = file(directory, id);
    const s = state(directory, id);
    change(s);
    s.revision++;
    const snapshot = JSON.stringify(s);
    // A full emulator history must still allow a timeout, rejection or real-device status update.
    if (limitPayload && Buffer.byteLength(snapshot) > stationSnapshotBytes)
        throw Error('hardware_session_full');
    mkdirSync(directory, { recursive: true });
    const tmp = path + '.' + randomUUID() + '.tmp';
    try {
        writeFileSync(tmp, snapshot, { mode: 0o600 });
        renameSync(tmp, path);
    }
    catch (error) {
        rmSync(tmp, { force: true });
        throw error;
    }
    bus.emit(path, s);
    return s;
}
export function linkStatus(directory, id, device, status) {
    if (state(directory, id).connections?.[device] !== status)
        update(directory, id, (s) => {
            (s.connections ??= {})[device] = status;
        });
}
export function initializeStation(directory, id, devices) {
    return update(directory, id, (s) => {
        // A desktop restart can change individual bindings. Restore only the
        // still-emulated channels. Previous connections and live samples are stale.
        const { readings, behaviors } = s;
        delete s.connections;
        s.readings = {};
        s.behaviors = {};
        for (const d of devices) {
            for (const e of d.events) {
                const key = d.id + '/' + e.id;
                const previous = readings[key];
                if (previous?.mode === 'emulator')
                    s.readings[key] = previous;
                else if (e.initial !== undefined)
                    s.readings[key] = {
                        mode: 'emulator',
                        value: boundedValue(e.initial),
                    };
            }
            for (const c of d.commands) {
                const key = d.id + '/' + c.id;
                s.behaviors[key] = behaviors?.[key] ?? c.reply;
            }
        }
    });
}
export function listen(directory, id, notify) {
    const path = file(directory, id);
    bus.on(path, notify);
    return () => {
        bus.off(path, notify);
    };
}
export function reading(directory, id, device, event, packet) {
    if (!device.events.some((e) => e.id === event))
        throw Error('hardware_event');
    return update(directory, id, (s) => {
        s.readings[device.id + '/' + event] = {
            mode: packet.mode,
            value: boundedValue(packet.value),
            sequence: s.revision + 1,
            observedAt: Date.now(),
        };
    });
}
export function validateReply(input, http = false) {
    const v = (http ? input : boundedValue(input));
    if (!v ||
        !['reply', 'reject', 'lost', 'manual'].includes(v.outcome) ||
        (v.delayMs !== undefined &&
            (!Number.isInteger(v.delayMs) || v.delayMs < 0 || v.delayMs > 60000)))
        throw Error('hardware_reply');
    return {
        outcome: v.outcome,
        ...(v.delayMs !== undefined && { delayMs: v.delayMs }),
        ...(v.value !== undefined && { value: replyValue(v.value, http) }),
    };
}
export function behavior(directory, id, d, command, input) {
    if (!d.commands.some((c) => c.id === command))
        throw Error('hardware_command');
    const reply = validateReply(input, d.connection === 'http');
    return update(directory, id, (s) => {
        (s.behaviors ??= {})[d.id + '/' + command] = reply;
    }, reply.value != null);
}
export function respond(directory, id, opId, reply) {
    if (!['reply', 'reject', 'lost'].includes(reply.outcome))
        throw Error('hardware_reply');
    return update(directory, id, (s) => {
        const op = s.operations.find((o) => o.id === opId);
        if (!op || op.status !== 'pending' || Date.now() > op.deadline)
            throw Error('hardware_operation_closed');
        op.status =
            reply.outcome === 'reply'
                ? 'completed'
                : reply.outcome === 'lost'
                    ? 'unknown'
                    : 'rejected';
        op.effect = reply.outcome !== 'reject';
        op.value = replyValue(reply.value ?? null, !!op.http);
    }, reply.value != null);
}
export async function emulate(directory, id, device, command, input, operationId = randomUUID()) {
    const c = device.commands.find((c) => c.id === command);
    if (!c || !/^[a-zA-Z0-9_-]{1,100}$/.test(operationId))
        throw Error('hardware_command');
    const current = state(directory, id);
    const existing = current.operations.find((o) => o.id === operationId);
    const reply = current.behaviors?.[device.id + '/' + command] ?? c.reply;
    const payload = commandInput(device, input);
    if (existing &&
        (existing.command !== command ||
            existing.device !== device.id ||
            JSON.stringify(payload) !== JSON.stringify(existing.input)))
        throw Error('hardware_operation_mismatch');
    const timeout = c.timeoutMs ?? 15000;
    if (!existing) {
        update(directory, id, (s) => {
            if (s.operations.length >= 1024)
                throw Error('hardware_session_full');
            s.operations.push({
                id: operationId,
                device: device.id,
                command,
                input: payload,
                ...(device.connection === 'http' && { http: true }),
                status: 'pending',
                effect: false,
                value: null,
                deadline: Date.now() + timeout,
            });
        }, true);
        if (reply.outcome !== 'manual') {
            if (reply.delayMs)
                await new Promise((resolve) => setTimeout(resolve, Math.min(reply.delayMs, timeout)));
            const o = state(directory, id).operations.find((o) => o.id === operationId);
            if (o?.status === 'pending' && Date.now() < o.deadline) {
                try {
                    respond(directory, id, operationId, reply);
                }
                catch (e) {
                    if (e instanceof Error && e.message === 'hardware_session_full')
                        respond(directory, id, operationId, { outcome: 'reject' });
                    throw e;
                }
            }
        }
    }
    return new Promise((resolve, reject) => {
        const done = (s) => {
            const op = s.operations.find((o) => o.id === operationId);
            if (!op || op.status === 'pending')
                return;
            clearTimeout(timer);
            off();
            if (op.status === 'completed')
                resolve({ mode: 'emulator', value: op.value });
            else
                reject(Error('hardware_' + op.status));
        };
        const off = listen(directory, id, done);
        const deadline = state(directory, id).operations.find((o) => o.id === operationId).deadline;
        const timer = setTimeout(() => {
            try {
                update(directory, id, (s) => {
                    const op = s.operations.find((o) => o.id === operationId);
                    if (op.status === 'pending')
                        op.status = 'timeout';
                });
            }
            catch (e) {
                off();
                reject(e);
            }
        }, Math.max(1, deadline - Date.now()));
        done(state(directory, id));
    });
}
