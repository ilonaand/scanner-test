import { applicationHardware, workstation } from '../server/application-hardware';
import type { Drivers } from '../server/hardware/runtime.js';

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function decodeBarcode(bytes: number[]): string {
  const buffer = Buffer.from(bytes);
  try {
    return utf8.decode(buffer);
  } catch {
    return buffer.toString('latin1');
  }
}

export const drivers: Drivers = {
  scanner: () => {
    let frame: number[] = [];
    let afterCR = false;

    return {
      receive(chunk) {
        const readings: { event: string; value: string }[] = [];
        for (const byte of chunk) {
          // DBS-3208, chapter 7: CR or CR+LF. The LF can arrive in the next chunk.
          if (afterCR && byte === 0x0a) {
            afterCR = false;
            continue;
          }
          afterCR = byte === 0x0d;
          if (afterCR) {
            if (frame.length > 0) {
              readings.push({ event: 'barcode', value: decodeBarcode(frame) });
              frame = [];
            }
          } else {
            frame.push(byte);
          }
        }
        return readings;
      },
    };
  },
};

export async function authorizeHardwareOperator(request: Request): Promise<boolean> {
  // The app requires no accounts. Anonymous control is limited to a local
  // hardware session and to the platform's emulator, never a physical driver.
  const action = new URL(request.url).pathname.split('/').filter(Boolean).at(-1);
  if (action !== 'inject' && action !== 'behavior') return false;
  try {
    workstation(request);
    return applicationHardware().api.mode('scanner') === 'emulator';
  } catch {
    return false;
  }
}
