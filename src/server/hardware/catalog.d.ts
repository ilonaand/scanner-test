export declare const catalogPath = "hardware/devices.json";
export declare const vendorSourcePath: (path: unknown) => path is string;
export declare function citationFile(path: string, bytes: Uint8Array, quote: unknown): string | undefined;
export declare const connectors: readonly ['serial', 'bluetooth', 'dll', 'com', 'http', 'tcp'];
export type Connector = (typeof connectors)[number];
export type Value = string | number | boolean | null | Value[] | {
    [key: string]: Value;
};
/** A Windows x64 DLL returns a NUL-terminated byte string through this argument.
 * bytes includes the terminator. "bytes" preserves the payload for a project codec.
 * A release symbol belongs to the same DLL and takes one pointer, returning void.
 */
export type DllAllocatedOutput = {
    direction: 'out';
    type: 'char **' | 'void **';
    ownership: 'callee';
    bytes: number;
    encoding: 'bytes' | 'utf-8' | 'windows-1251';
    release: 'LocalFree' | {
        symbol: string;
    };
};
export type Label = string | Record<string, string>;
export type Reply = {
    outcome: 'reply' | 'reject' | 'lost' | 'manual';
    value?: Value;
    delayMs?: number;
};
export type Command = {
    id: string;
    label: Label;
    reply: Reply;
    timeoutMs?: number;
    wire?: Record<string, Value>;
};
export type Device = {
    id: string;
    label: Label;
    icon?: string;
    connection: Connector | 'unconfigured';
    commands: Command[];
    events: {
        id: string;
        label: Label;
        initial?: Value;
    }[];
    source?: {
        path: string;
        quote?: string;
        sha256?: string;
    };
    settings?: Record<string, string>;
    probe?: string;
};
export type Catalog = {
    version: 1;
    devices: Device[];
};
export type Binding = {
    mode: 'real' | 'emulator';
    settings: Record<string, string>;
};
export type Bindings = Record<string, Binding>;
export declare const validId: (v: unknown) => v is string;
export declare function label(value: Label, locale?: string): string;
export declare function parseCatalog(value: unknown): Catalog;
export declare function projectFile(root: string, path: string, maxBytes: number): NonSharedBuffer;
export declare function physicalIssues(root: string, d: Device): string[];
export declare function readCatalogFile(root: string): {
    catalog: Catalog;
    revision: string;
};
export declare function readCatalog(root: string): {
    catalog: Catalog;
    revision: string;
    issues: {
        [k: string]: string[];
    };
};
