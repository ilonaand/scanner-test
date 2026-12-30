import type { Bindings, Device, Value } from './catalog.js';
import { type Packet } from './station.js';
export type ProjectDriver = {
    encode?(command: string, input: Value): Value;
    decode?(command: string, reply: Value): Value;
    receive?(chunk: number[], channel?: string): {
        event: string;
        value: Value;
    }[];
};
export type Drivers = Record<string, (device: Device) => ProjectDriver>;
export declare function createHardwareRuntime(options: {
    root: string;
    directory: string;
    drivers?: Drivers;
    modules?: string;
    bindings?: Bindings;
}): {
    catalog: import("./catalog.js").Catalog;
    issues: {
        [k: string]: string[];
    };
    device: (id: string) => Device;
    mode: (id: string) => Packet['mode'];
    initialize: (station: string) => string;
    directory: string;
    openInput(station: string, id: string): Promise<void>;
    command(station: string, id: string, name: string, input: Value, operationId?: string): Promise<Packet>;
    inject(station: string, id: string, event: string, value: Value): import("./station.js").Station;
    close(): void;
};
