import type { H3Event } from 'h3';
import { getQuery } from 'h3';
import { map_text_fields, transform_text_fields } from '~~/shared/text_fields';
import { create_i18n } from './i18n';
import { get_lang } from './lang';
import { parse_settings } from './settings';
import { process_text } from './text';
import { page_search_term } from '../search/request';
import { with_matches } from '../search/text';
import { display_names } from '../search/names';

// Leaflet and Vue labels consume literal text. Catalogue rich text and condition
// captions already have escaped source text; do not escape the whole value twice.
export function map_response_text<T>(shape: keyof typeof map_text_fields, value: T, event: H3Event): T {
    const settings = parse_settings(getQuery(event).settings);
    const { t } = create_i18n(get_lang(event)).global;
    const result = transform_text_fields(value, map_text_fields[shape],
        (text, mode) => process_text(text, settings, t, mode === 'escaped' ? 'html' : 'plain'));
    const term = shape === 'index' ? undefined : page_search_term(), names = display_names(settings, t);
    if (shape === 'scene') return with_matches(result, map_text_fields.scene, term, true, names);
    const key = shape === 'index' ? 'scenes' : 'items';
    const fields = shape === 'index' ? map_text_fields.index.scenes : map_text_fields.catalogue.items;
    const rows = (result as Record<string, unknown[]>)[key]!;
    return { ...result, [key]: rows.map(row => with_matches(row, fields, term, true, names)) };
}
