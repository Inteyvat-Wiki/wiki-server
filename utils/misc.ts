import type { MiscItem, MiscPageData } from '~/types/misc';
import type { Settings } from '~/types/settings';
import { response_text } from './response_text';

export function create_misc_processor(settings: Settings, t: Function) {
    function page(value: MiscPageData) {
        return response_text('misc', 'page', value, settings, t);
    }
    function item(value: MiscItem) {
        return response_text('misc', 'item', value, settings, t);
    }
    return { page, item };
}
