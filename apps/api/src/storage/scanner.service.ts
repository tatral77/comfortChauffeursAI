import { Injectable, Logger } from '@nestjs/common';
import * as net from 'net';

export interface ScanResult {
  /** clean = safe to review; infected = reject; unavailable = could not scan, keep quarantined */
  status: 'clean' | 'infected' | 'unavailable';
  engine: string;
  detail: string;
}

const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

/**
 * Upload scanning.
 *  1. Built-in checks always run: EICAR test signature and active content inside PDFs
 *     (JavaScript, launch actions, embedded files, XFA forms).
 *  2. ClamAV (clamd over TCP, INSTREAM) runs when CLAMAV_HOST is set.
 * Outside production the built-in checks alone may mark a file clean. In production a file is only
 * "clean" if ClamAV scanned it, otherwise it stays quarantined (SCAN_ALLOW_BUILTIN_ONLY=true overrides,
 * at the owner's risk).
 */
@Injectable()
export class ScannerService {
  private readonly logger = new Logger(ScannerService.name);

  isAntivirusConfigured(): boolean {
    return !!process.env.CLAMAV_HOST;
  }

  async scan(data: Buffer, mime: string): Promise<ScanResult> {
    const builtin = this.builtinChecks(data, mime);
    if (builtin) return builtin;

    if (this.isAntivirusConfigured()) {
      try {
        const verdict = await this.clamScan(data);
        return verdict;
      } catch (err: any) {
        this.logger.error(`ClamAV scan failed: ${err.message}`);
        return { status: 'unavailable', engine: 'clamav', detail: 'Antivirus scanner unreachable; file held in quarantine.' };
      }
    }

    const builtinOk = process.env.NODE_ENV !== 'production' || process.env.SCAN_ALLOW_BUILTIN_ONLY === 'true';
    if (builtinOk) {
      return { status: 'clean', engine: 'builtin', detail: 'Built-in content checks passed (no antivirus engine configured).' };
    }
    return { status: 'unavailable', engine: 'none', detail: 'No antivirus engine configured; file held in quarantine.' };
  }

  private builtinChecks(data: Buffer, mime: string): ScanResult | null {
    const text = data.toString('latin1');
    if (text.includes(EICAR)) {
      return { status: 'infected', engine: 'builtin', detail: 'EICAR antivirus test signature detected.' };
    }
    if (mime === 'application/pdf') {
      const active = /\/(JavaScript|JS|Launch|EmbeddedFile|XFA|RichMedia)\b/.exec(text);
      if (active) {
        return { status: 'infected', engine: 'builtin', detail: `PDF contains active content (${active[1]}).` };
      }
    }
    return null;
  }

  private clamScan(data: Buffer): Promise<ScanResult> {
    const host = process.env.CLAMAV_HOST as string;
    const port = parseInt(process.env.CLAMAV_PORT || '3310', 10);
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host, port });
      let reply = '';
      socket.setTimeout(30000, () => socket.destroy(new Error('clamd timeout')));
      socket.on('error', reject);
      socket.on('data', (d) => (reply += d.toString()));
      socket.on('end', () => {
        const r = reply.replace(/\0/g, '').trim();
        if (/OK$/.test(r)) return resolve({ status: 'clean', engine: 'clamav', detail: 'No threats detected.' });
        const found = /: (.+) FOUND$/.exec(r);
        if (found) return resolve({ status: 'infected', engine: 'clamav', detail: `Threat detected: ${found[1].slice(0, 100)}` });
        reject(new Error(`Unexpected clamd reply: ${r.slice(0, 100)}`));
      });
      socket.on('connect', () => {
        socket.write('zINSTREAM\0');
        const CHUNK = 64 * 1024;
        for (let i = 0; i < data.length; i += CHUNK) {
          const chunk = data.subarray(i, i + CHUNK);
          const len = Buffer.alloc(4);
          len.writeUInt32BE(chunk.length);
          socket.write(len);
          socket.write(chunk);
        }
        socket.write(Buffer.alloc(4)); // zero-length chunk terminates the stream
      });
    });
  }
}
