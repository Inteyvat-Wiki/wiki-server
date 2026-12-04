import type { ContentCategory } from '@inteyvat-wiki/wiki-contracts/registry';
import type { Settings } from '~/types/settings';
import { item_text_fields, page_text_fields, transform_text_fields } from '~~/shared/text_fields';
import { create_archive_text_processor } from './archive_text';
import { escape_html, process_text } from './text';
import { page_search_term } from '../search/request';
import { with_matches } from '../search/text';
import { display_names } from '../search/names';

const archiveCategories = new Set<ContentCategory>(['serenitea', 'tcg', 'miliastra']);
const escapedCategories = new Set<ContentCategory>([...archiveCategories, 'misc', 'outfit']);
// These labels are metadata, not searchable game text. Escape for InlineText
// without interpreting controls or personalizing (or indexing) the taxonomy.
const taxonomy = { classifications: { name: true, group_name: true }, card_type: { name: true }, tags: { name: true } } as const;

export function response_text<T>(category: ContentCategory, kind: 'item' | 'page', value: T,
    settings: Settings, t: Function, prepare?: (value: string) => string): T {
    const fields = (kind === 'item' ? item_text_fields : page_text_fields)[category];
    const render = escapedCategories.has(category) ? create_archive_text_processor(settings, t)
        : (text: string) => process_text(text, settings, t);
    const result = transform_text_fields(value, fields, prepare ? text => render(prepare(text)) : render);
    const displayed = archiveCategories.has(category) ? transform_text_fields(result, taxonomy, escape_html) : result;
    const needle = kind === 'item' ? page_search_term() : undefined, names = display_names(settings, t);
    // Each array member owns its own paths; JSON arrays cannot carry search metadata.
    const finish = <R>(row: R) => with_matches(row, fields, needle, false, names);
    return Array.isArray(displayed) ? displayed.map(finish) as T : finish(displayed);
}
