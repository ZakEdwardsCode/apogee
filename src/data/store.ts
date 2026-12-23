/** Local storage, behind a tiny interface so the logic can be tested without IndexedDB. */
export type Table = 'designs' | 'flights' | 'telemetry' | 'progress' | 'outbox';
export const TABLES: Table[] = ['designs', 'flights', 'telemetry', 'progress', 'outbox'];

/** Keys are `${owner}/${id}`; owner is 'guest' or a user id. */
export interface LocalStore {
  get<T>(table: Table, key: string): Promise<T | undefined>;
  /** every value whose key starts with `prefix` */
  all<T>(table: Table, prefix: string): Promise<T[]>;
  put(table: Table, key: string, value: unknown): Promise<void>;
  del(table: Table, key: string): Promise<void>;
}

export class MemoryStore implements LocalStore {
  private m = new Map<string, unknown>();
  async get<T>(t: Table, k: string): Promise<T | undefined> { const v = this.m.get(`${t}|${k}`); return v === undefined ? undefined : structuredClone(v) as T; }
  async all<T>(t: Table, p: string): Promise<T[]> {
    const out: T[] = [];
    for (const [k, v] of this.m) if (k.startsWith(`${t}|${p}`)) out.push(structuredClone(v) as T);
    return out;
  }
  async put(t: Table, k: string, v: unknown): Promise<void> { this.m.set(`${t}|${k}`, structuredClone(v)); }
  async del(t: Table, k: string): Promise<void> { this.m.delete(`${t}|${k}`); }
}

const req = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export class IdbStore implements LocalStore {
  private constructor(private db: IDBDatabase) {}
  static async open(name = 'apogee'): Promise<IdbStore> {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => { for (const t of TABLES) if (!r.result.objectStoreNames.contains(t)) r.result.createObjectStore(t); };
    const db = await req(r);
    db.onversionchange = () => db.close();
    return new IdbStore(db);
  }
  get<T>(t: Table, k: string): Promise<T | undefined> { return req(this.db.transaction(t).objectStore(t).get(k)) as Promise<T | undefined>; }
  all<T>(t: Table, p: string): Promise<T[]> {
    return req(this.db.transaction(t).objectStore(t).getAll(IDBKeyRange.bound(p, p + '\uffff'))) as Promise<T[]>;
  }
  private write(t: Table, f: (s: IDBObjectStore) => void): Promise<void> {
    return new Promise((ok, no) => {
      const tx = this.db.transaction(t, 'readwrite');
      tx.oncomplete = () => ok(); tx.onerror = () => no(tx.error); tx.onabort = () => no(tx.error);
      f(tx.objectStore(t));
    });
  }
  put(t: Table, k: string, v: unknown): Promise<void> { return this.write(t, (s) => { s.put(v, k); }); }
  del(t: Table, k: string): Promise<void> { return this.write(t, (s) => { s.delete(k); }); }
}

/** IndexedDB, or memory when the browser refuses it (some private windows). */
export async function openLocal(): Promise<{ store: LocalStore; durable: boolean }> {
  try {
    if (typeof indexedDB !== 'undefined') return { store: await IdbStore.open(), durable: true };
  } catch { /* fall through */ }
  return { store: new MemoryStore(), durable: false };
}
