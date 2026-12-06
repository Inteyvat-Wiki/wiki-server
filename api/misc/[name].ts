import type { DisplayResponse } from '@inteyvat-wiki/wiki-contracts/api';
import { define_content_handler } from '#server/utils/content_error';
import { is_misc_id } from '~~/shared/misc';
import { read_object_entry } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import { create_i18n } from '#server/utils/i18n';
import { parse_settings } from '#server/utils/settings';
import { create_misc_processor } from '#server/utils/misc';

export default define_content_handler('Failed to fetch misc data', async (event): Promise<DisplayResponse<'misc'>> => {
    const id = event.context.params?.name;
    if (!is_misc_id(id)) throw createError({ statusCode: 404, message: 'Unknown misc data ID' });
    const lang = get_lang(event);
    const processor = create_misc_processor(parse_settings(getQuery(event).settings), create_i18n(lang).global.t);
    const entry = await read_object_entry('misc', id, lang);
    return { ...processor.item(entry.data), id: entry.id };
});
