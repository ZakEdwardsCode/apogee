/**
 * Telemetry packing: quantise, delta, zig-zag varint, gzip, base64.
 * A two-minute flight goes from about 1 MB of JSON to a few tens of kB.
 * Text layout: "z1:" (gzipped) or "r1:" (not) + base64 of [u32 header length][header JSON][varints].
 */
import type { Telemetry } from '@/core/types';

type Channel = Exclude<keyof Telemetry, 'hz'>;

/** Smallest change worth keeping, in the channel's own unit. null = scaled to the channel's own peak. */
export const STEPS: Record<Channel, number | null> = {
  t: 1e-4, altitude: 0.01, speed: 0.01, verticalSpeed: 0.01, acceleration: 0.01, gLoad: 0.001,
  mach: 1e-4, thrust: 0.05, drag: 0.01, mass: 1e-4, dynamicPressure: 0.05, airDensity: null,
  aoa: 1e-4, stability: 0.001, cd: 0.001, x: 0.01, y: 0.01, z: 0.01, qx: 2e-5, qy: 2e-5, qz: 2e-5, qw: 2e-5,
};
const CHANNELS = Object.keys(STEPS) as Channel[];
interface Header { v: 1; hz: number; n: number; steps: [Channel, number][] }

export function encodeRaw(tl: Telemetry): Uint8Array {
  const n = tl.t.length;
  const steps = CHANNELS.map((c): [Channel, number] => {
    const fixed = STEPS[c];
    if (fixed !== null) return [c, fixed];
    let peak = 0;
    for (const v of tl[c]) if (Number.isFinite(v)) peak = Math.max(peak, Math.abs(v));
    return [c, peak > 0 ? peak / 1e6 : 1];
  });
  const header = new TextEncoder().encode(JSON.stringify({ v: 1, hz: tl.hz, n, steps } satisfies Header));
  let buf = new Uint8Array(4 + header.length + n * CHANNELS.length * 3 + 64);
  new DataView(buf.buffer).setUint32(0, header.length, true);
  buf.set(header, 4);
  let o = 4 + header.length;
  for (const [c, step] of steps) {
    const col = tl[c];
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const raw = col[i];
      const q = Number.isFinite(raw) ? Math.round(raw! / step) : prev; // a hole repeats the last good sample
      const d = q - prev; prev = q;
      let z = d >= 0 ? d * 2 : -d * 2 - 1;
      if (o + 10 > buf.length) { const b = new Uint8Array(buf.length * 2); b.set(buf); buf = b; }
      while (z >= 128) { buf[o++] = (z % 128) | 128; z = Math.floor(z / 128); }
      buf[o++] = z;
    }
  }
  return buf.slice(0, o);
}

export function decodeRaw(buf: Uint8Array): Telemetry {
  const hl = new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + hl))) as Header;
  if (h.v !== 1) throw new Error('Unknown telemetry version');
  const out = { hz: h.hz } as Telemetry;
  let o = 4 + hl;
  for (const [c, step] of h.steps) {
    const inv = step < 1 ? Math.round(1 / step) : 0; // dividing by a whole number avoids 0.30000000000000004
    const exact = inv > 0 && Math.abs(inv * step - 1) < 1e-9;
    const col = new Array<number>(h.n);
    let prev = 0;
    for (let i = 0; i < h.n; i++) {
      let z = 0, mul = 1, b: number;
      do {
        if (o >= buf.length) throw new Error('Telemetry is cut short');
        b = buf[o++]!; z += (b & 127) * mul; mul *= 128;
      } while (b & 128);
      prev += z % 2 === 0 ? z / 2 : -(z + 1) / 2;
      col[i] = exact ? prev / inv : prev * step;
    }
    out[c] = col;
  }
  return out;
}

async function pipe(data: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const res = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream as ReadableWritablePair<Uint8Array, Uint8Array>));
  return new Uint8Array(await res.arrayBuffer());
}

function toBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(s: string): Uint8Array {
  const bin = atob(s); const b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return b;
}

export async function packTelemetry(tl: Telemetry): Promise<string> {
  const raw = encodeRaw(tl);
  if (typeof CompressionStream === 'undefined') return 'r1:' + toBase64(raw);
  return 'z1:' + toBase64(await pipe(raw, new CompressionStream('gzip')));
}

export async function unpackTelemetry(s: string): Promise<Telemetry> {
  const kind = s.slice(0, 3), body = fromBase64(s.slice(3));
  if (kind === 'r1:') return decodeRaw(body);
  if (kind === 'z1:') return decodeRaw(await pipe(body, new DecompressionStream('gzip')));
  throw new Error('Unknown telemetry format');
}

/** A short altitude curve for sparklines: `n` evenly spaced samples, whole metres. */
export function sparkline(altitude: number[], n = 40): number[] {
  if (altitude.length === 0) return [];
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(Math.round((altitude[Math.round((i / (n - 1)) * (altitude.length - 1))] ?? 0) * 10) / 10);
  return out;
}
