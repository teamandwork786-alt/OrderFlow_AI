import {
  clear as idbClear,
  createStore,
  del as idbDel,
  entries as idbEntries,
  get as idbGet,
  set as idbSet,
  type UseStore
} from "idb-keyval";

/**
 * A tiny async key-value store. The offline queue and the order cache each use
 * their own store, so clearing one never touches the other. Production uses
 * IndexedDB through idb-keyval; unit tests use the in-memory version.
 */
export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  entries<T>(): Promise<Array<[string, T]>>;
  clear(): Promise<void>;
}

/** The IndexedDB database is opened on first use, never at import time. */
export function createIdbStore(
  database: string,
  storeName: string
): KeyValueStore {
  let store: UseStore | undefined;
  const open = (): UseStore => (store ??= createStore(database, storeName));
  return {
    get: <T>(key: string) => idbGet<T>(key, open()),
    set: (key, value) => idbSet(key, value, open()),
    del: (key) => idbDel(key, open()),
    entries: async <T>() =>
      (await idbEntries<string, T>(open())) as Array<[string, T]>,
    clear: () => idbClear(open())
  };
}

export function createMemoryStore(): KeyValueStore {
  const data = new Map<string, unknown>();
  return {
    get: <T>(key: string) => Promise.resolve(data.get(key) as T | undefined),
    set: (key, value) => {
      data.set(key, structuredClone(value));
      return Promise.resolve();
    },
    del: (key) => {
      data.delete(key);
      return Promise.resolve();
    },
    entries: <T>() =>
      Promise.resolve(
        [...data.entries()].map(
          ([key, value]) => [key, structuredClone(value) as T] as [string, T]
        )
      ),
    clear: () => {
      data.clear();
      return Promise.resolve();
    }
  };
}
