import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
export const catalogPath = 'hardware/devices.json';
export const vendorSourcePath = (path) => typeof path === 'string' && /^doc\/spec\/(?!.*(?:\.\.|\\))[^:]+$/.test(path);
export function citationFile(path, bytes, quote) {
    if (!/\.(pdf|docx)$/i.test(path) ||
        typeof quote !== 'string' ||
        !quote.trim())
        return;
    const revision = createHash('sha256').update(bytes).digest();
    const id = createHash('sha256')
        .update(revision)
        .update(quote.replace(/\r\n/g, '\n'))
        .digest('hex');
    return 'hardware/citations/' + id + '.verified';
}
export const connectors = [
    'serial',
    'bluetooth',
    'dll',
    'com',
    'http',
    'tcp',
];
export const validId = (v) => typeof v === 'string' &&
    /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(v) &&
    !['constructor', 'prototype', '__proto__', 'toString', 'valueOf'].includes(v) &&
    !Object.hasOwn(Object.prototype, v);
export function label(value, locale = 'en') {
    return typeof value === 'string'
        ? value
        : value[locale] || value.en || Object.values(value)[0] || '';
}
function named(rows) {
    return (Array.isArray(rows) &&
        rows.length <= 128 &&
        rows.every((r) => r &&
            validId(r.id) &&
            (typeof r.label === 'string'
                ? r.label.trim()
                : r.label &&
                    typeof r.label === 'object' &&
                    !Array.isArray(r.label) &&
                    Object.keys(r.label).length &&
                    Object.values(r.label).every((v) => typeof v === 'string' && v.trim()))) &&
        new Set(rows.map((r) => r.id)).size === rows.length);
}
export function parseCatalog(value) {
    const cat = value;
    if (cat?.version !== 1 || !named(cat.devices))
        throw Error('hardware_catalog');
    for (const d of cat.devices) {
        if ((d.connection !== 'unconfigured' && !connectors.includes(d.connection)) ||
            !named(d.commands) ||
            !named(d.events) ||
            (d.icon !== undefined && typeof d.icon !== 'string') ||
            (d.settings !== undefined &&
                (!d.settings ||
                    Array.isArray(d.settings) ||
                    typeof d.settings !== 'object' ||
                    Object.entries(d.settings).some(([key, value]) => typeof value !== 'string' ||
                        (!!value &&
                            /password|token|secret|credential|authorization|api[-_]?key/i.test(key))))) ||
            (d.probe !== undefined && !d.commands.some((c) => c.id === d.probe)))
            throw Error('hardware_device: ' + d.id);
        for (const c of d.commands) {
            if (!['reply', 'reject', 'lost', 'manual'].includes(c.reply?.outcome) ||
                (c.timeoutMs !== undefined &&
                    (!Number.isInteger(c.timeoutMs) ||
                        c.timeoutMs < 10 ||
                        c.timeoutMs > (d.connection === 'dll' ? 300000 : 60000))) ||
                (c.reply.delayMs !== undefined &&
                    (!Number.isInteger(c.reply.delayMs) ||
                        c.reply.delayMs < 0 ||
                        c.reply.delayMs > 60000)))
                throw Error('hardware_command: ' + d.id + '/' + c.id);
        }
    }
    return cat;
}
export function projectFile(root, path, maxBytes) {
    const base = realpathSync(resolve(root));
    const expected = join(base, path);
    const actual = realpathSync(expected);
    const info = lstatSync(expected);
    if (!actual.startsWith(base + sep) ||
        (process.platform === 'win32'
            ? actual.toLowerCase() !== expected.toLowerCase()
            : actual !== expected) ||
        !info.isFile() ||
        info.nlink !== 1 ||
        info.size > maxBytes)
        throw Error('hardware_source');
    return readFileSync(actual);
}
function validDllParameter(p) {
    if (!p ||
        typeof p !== 'object' ||
        Array.isArray(p) ||
        typeof p.type !== 'string' ||
        !p.type)
        return false;
    if (p.direction !== 'out')
        return p.ownership !== 'callee';
    if (typeof p.bytes !== 'number' || !Number.isInteger(p.bytes) || p.bytes < 1)
        return false;
    if (p.ownership === 'caller')
        return p.bytes <= 65536;
    const release = p.release;
    return (p.ownership === 'callee' &&
        p.bytes <= 4 * 1024 * 1024 &&
        (p.type === 'char **' || p.type === 'void **') &&
        typeof p.encoding === 'string' &&
        ['bytes', 'utf-8', 'windows-1251'].includes(p.encoding) &&
        (release === 'LocalFree' ||
            (!!release &&
                typeof release === 'object' &&
                !Array.isArray(release) &&
                typeof release.symbol === 'string' &&
                /^[A-Za-z_][A-Za-z0-9_]*$/.test(release.symbol))));
}
export function physicalIssues(root, d) {
    const issues = [];
    if (d.connection === 'unconfigured')
        issues.push('connection');
    const s = d.source;
    if (!s || !vendorSourcePath(s.path))
        issues.push('source.path');
    else {
        try {
            const bytes = projectFile(root, s.path, 16 * 1024 * 1024);
            if (s.sha256 &&
                createHash('sha256').update(bytes).digest('hex') !== s.sha256)
                issues.push('source.sha256');
            const citation = citationFile(s.path, bytes, s.quote);
            let verified = false;
            if (citation) {
                try {
                    verified = projectFile(root, citation, 0).length === 0;
                }
                catch {
                    /* A new source revision or quote needs its own verification. */
                }
            }
            else if (/\.(?:md|txt|h|hpp)$/i.test(s.path) &&
                typeof s.quote === 'string' &&
                s.quote.trim())
                verified = bytes
                    .toString('utf8')
                    .replace(/\r\n/g, '\n')
                    .includes(s.quote.replace(/\r\n/g, '\n'));
            if (!verified)
                issues.push('source.quote');
        }
        catch {
            issues.push('source.path');
        }
    }
    for (const c of d.commands) {
        const w = c.wire;
        if (d.connection === 'dll') {
            for (const key of ['symbol', 'abi', 'returns'])
                if (typeof w?.[key] !== 'string' || !w[key])
                    issues.push(c.id + '.' + key);
            if (w?.abi && !['cdecl', 'stdcall'].includes(String(w.abi)))
                issues.push(c.id + '.abi');
            if (w?.architecture !== 'x64')
                issues.push(c.id + '.architecture');
            if (!Array.isArray(w?.parameters) ||
                !w.parameters.every(validDllParameter))
                issues.push(c.id + '.parameters');
        }
        else if (d.connection === 'com' && !w?.method)
            issues.push(c.id + '.method');
        else if (d.connection === 'http' &&
            (typeof w?.method !== 'string' ||
                typeof w.path !== 'string' ||
                !w.path.startsWith('/')))
            issues.push(c.id + '.method/path');
        else if ((d.connection === 'serial' || d.connection === 'tcp') &&
            !['open', 'write'].includes(String(w?.operation)))
            issues.push(c.id + '.operation');
        else if (d.connection === 'bluetooth') {
            if (!['open', 'write', 'read', 'subscribe'].includes(String(w?.operation)))
                issues.push(c.id + '.operation');
            if ((d.settings?.profile === 'gatt' ||
                ['read', 'subscribe'].includes(String(w?.operation))) &&
                (!w?.service || !w.characteristic))
                issues.push(c.id + '.service/characteristic');
        }
    }
    return issues;
}
export function readCatalogFile(root) {
    const bytes = projectFile(root, catalogPath, 256 * 1024);
    return {
        catalog: parseCatalog(JSON.parse(bytes.toString())),
        revision: createHash('sha256').update(bytes).digest('hex'),
    };
}
export function readCatalog(root) {
    const saved = readCatalogFile(root);
    return {
        ...saved,
        issues: Object.fromEntries(saved.catalog.devices.map((d) => [d.id, physicalIssues(root, d)])),
    };
}
