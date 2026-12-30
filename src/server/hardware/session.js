import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, linkSync, unlinkSync, } from 'node:fs';
import { join } from 'node:path';
import { stationId } from './station.js';
export function hardwareKey(directory) {
    mkdirSync(directory, { recursive: true });
    const filename = join(directory, 'control.key');
    try {
        return readFileSync(filename, 'utf8');
    }
    catch (e) {
        if (e.code !== 'ENOENT')
            throw e;
    }
    const key = randomBytes(32).toString('hex'), tmp = filename + '.' + randomBytes(8).toString('hex');
    writeFileSync(tmp, key, { mode: 0o600, flag: 'wx' });
    try {
        linkSync(tmp, filename);
    }
    catch (e) {
        if (e.code !== 'EEXIST')
            throw e;
    }
    finally {
        unlinkSync(tmp);
    }
    return readFileSync(filename, 'utf8');
}
export function stationCookie(id, key) {
    return (stationId(id) +
        '.' +
        createHmac('sha256', key)
            .update('session/' + id)
            .digest('hex'));
}
export function readStationCookie(cookie, key) {
    if (!/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(cookie))
        return undefined;
    const id = cookie.slice(0, 32);
    return timingSafeEqual(Buffer.from(cookie), Buffer.from(stationCookie(id, key)))
        ? id
        : undefined;
}
