import { isMapCatalogue, type MapCatalogue, type MapCataloguePage } from '@inteyvat-wiki/wiki-contracts/map';

/** Only the exported Wiki document is accepted here; game data is never interpreted. */
type CatalogueQuery = { search?: string; kind?: string; id?: string; offset?: number };
export function prepare_map_catalogue(document: unknown) {
    if (!isMapCatalogue(document)) throw new Error('Invalid map catalogue export');
    const catalogue: MapCatalogue = document;
    return catalogue.items.filter(item => item.label || item.description || item.texts.some(field => field.text || field.label));
}

export function page_map_catalogue(items: MapCatalogue['items'], query: CatalogueQuery): MapCataloguePage {
    const needle = (query.search || '').trim().toLocaleLowerCase();
    const offset = query.offset ?? 0;
    if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid map catalogue offset');
    const matches = !(query.id || query.kind || needle) ? items : items.filter(item => (!query.id || item.id === query.id)
        && (!query.kind || item.kind === query.kind)
        && (!needle || [item.id, item.label, item.description, ...item.texts.map(text => text.text)]
            .some(value => value.toLocaleLowerCase().includes(needle))));
    return { schema: 1, total: matches.length, offset, items: matches.slice(offset, offset + 40) };
}

export function select_map_records(document: unknown, query: CatalogueQuery): MapCataloguePage {
    return page_map_catalogue(prepare_map_catalogue(document), query);
}
