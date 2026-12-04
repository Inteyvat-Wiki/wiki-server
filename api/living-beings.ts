import type { ContentPages } from '@inteyvat-wiki/wiki-contracts/registry';
import { read_pages } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import { create_i18n } from '#server/utils/i18n';
import { parse_settings } from '#server/utils/settings';
import type { LocaleCode } from '~~/shared/i18n';
import { response_text } from '#server/utils/response_text';

export default defineEventHandler(async (event): Promise<ContentPages<'living_being'>> => {
    const lang: LocaleCode = get_lang(event);
    try {
        const t = create_i18n(lang).global.t;
        const settings = parse_settings(getQuery(event).settings);
        const data = await read_pages('living_being', lang);
        return response_text('living_being', 'page', data, settings, t);
    } catch (error) {
        console.error(error);
        throw createError({
            statusCode: 500,
            message: 'Failed to fetch living-being list'
        });
    }
});
