import type { LocalizedDocument, LocalizedPage } from '@inteyvat-wiki/wiki-contracts/export';
import type { Settings } from '~~/shared/settings';
import { response_text } from './response_text';

export function create_outfit_processor(settings: Settings, t: Function) {
    function page(value: LocalizedPage<'outfit'>) {
        return response_text('outfit', 'page', value, settings, t);
    }
    function item(value: LocalizedDocument<'outfit'>) {
        return response_text('outfit', 'item', value, settings, t);
    }
    return { page, item };
}
