import type { OutfitItem, OutfitPage } from '@inteyvat-wiki/wiki-contracts/outfit';
import type { Settings } from '~/types/settings';
import { response_text } from './response_text';

export function create_outfit_processor(settings: Settings, t: Function) {
    function page(value: OutfitPage) {
        return response_text('outfit', 'page', value, settings, t);
    }
    function item(value: OutfitItem) {
        return response_text('outfit', 'item', value, settings, t);
    }
    return { page, item };
}
