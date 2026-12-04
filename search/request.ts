import { AsyncLocalStorage } from 'node:async_hooks';
import { getQuery, type H3Event } from 'h3';
import { search_term } from './text';

const query = new AsyncLocalStorage<ReturnType<typeof search_term>>();
export const page_search_term = () => query.getStore();
export function with_page_search<T>(event: H3Event, read: () => T): T {
    const {q,regex}=getQuery(event);
    return query.run(search_term(q,regex), read);
}
