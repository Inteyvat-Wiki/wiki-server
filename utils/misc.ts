import type { LocalizedDocument, LocalizedPage } from '@inteyvat-wiki/wiki-contracts/export';
import type { Settings } from '~~/shared/settings';
import { response_text } from './response_text';

export function create_misc_processor(settings: Settings, t: Function) {
    function page(value: LocalizedPage<'misc'>) {
        return response_text('misc', 'page', value, settings, t);
    }
    function item(value: LocalizedDocument<'misc'>) {
        return response_text('misc', 'item', value, settings, t);
    }
    return { page, item };
}
