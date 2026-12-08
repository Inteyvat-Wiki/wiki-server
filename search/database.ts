import { DatabaseSync } from 'node:sqlite';
import { codepoint_ranges, normalize_text } from '../../shared/search_ranges';
import { display_matches, substitute_names, type Names } from './names';
import type { HitPath, SearchCategory, SearchKind, SearchRange, SearchResponse, SearchResult } from '@inteyvat-wiki/wiki-contracts/api';
import { regex_budget_error, type RegexQuery, type SearchNeedle } from './regex';
import { regex_plan } from './regex_plan';

// Bump for changes to rendering, normalization, default settings or indexing semantics.
export const SEARCH_VERSION = 5;
export type Owner = { lang: string; category: SearchCategory; id: string; name: string; href: string };
export type Variant = 1 | 2;

function grams(text: string, indexing: boolean): string[] {
    const result = new Set<string>();
    const chars = Array.from(text, ch => ch.codePointAt(0)!.toString(16));
    if (indexing || chars.length === 1) for (const c of chars) result.add('u' + c);
    for (let i = 1; i < chars.length; i++) result.add('b' + chars[i - 1] + 'z' + chars[i]);
    return [...result]; // Only ASCII token characters enter MATCH, never user syntax.
}

export function create_writer(db: DatabaseSync) {
    db.exec(`PRAGMA journal_mode=MEMORY; PRAGMA synchronous=FULL; PRAGMA temp_store=MEMORY;
        CREATE TABLE meta(release TEXT NOT NULL, version TEXT NOT NULL);
        CREATE TABLE page(id INTEGER PRIMARY KEY, lang TEXT, category TEXT, key TEXT, name TEXT, href TEXT, UNIQUE(lang,category,key));
        CREATE TABLE segment(id INTEGER PRIMARY KEY, lang TEXT, body TEXT, folded TEXT, UNIQUE(lang,body));
        CREATE VIRTUAL TABLE grams USING fts5(tokens, content='', detail=none, columnsize=0);
        CREATE TABLE occurrence(id INTEGER PRIMARY KEY, segment INTEGER, page INTEGER, kind TEXT, object TEXT, path TEXT,
            title INTEGER, variants INTEGER, UNIQUE(segment,page,kind,object,path));
        BEGIN;`);
    const addPage = db.prepare('INSERT INTO page(lang,category,key,name,href) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING');
    const getPage = db.prepare('SELECT id FROM page WHERE lang=? AND category=? AND key=?');
    const put = db.prepare('INSERT INTO segment(lang,body,folded) VALUES (?,?,?) ON CONFLICT DO NOTHING');
    const lookup = db.prepare('SELECT id FROM segment WHERE lang=? AND body=?');
    const addGrams = db.prepare('INSERT INTO grams(rowid,tokens) VALUES (?,?)');
    const occurrence = db.prepare(`INSERT INTO occurrence(segment,page,kind,object,path,title,variants) VALUES(?,?,?,?,?,?,?)
        ON CONFLICT(segment,page,kind,object,path) DO UPDATE SET variants=(variants | excluded.variants)`);
    const cache = new Map<string, number>();
    return {
        page(o: Owner) {
            const inserted = addPage.run(o.lang,o.category,o.id,o.name,o.href);
            if (inserted.changes) return Number(inserted.lastInsertRowid);
            return Number(getPage.get(o.lang,o.category,o.id)!.id);
        },
        text(lang: string, pages: number[], kind: SearchKind, object: string, path: HitPath, body: string, variant: Variant) {
            const key = lang + '\0' + body;
            let id = cache.get(key);
            if (id === undefined) {
                const folded = normalize_text(body);
                if (!folded) return;
                const row = put.run(lang,body,folded);
                if (row.changes) {
                    id = Number(row.lastInsertRowid);
                    addGrams.run(id, grams(folded,true).join(' '));
                } else id = Number(lookup.get(lang,body)!.id);
                if (cache.size >= 8192) cache.clear();
                cache.set(key,id);
            }
            const title = path.length === 1 && ['name','label'].includes(String(path[0])) ? 1 : 0;
            const encoded = JSON.stringify(path);
            for (const page of pages) occurrence.run(id,page,kind,object,encoded,title,variant);
        },
        checkpoint() { db.exec('COMMIT; BEGIN'); },
        finish(release: string, version: string) {
            db.prepare('INSERT INTO meta VALUES (?,?)').run(release,version);
            db.exec("COMMIT; INSERT INTO grams(grams) VALUES('optimize'); ANALYZE;");
        },
    };
}
export type Writer = ReturnType<typeof create_writer>;

// Verify unique segments before pagination/grouping. Existing on-disk indexes contain all required data.
function regex_candidates(db:DatabaseSync,q:RegexQuery,lang:string,category:string|null,variant:number,differences:boolean){
    const {grams,literal}=regex_plan(q.source), args:(string|number)[]=grams?[grams,lang]:[lang];
    let scope='';
    if(category || (!differences && variant!==3)){
        const predicates=['o.segment=s.id'];
        if(category){predicates.push('p.category=?');args.push(category);}
        if(!differences && variant!==3){predicates.push('(o.variants & ?)!=0');args.push(variant);}
        scope=' AND EXISTS (SELECT 1 FROM occurrence o JOIN page p ON p.id=o.page WHERE '+predicates.join(' AND ')+')';
    }
    const from=grams?'grams JOIN segment s ON s.id=grams.rowid WHERE grams MATCH ? AND':'segment s WHERE';
    const ids=db.prepare('SELECT s.id FROM '+from+' s.lang=?'+scope+' LIMIT 6001').all(...args);
    if(ids.length>6000)throw regex_budget_error();
    // Keep the existing cap before reading any bodies. Gram matches need not
    // have their grams adjacent or in order, so filter them before spending RE2 work.
    const literalFilter=literal?' AND instr(body,?)>0':'';
    const read=db.prepare('SELECT id,body FROM segment WHERE id IN (SELECT value FROM json_each(?))'+literalFilter);
    const readArgs=[JSON.stringify(ids.map(r=>Number(r.id)))];
    if(literal)readArgs.push(literal);
    const verified=new Map<number,SearchRange[]>(), exact:Record<number,number>={};
    for(const row of read.iterate(...readArgs)){
        const id=Number(row.id),body=String(row.body);
        const hits=q.ranges(body);
        if(!hits.length)continue;
        verified.set(id,hits);
        exact[id]=hits.length===1 && hits[0]!.start===0 && hits[0]!.end===[...body].length?1:0;
    }
    return {verified,entries:JSON.stringify(exact)};
}

export function query_index(db: DatabaseSync, q: SearchNeedle, lang: string, category: string | null,
    variant: number, limit: number, offset: number, names:Names, differences=false): Pick<SearchResponse, 'hasMore' | 'results'> {
    const needle = typeof q==='string'?normalize_text(q):'';
    const regex = typeof q==='string'?undefined:regex_candidates(db,q,lang,category,variant,differences);
    if(regex && !regex.verified.size)return {results:[],hasMore:false};
    // For valid input, only a single ASCII 0, 1 or 2 can match inside a name slot.
    // Exclude those false positives before counting/ranking/pagination.
    const haystack=/^[012]$/.test(needle)
        ? "replace(replace(replace(s.folded,'{#0}',' '),'{#1}',' '),'{#2}',' ')" : 's.folded';
    const candidates = regex ? 'WITH candidates AS MATERIALIZED (SELECT CAST(key AS INTEGER) AS id, value AS exact FROM json_each(?))'
        : `WITH candidates AS MATERIALIZED (
        SELECT s.id, s.folded = ? AS exact FROM grams JOIN segment s ON s.id=grams.rowid
        WHERE grams MATCH ? AND s.lang=? AND instr(${haystack},?)>0
    )`;
    // Keep only integer ids/ranks while grouping. Fetch full text only for the
    // selected pages, never for every candidate (nor the extra pagination sentinel).
    const sources = differences ? `
        SELECT min(o.id) AS id, o.page, min(o.variants) != ? AS priority
        FROM candidates c JOIN occurrence o ON o.segment=c.id JOIN page p ON p.id=o.page
        WHERE (? IS NULL OR p.category=?)
        GROUP BY o.page,o.kind,o.object,o.path
        HAVING min(o.variants)=max(o.variants) AND min(o.variants) IN (1,2)`
    : `SELECT o.id,o.page,CASE WHEN o.title=1 THEN 1-c.exact ELSE 2 END AS priority
        FROM candidates c JOIN occurrence o ON o.segment=c.id JOIN page p ON p.id=o.page
        WHERE (o.variants & ?)!=0 AND (? IS NULL OR p.category=?)`;
    const rows = db.prepare(`${candidates}, sources AS MATERIALIZED (${sources}),
        page_window AS MATERIALIZED (
            SELECT p.id,p.category,p.key,min(m.priority) AS priority FROM sources m JOIN page p ON p.id=m.page
            GROUP BY p.id ORDER BY priority,p.category,p.key LIMIT ? OFFSET ?
        ), selected AS (
            SELECT * FROM page_window ORDER BY priority,category,key LIMIT ?
        )
        SELECT p.id,p.category,p.key AS pageId,p.name,p.href,o.kind,o.object AS objectId,o.path,o.variants,s.id AS segment,s.body,
            (SELECT count(*) FROM page_window)>? AS more
        FROM selected w JOIN page p ON p.id=w.id JOIN sources m ON m.page=p.id JOIN occurrence o ON o.id=m.id
        JOIN segment s ON s.id=o.segment ORDER BY w.priority,w.category,w.key,m.priority,m.id`).iterate(
            ...(regex?[regex.entries]:[needle,grams(needle,false).join(' AND '),lang,needle]),variant,category,category,limit+1,offset,limit,limit);

    const results: SearchResult[] = [];
    let page: SearchResult | undefined, lastId: number | undefined, hasMore=false, returnedRanges=0,returnedUnits=0;
    for (const row of rows) {
        const id=Number(row.id);
        if (!page || id!==lastId) {
            page={category:row.category as SearchCategory,pageId:String(row.pageId),
                name:substitute_names(String(row.name),names),href:String(row.href),fields:[]};
            results.push(page);lastId=id;hasMore=!!row.more;
        }
        const body=String(row.body),ranges=regex?regex.verified.get(Number(row.segment))!:codepoint_ranges(body,needle,true);
        if(regex && ((returnedRanges+=ranges.length)>50_000 || (returnedUnits+=body.length)>2_000_000))throw regex_budget_error();
        page.fields.push({kind:row.kind as SearchKind,objectId:String(row.objectId),
            path:JSON.parse(String(row.path)) as HitPath,variants:row.variants as 1|2|3,
            ...display_matches(body,ranges,names)});
    }
    return {hasMore,results};
}
