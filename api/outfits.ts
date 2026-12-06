import type { ContentPages } from '@inteyvat-wiki/wiki-contracts/api';
import { define_content_handler } from '#server/utils/content_error';
import { read_pages } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import { create_i18n } from '#server/utils/i18n';
import { parse_settings } from '#server/utils/settings';
import { create_outfit_processor } from '#server/utils/outfit';

export default define_content_handler('Failed to fetch outfit list', async (event): Promise<ContentPages<'outfit'>> => {
    const lang = get_lang(event);
    const processor = create_outfit_processor(parse_settings(getQuery(event).settings), create_i18n(lang).global.t);
    return (await read_pages('outfit', lang)).map(processor.page);
});
