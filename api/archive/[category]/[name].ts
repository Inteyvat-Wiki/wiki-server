import type { DisplayResponse } from '@inteyvat-wiki/wiki-contracts/api';
import { define_content_handler } from '#server/utils/content_error';
import { is_archive_category } from '~~/shared/archive';
import { read_object_entry } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import { create_i18n } from '#server/utils/i18n';
import { parse_settings } from '#server/utils/settings';
import { create_archive_processor } from '#server/utils/archive';

export default define_content_handler('Failed to fetch archive data', async (event): Promise<DisplayResponse<import('@inteyvat-wiki/wiki-contracts/archive').ArchiveCategory>> => {
    const category = event.context.params?.category;
    if (!is_archive_category(category)) throw createError({ statusCode: 404, message: 'Unknown archive category' });
    const lang = get_lang(event);
    const settings = parse_settings(getQuery(event).settings);
    const processor = create_archive_processor(settings, create_i18n(lang).global.t, category);
    const { id, data } = await read_object_entry(category, event.context.params?.name, lang);
    return { ...processor.item(data), id };
});
