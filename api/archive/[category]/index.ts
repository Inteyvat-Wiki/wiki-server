import type { ContentPages } from '@inteyvat-wiki/wiki-contracts/registry';
import { isError } from 'h3';
import { is_archive_category } from '~~/shared/archive';
import { read_pages } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import { create_i18n } from '#server/utils/i18n';
import { parse_settings } from '#server/utils/settings';
import { create_archive_processor } from '#server/utils/archive';

export default defineEventHandler(async (event): Promise<ContentPages<import('@inteyvat-wiki/wiki-contracts/archive').ArchiveCategory>> => {
    const category = event.context.params?.category;
    if (!is_archive_category(category)) throw createError({ statusCode: 404, message: 'Unknown archive category' });
    try {
        const lang = get_lang(event);
        const settings = parse_settings(getQuery(event).settings);
        const processor = create_archive_processor(settings, create_i18n(lang).global.t, category);
        return (await read_pages(category, lang)).map(processor.page);
    } catch (error) {
        if (isError(error)) throw error;
        console.error(error);
        throw createError({ statusCode: 500, message: 'Failed to fetch archive list' });
    }
});
