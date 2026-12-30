import type { Device, Reply, Value } from './catalog.js';
export declare const httpReplyEnvelopeBytes: number;
export declare const stationId: (id: string) => string;
export declare function boundedValue(value: unknown): Value;
export declare function commandInput(device: Device, value: Value): Value;
export type Packet = {
    mode: 'real' | 'emulator';
    value: Value;
};
export type Operation = {
    id: string;
    device: string;
    command: string;
    input: Value;
    http?: true;
    status: 'pending' | 'completed' | 'rejected' | 'unknown' | 'timeout';
    effect: boolean;
    value: Value;
    deadline: number;
};
export type LinkStatus = 'connected' | 'disconnected' | 'invalid_frame' | 'connection_failed';
export type Station = {
    revision: number;
    readings: Record<string, Packet & {
        sequence?: number;
        observedAt?: number;
    }>;
    operations: Operation[];
    behaviors?: Record<string, Reply>;
    connections?: Record<string, LinkStatus>;
};
export declare function state(directory: string, id: string): Station;
export declare function linkStatus(directory: string, id: string, device: string, status: LinkStatus): void;
export declare function initializeStation(directory: string, id: string, devices: Device[]): Station;
export declare function listen(directory: string, id: string, notify: (s: Station) => void): () => void;
export declare function reading(directory: string, id: string, device: Device, event: string, packet: Packet): Station;
export declare function validateReply(input: unknown, http?: boolean): Reply;
export declare function behavior(directory: string, id: string, d: Device, command: string, input: unknown): Station;
export declare function respond(directory: string, id: string, opId: string, reply: Reply): Station;
export declare function emulate(directory: string, id: string, device: Device, command: string, input: Value, operationId?: string): Promise<Packet>;
