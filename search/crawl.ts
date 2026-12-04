import { CONTENT_CATEGORIES, type ContentPage, type ContentCategory } from '@inteyvat-wiki/wiki-contracts/registry';
import { INLINE_LINK_CATEGORIES, map_location_path, map_place_path } from '@inteyvat-wiki/wiki-contracts/inline_link';
import type { MapScene, MapSceneIndex, MapCataloguePage } from '@inteyvat-wiki/wiki-contracts/map';
import { LOCALES, DEFAULT_LOCALE } from '~~/shared/i18n';
import { CONTENT_ROUTES, content_item_path } from '~~/shared/content_routes';
import { DATA_RELEASE_HEADER } from '~~/shared/data_release';
import { item_text_fields, map_text_fields, type TextFields } from '~~/shared/text_fields';
import { search_plain_text, search_segments } from './text';
import { SEARCH_NAME_TOKENS } from '../../shared/search';
import type { SearchKind } from '~~/shared/search';
import type { Writer, Variant } from './database';

export type LocalFetch = (url: string) => Promise<Response>;
const routes = new Map(Object.values(INLINE_LINK_CATEGORIES).map(entry => [entry.folder,entry.path]));
export async function crawl_search(writer: Writer, release: string, fetch: LocalFetch, check: () => void) {
    // The whole crawl uses public display handlers with fixed settings. No
    // admin credential, user-provided host, raw export or UI filter is involved.
    let requests = 0;
    for (const {code: lang} of LOCALES) for (const traveller of ['aether','lumine'] as const) {
        const variant: Variant = traveller === 'aether' ? 1 : 2;
        const localized = (href: string) => lang === DEFAULT_LOCALE ? href : '/' + lang + href;
        async function get<T>(path: string, extra: Record<string,string> = {}): Promise<T> {
            if (requests++ % 64 === 0) {
                check(); writer.checkpoint();
                await new Promise<void>(resolve => setImmediate(resolve));
            }
            const qs = new URLSearchParams({ ...extra, lang, settings: JSON.stringify({
                traveller, ...SEARCH_NAME_TOKENS,
            }) });
            const response = await fetch(path + '?' + qs);
            if (!response.ok || response.headers.get(DATA_RELEASE_HEADER) !== release)
                throw new Error(`Search crawl refused ${path} (${response.status}, release ${response.headers.get(DATA_RELEASE_HEADER)})`);
            return await response.json() as T;
        }
        const save = (pages: number[], kind: SearchKind, object: string, value: unknown, fields: TextFields, map = false) =>
            search_segments(value,fields,map,(text,path) => writer.text(lang,pages,kind,object,path,text,variant));
        for (const category of CONTENT_CATEGORIES) {
            const rows = await get<ContentPage<ContentCategory>[]>(CONTENT_ROUTES[category].pages);
            const owners = new Map<string,Set<number>>();
            const page = (r: ContentPage<ContentCategory>) => writer.page({
                lang,category,id:r.id,name:search_plain_text(r.name || r.id),href:localized(routes.get(category)! + '/' + encodeURIComponent(r.id)),
            });
            function associate(id: string, owner: number) {
                if (!owners.has(id)) owners.set(id,new Set());
                owners.get(id)!.add(owner);
            }
            for (const row of rows) if (row.show) {
                const owner = page(row);
                for (const object of [...row.items,...row.related_items]) associate(object,owner);
            }
            // Directory rows provide titles, links and ownership, never searchable text.
            for (const row of rows) if (!row.show) {
                const missing = [...row.items,...row.related_items].filter(id => !owners.has(id));
                if (missing.length) { const owner = page(row); for (const id of missing) associate(id,owner); }
            }
            for (const [object,pages] of owners)
                save([...pages],'item',object,await get(content_item_path(category,object)),item_text_fields[category]);
        }
        const index = await get<MapSceneIndex>('/api/map/scenes');
        const locations = new Map<string,string>();
        for (const row of index.scenes) {
            const scene = await get<MapScene>('/api/map/scenes/' + encodeURIComponent(row.id));
            const [a,b] = scene.bounds;
            const href = map_location_path({scene:row.id,x:(a.x+b.x)/2,z:(a.y+b.y)/2}) || '/map';
            const owner = writer.page({lang,category:'map',id:'scene/'+row.id,name:row.label || row.id,href:localized(href)});
            save([owner],'scene',row.id,scene,map_text_fields.scene,true);
            const places = new Set(row.placeIds);
            for (const marker of scene.markers) {
                const link = marker.kind === 'place' && places.has(marker.id) ? map_place_path(marker.id) : null;
                locations.set(marker.recordId || marker.id, link || map_location_path({scene:row.id,x:marker.position.x,z:marker.position.y}) || href);
            }
            for (const area of scene.areas || []) if (!locations.has(area.recordId)) locations.set(area.recordId,href);
        }
        for (let offset = 0;;) {
            const batch = await get<MapCataloguePage>('/api/map/catalogue',{offset:String(offset)});
            if (batch.offset !== offset || (!batch.items.length && offset < batch.total)) throw new Error('Invalid map catalogue pagination');
            for (const item of batch.items) {
                const owner = writer.page({lang,category:'map',id:'record/'+item.id,name:item.label || item.id,href:localized(locations.get(item.id) || '/map')});
                save([owner],'record',item.id,item,map_text_fields.catalogue.items,true);
            }
            offset += batch.items.length;
            if (offset >= batch.total) break;
        }
    }
    check();
    return requests;
}
