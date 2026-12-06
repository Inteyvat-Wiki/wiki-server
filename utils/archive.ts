import type { Settings } from '~~/shared/settings';
import type { ArchiveCategory, ArchiveItem, ArchivePage } from '@inteyvat-wiki/wiki-contracts/archive';
import { response_text } from './response_text';

export function create_archive_processor(settings: Settings, t: Function, category: ArchiveCategory = 'tcg') {
    function page<C extends ArchiveCategory>(value: ArchivePage<C>) {
        return response_text(category, 'page', value, settings, t);
    }
    function item<C extends ArchiveCategory>(value: ArchiveItem<C>) {
        return response_text(category, 'item', value, settings, t);
    }
    return { page, item };
}
