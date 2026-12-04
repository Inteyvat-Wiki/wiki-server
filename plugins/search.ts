import { defineNitroPlugin } from 'nitropack/runtime';
import { schedule_search } from '../search/service';

export default defineNitroPlugin(app => {
    if (process.env.WIKI_SEARCH_AUTO === '0' || import.meta.prerender) return;
    let stopping = false;
    const check = () => {
        try { schedule_search(url => app.localFetch(url),false,() => stopping); }
        catch (e) { console.error('[wiki search] Could not check index:', e instanceof Error ? e.message : 'unknown error'); }
    };
    app.hooks.hook('afterResponse', event => {
        if (event.method === 'POST' && event.path === '/api/admin/data' && event.node.res.statusCode < 300) check();
    });
    const first = setTimeout(check, 1000);
    const timer = setInterval(check,30_000);
    first.unref(); timer.unref();
    app.hooks.hook('close', () => { stopping = true; clearTimeout(first); clearInterval(timer); });
});
