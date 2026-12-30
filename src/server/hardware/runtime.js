import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { readCatalog, readCatalogFile } from './catalog.js';
import { commandInput, emulate, reading, stationId, initializeStation, linkStatus, } from './station.js';
export function createHardwareRuntime(options) {
    const { catalog, issues } = readCatalog(options.root);
    const training = process.env.NAYTRON_DESKTOP_TRAINING === '1';
    const clients = new Map();
    const drivers = new Map();
    function device(id) {
        const d = catalog.devices.find((d) => d.id === id);
        if (!d)
            throw Error('hardware_device');
        return d;
    }
    function mode(id) {
        device(id);
        return !training &&
            options.modules &&
            options.bindings?.[id]?.mode !== 'emulator'
            ? 'real'
            : 'emulator';
    }
    function driver(station, d) {
        const key = station + '/' + d.id;
        if (!drivers.has(key))
            drivers.set(key, options.drivers?.[d.id]?.(d) ?? {});
        return drivers.get(key);
    }
    const initializedDesktop = new Set();
    function initialize(station) {
        stationId(station);
        if ((options.modules && !initializedDesktop.has(station)) ||
            !existsSync(join(options.directory, station + '.json'))) {
            const defaults = readCatalogFile(options.root).catalog;
            initializeStation(options.directory, station, defaults.devices.filter((d) => mode(d.id) === 'emulator'));
            if (options.modules)
                initializedDesktop.add(station);
        }
        return station;
    }
    function connection(station, d) {
        if (mode(d.id) !== 'real' || issues[d.id]?.length)
            throw Error('hardware_contract: ' + (issues[d.id] ?? []).join(', '));
        const active = clients.get(d.id);
        if (active)
            return active;
        const entry = join(options.modules, 'connectors.cjs');
        const native = process.getBuiltinModule('node:module').createRequire(entry)(entry);
        const codec = driver(station, d);
        const client = native.createConnection(d, { ...d.settings, ...options.bindings?.[d.id]?.settings }, (bytes, channel) => {
            if (clients.get(d.id) !== client)
                return;
            try {
                for (const e of codec.receive?.(bytes, channel) ?? [])
                    reading(options.directory, station, d, e.event, {
                        mode: 'real',
                        value: e.value,
                    });
            }
            catch {
                linkStatus(options.directory, station, d.id, 'invalid_frame');
            }
        }, () => {
            if (clients.get(d.id) !== client)
                return;
            clients.delete(d.id);
            drivers.delete(station + '/' + d.id);
            linkStatus(options.directory, station, d.id, 'disconnected');
        });
        clients.set(d.id, client);
        return client;
    }
    return {
        catalog,
        issues,
        device,
        mode,
        initialize,
        directory: options.directory,
        async openInput(station, id) {
            initialize(station);
            const d = device(id);
            if (mode(id) === 'emulator')
                return;
            const profile = options.bindings?.[id]?.settings.profile ?? d.settings?.profile;
            if (!['tcp', 'serial'].includes(d.connection) &&
                !(d.connection === 'bluetooth' && profile === 'spp'))
                throw Error('hardware_input_requires_documented_command');
            try {
                if (d.events.length && !driver(station, d).receive)
                    throw Error('hardware_input_decoder');
                await connection(station, d).command({
                    id: 'open',
                    label: 'open',
                    reply: { outcome: 'reply' },
                    wire: { operation: 'open' },
                }, null);
                linkStatus(options.directory, station, id, 'connected');
            }
            catch (e) {
                linkStatus(options.directory, station, id, 'connection_failed');
                throw e;
            }
        },
        async command(station, id, name, input, operationId) {
            initialize(station);
            const d = device(id), c = d.commands.find((c) => c.id === name);
            if (!c)
                throw Error('hardware_command');
            const codec = driver(station, d);
            const encoded = codec.encode ? codec.encode(name, input) : input;
            let reply;
            if (mode(id) === 'emulator')
                reply = await emulate(options.directory, station, d, name, encoded, operationId);
            else {
                const payload = commandInput(d, encoded);
                try {
                    reply = {
                        mode: 'real',
                        value: await connection(station, d).command(c, payload),
                    };
                    linkStatus(options.directory, station, id, 'connected');
                }
                catch (e) {
                    linkStatus(options.directory, station, id, 'connection_failed');
                    throw e;
                }
            }
            return {
                mode: reply.mode,
                value: codec.decode ? codec.decode(name, reply.value) : reply.value,
            };
        },
        inject(station, id, event, value) {
            if (mode(id) !== 'emulator')
                throw Error('hardware_real_device');
            return reading(options.directory, station, device(id), event, {
                mode: 'emulator',
                value,
            });
        },
        close() {
            const closing = [...clients.values()];
            clients.clear();
            for (const c of closing)
                c.close();
            drivers.clear();
            initializedDesktop.clear();
        },
    };
}
