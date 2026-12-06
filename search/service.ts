import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, lstatSync, unlinkSync, renameSync, closeSync, openSync, fsyncSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { createError } from 'h3';
import type { SearchResponse } from '@inteyvat-wiki/wiki-contracts/api';
import { item_text_fields, map_text_fields } from '../utils/text_fields';
import { index_locale_messages } from '../utils/locale_messages';
import { assert_real_directory, get_wiki_base_root, read_wiki_release } from '../utils/data_root';
import { create_writer, SEARCH_VERSION, query_index } from './database';
import { with_scan_reads } from '../utils/scan_scope';
import { crawl_search, type LocalFetch } from './crawl';
import type { Names } from './names';

const version = createHash('sha256').update(JSON.stringify([SEARCH_VERSION,item_text_fields,map_text_fields.scene,map_text_fields.catalogue.items,index_locale_messages])).digest('hex');
type Meta = { release: string; version: string };
const jobs = new Map<string, { running: boolean; failed?: string; retryAt?: number }>();

function regular(file: string) {
    try {
        const st = lstatSync(file);
        if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1) throw new Error('Unsafe search storage');
        return true;
    } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return false; throw e; }
}
function paths(base: string, create = false) {
    const dir = base + '.search';
    if (create) {
        assert_real_directory(dirname(dir));
        try { mkdirSync(dir,{mode:0o700}); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e; }
    }
    try { assert_real_directory(dir); }
    catch(e) { if (create || (e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
    return {dir,index:join(dir,'index.sqlite'),lock:join(dir,'builder.sqlite'),stage:join(dir,'building.sqlite')};
}
function meta(db: DatabaseSync): Meta {
    const row = db.prepare('SELECT release,version FROM meta').get();
    if (!row || typeof row.release !== 'string' || typeof row.version !== 'string') throw new Error('Invalid search index');
    return {release:row.release,version:row.version};
}
function readMeta(file: string) {
    if (!regular(file)) return null;
    const db = new DatabaseSync(file,{readOnly:true});
    try { return meta(db); } finally { db.close(); }
}
export function search_status(base = get_wiki_base_root()) {
    const state = jobs.get(base), current = read_wiki_release(base) || 'legacy';
    const index = readMeta(paths(base).index);
    return { current, index, ready: !!index, fresh: index?.release === current && index.version === version,
        buildingHere: !!state?.running, failedRelease: state?.failed ?? null };
}
export function search_current(needle: Parameters<typeof query_index>[1], lang: string, category: string | null, variants: number, limit: number, offset: number, names:Names, differences=false): SearchResponse {
    const base = get_wiki_base_root(), file = paths(base).index;
    if (!regular(file)) throw createError({statusCode:503,message:'Search index not ready'});
    const db = new DatabaseSync(file,{readOnly:true});
    try {
        const indexed = meta(db);
        if(indexed.version!==version)throw createError({statusCode:503,message:'Search index needs rebuilding'});
        return { indexRelease:indexed.release, stale:indexed.release !== (read_wiki_release(base) || 'legacy'),
            limit,offset,...query_index(db,needle,lang,category,variants,limit,offset,names,differences) };
    } finally { db.close(); }
}

export async function build_search(base: string, release: string, fetch: LocalFetch, force = false, stopping = () => false) {
    const files = paths(base,true);
    regular(files.lock);
    const lease = new DatabaseSync(files.lock);
    let locked = false;
    try {
        // Hold an OS-backed write lock on a separate database. Process death releases it.
        try { lease.exec('BEGIN IMMEDIATE'); locked = true; }
        catch (e) { if ((e as {errcode?:number}).errcode === 5) return 'busy'; throw e; }
        const check = () => {
            if (stopping() || (read_wiki_release(base) || 'legacy') !== release) throw new Error('Search build superseded');
        };
        check();
        const existing = readMeta(files.index);
        if (!force && existing?.release === release && existing.version === version) return 'unchanged';
        if (regular(files.stage)) unlinkSync(files.stage); // abandoned disposable builder output, under lock
        const db = new DatabaseSync(files.stage);
        try {
            const writer = create_writer(db);
            await with_scan_reads(() => crawl_search(writer,release,fetch,check));
            writer.finish(release,version);
        } finally { db.close(); }
        const fd = openSync(files.stage,'r+'); try { fsyncSync(fd); } finally { closeSync(fd); }
        check();
        renameSync(files.stage,files.index);
        if (process.platform !== 'win32') {
            const dir = openSync(files.dir,'r'); try { fsyncSync(dir); } finally { closeSync(dir); }
        }
        return 'built';
    } finally {
        try { if (locked && regular(files.stage)) unlinkSync(files.stage); }
        finally { lease.close(); }
    }
}

/** Polling also catches uploads from other server processes, recovery after restart, and schema changes. */
export function schedule_search(fetch: LocalFetch, force = false, stopping = () => false) {
    const base = get_wiki_base_root(), release = read_wiki_release(base) || 'legacy';
    if (!force && release === 'legacy') return false; // mutable directory: explicit rebuild only
    const job = jobs.get(base) ?? {running:false};
    if (job.running || (!force && job.failed === release && Date.now() < (job.retryAt ?? 0))) return false;
    if (!force && search_status(base).fresh) return false;
    job.running = true; jobs.set(base,job);
    void new Promise<void>(resolve => setImmediate(resolve)).then(() => build_search(base,release,fetch,force,stopping)).then(() => {
        delete job.failed; delete job.retryAt;
    }).catch(error => {
        job.failed = release; job.retryAt = Date.now() + 300_000;
        console.error('[wiki search] Index not switched:', error instanceof Error ? error.message : 'Build failed');
    }).finally(() => { job.running = false; });
    return true;
}
