import type { DisplayResponse } from '@inteyvat-wiki/wiki-contracts/api';
import { isWikiId } from '@inteyvat-wiki/wiki-contracts/ids';
import { define_content_handler } from '#server/utils/content_error';
import { read_object } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import { create_i18n } from '#server/utils/i18n';
import { parse_settings } from '#server/utils/settings';
import { create_outfit_processor } from '#server/utils/outfit';

export default define_content_handler('Failed to fetch outfit data', async (event): Promise<DisplayResponse<'outfit'>> => {
    const id = event.context.params?.id;
    if (!isWikiId(id)) throw createError({ statusCode: 404, message: 'Unknown outfit data ID' });
    const lang = get_lang(event);
    const processor = create_outfit_processor(parse_settings(getQuery(event).settings), create_i18n(lang).global.t);
    return processor.item(await read_object('outfit', id, lang));
});
