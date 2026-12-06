import { read_common, read_lang, read_optional_common } from '#server/utils/read';
import type { LocaleCode } from '~~/shared/i18n';
import type { ContentCategory, LocalizedDocument, LocalizedPages } from '@inteyvat-wiki/wiki-contracts/export';
import type { ArchiveCategory } from '@inteyvat-wiki/wiki-contracts/archive';
import { assert_content_category, accept_localized_document, accept_localized_pages, parse_id_index, parse_id_aliases } from './content_boundary';

import { isWikiId } from '@inteyvat-wiki/wiki-contracts/ids';

import { memo_scan_read } from './scan_scope';

const read_id_index = memo_scan_read(async (category: ContentCategory) =>
    parse_id_index(await read_common(`${category}/ids`)));
async function read_aliases(category: ContentCategory, file: 'source_ids' | 'id_aliases') {
    const value = await read_optional_common(`${category}/${file}`);
    return value === undefined ? undefined : parse_id_aliases(value);
}
const read_source_ids = memo_scan_read((category: ContentCategory) => read_aliases(category, 'source_ids'));
const read_legacy_ids = memo_scan_read((category: ContentCategory) => read_aliases(category, 'id_aliases'));

export async function is_data_id(category: ContentCategory, id: unknown): Promise<boolean> {
    assert_content_category(category);
    // Version IDs such as quest-v1.x are valid; empty dot segments and path characters are not.
    if (!isWikiId(id)) return false;
    return (await read_id_index(category)).has(id);
}

export async function read_object_entry<C extends ContentCategory>(category: C, id: unknown, lang: LocaleCode):
    Promise<{ id: string; data: LocalizedDocument<C> }> {
    assert_content_category(category);
    if (!isWikiId(id)) {
        throw createError({ statusCode: 404, message: `Unknown ${category} data ID` });
    }
    const ids = await read_id_index(category);
    if (/^[a-zA-Z0-9_-]+$/.test(id)
        && ['serenitea', 'tcg', 'miliastra', 'misc'].includes(category) && !ids.has(id)) {
        const sources = await read_source_ids(category);
        if (sources && Object.hasOwn(sources, id)) id = sources[id];
        else {
            const aliases = await read_legacy_ids(category);
            if (aliases && Object.hasOwn(aliases, id)) id = aliases[id];
        }
    }
    if (typeof id !== 'string' || !ids.has(id)) {
        throw createError({ statusCode: 404, message: `Unknown ${category} data ID` });
    }
    const data = accept_localized_document(category, await read_lang(`${category}/items/${id}`, lang));
    return { id, data };
}

export async function read_object<C extends ContentCategory>(category: C, id: unknown, lang: LocaleCode): Promise<LocalizedDocument<C>> {
    return (await read_object_entry(category, id, lang)).data;
}

export async function read_pages<C extends ContentCategory>(category: C, lang: LocaleCode): Promise<LocalizedPages<C>> {
    assert_content_category(category);
    return accept_localized_pages(category, await read_lang(`${category}/pages`, lang));
}

export async function read_indexed_entry_pages<C extends ArchiveCategory | 'misc'>(category: C, lang: LocaleCode) {
    const [pages, aliases] = await Promise.all([read_pages(category, lang), read_source_ids(category)]);
    const sources = new Map<string, string>();
    for (const [source, id] of Object.entries(aliases ?? {})) if (!sources.has(id)) sources.set(id, source);
    return pages.map(page => {
        const source_id = sources.get(page.id);
        return source_id === undefined ? page : { ...page, source_id };
    });
}
