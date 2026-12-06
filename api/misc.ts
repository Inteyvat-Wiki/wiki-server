import type { ContentPages } from '@inteyvat-wiki/wiki-contracts/api';
import { define_content_handler } from '#server/utils/content_error';
import { read_indexed_entry_pages } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import { create_i18n } from '#server/utils/i18n';
import { parse_settings } from '#server/utils/settings';
import { create_misc_processor } from '#server/utils/misc';

export default define_content_handler('Failed to fetch misc list', async (event): Promise<ContentPages<'misc'>> => {
    const lang = get_lang(event);
    const processor = create_misc_processor(parse_settings(getQuery(event).settings), create_i18n(lang).global.t);
    return (await read_indexed_entry_pages('misc', lang)).map(processor.page);
});
