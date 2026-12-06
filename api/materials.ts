import { define_content_handler } from '#server/utils/content_error';
import type { ContentPages } from '@inteyvat-wiki/wiki-contracts/api';
import { read_pages } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import { create_i18n } from '#server/utils/i18n';
import { parse_settings } from '#server/utils/settings';
import type { LocaleCode } from '~~/shared/i18n';
import { response_text } from '#server/utils/response_text';

export default define_content_handler('Failed to fetch material list', async (event): Promise<ContentPages<'material'>> => {
    const lang: LocaleCode = get_lang(event);
    const t = create_i18n(lang).global.t;
    const settings = parse_settings(getQuery(event).settings);
    const data = await read_pages('material', lang);
    return response_text('material', 'page', data, settings, t);
});
