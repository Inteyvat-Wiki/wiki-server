import { AsyncLocalStorage } from 'node:async_hooks';

// A scan may reuse one read per loader. Ordinary API requests always read fresh,
// and another scan (or a release change) cannot inherit a prior scan's cache.
const scope = new AsyncLocalStorage<Map<symbol,{key:string; value: Promise<unknown>}>>();
export const with_scan_reads = <T>(scan: () => T) => scope.run(new Map(), scan);
export function memo_scan_read<K extends string,T>(load: (key: K) => Promise<T>) {
    const slot = Symbol();
    return (key: K): Promise<T> => {
        const cache = scope.getStore();
        if (!cache) return load(key);
        const last = cache.get(slot);
        if (last?.key === key) return last.value as Promise<T>;
        const value = load(key);
        cache.set(slot,{key,value});
        return value;
    };
}
