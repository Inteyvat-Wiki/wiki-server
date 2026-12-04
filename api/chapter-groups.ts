import type { ContentPages } from '@inteyvat-wiki/wiki-contracts/registry';
import { read_pages } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import { create_i18n } from '#server/utils/i18n';
import { parse_settings } from '#server/utils/settings';
import { response_text } from '#server/utils/response_text';

export default defineEventHandler(async (event): Promise<ContentPages<'chapter_group'>> => {
    const lang = get_lang(event);
    return response_text('chapter_group', 'page', await read_pages('chapter_group', lang),
        parse_settings(getQuery(event).settings), create_i18n(lang).global.t);
});
