import { CONTENT_CATEGORIES, SEARCH_NAME_TOKENS, type ContentPages, type ContentPage, type ContentCategory,
    type DisplayResponse, type SearchKind, type MapSceneDisplayResponse, type MapSceneIndexDisplayResponse, type MapCataloguePageDisplayResponse } from '@inteyvat-wiki/wiki-contracts/api';
import { entry_page_path, MAP_PAGE_PATH, map_location_path, map_place_path } from '~~/shared/page_routes';
import { localized_path, PUBLISHED_LANGUAGE_CODES } from '~~/shared/i18n';
import { CONTENT_ROUTES, content_item_path } from '~~/shared/content_routes';
import { DATA_RELEASE_HEADER } from '~~/shared/data_release';
import { item_text_fields, map_text_fields, type TextFields } from '../utils/text_fields';
import { search_plain_text, search_segments } from './text';
import type { Writer, Variant } from './database';

export type LocalFetch = (url: string) => Promise<Response>;
export async function crawl_search(writer: Writer, release: string, fetch: LocalFetch, check: () => void) {
    // The whole crawl uses public display handlers with fixed settings. No
    // admin credential, user-provided host, raw export or UI filter is involved.
    let requests = 0;
    for (const lang of PUBLISHED_LANGUAGE_CODES) for (const traveller of ['aether','lumine'] as const) {
        const variant: Variant = traveller === 'aether' ? 1 : 2;
        const localized = (href: string) => localized_path(href, lang);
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
            const rows = await get<ContentPages<ContentCategory>>(CONTENT_ROUTES[category].pages);
            const owners = new Map<string,Set<number>>();
            const page = (r: ContentPage<ContentCategory>) => writer.page({
                lang,category,id:r.id,name:search_plain_text(r.name || r.id),href:localized(entry_page_path(category, r.id)),
            });
            function associate(id: string, owner: number) {
                if (!owners.has(id)) owners.set(id,new Set());
                owners.get(id)!.add(owner);
            }
            // Global search indexes single-item pages only, never collection/group pages.
            for (const row of rows) if (row.items.length === 1) {
                const owner = page(row);
                associate(row.items[0]!, owner);
            }
            // Fallback only for representative items that share their ID with a group page and lack a standalone page.
            for (const row of rows) if (row.items.length !== 1) {
                const missing = row.items.filter(id => !owners.has(id));
                if (missing.length) { const owner = page(row); for (const id of missing) associate(id, owner); }
            }
            for (const [object,pages] of owners)
                save([...pages],'item',object,await get<DisplayResponse<typeof category>>(content_item_path(category,object)),item_text_fields[category]);
        }
        const index = await get<MapSceneIndexDisplayResponse>('/api/map/scenes');
        const locations = new Map<string,string>();
        for (const row of index.scenes) {
            const scene = await get<MapSceneDisplayResponse>('/api/map/scenes/' + encodeURIComponent(row.id));
            const [a,b] = scene.bounds;
            const href = map_location_path({scene:row.id,x:(a.x+b.x)/2,z:(a.y+b.y)/2}) || MAP_PAGE_PATH;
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
            const batch = await get<MapCataloguePageDisplayResponse>('/api/map/catalogue',{offset:String(offset)});
            if (batch.offset !== offset || (!batch.items.length && offset < batch.total)) throw new Error('Invalid map catalogue pagination');
            for (const item of batch.items) {
                const owner = writer.page({lang,category:'map',id:'record/'+item.id,name:item.label || item.id,href:localized(locations.get(item.id) || MAP_PAGE_PATH)});
                save([owner],'record',item.id,item,map_text_fields.catalogue.items,true);
            }
            offset += batch.items.length;
            if (offset >= batch.total) break;
        }
    }
    check();
    return requests;
}
