import type { ContentPages } from '@inteyvat-wiki/wiki-contracts/registry';
import { read_pages } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import { create_i18n } from '#server/utils/i18n';
import { parse_settings } from '#server/utils/settings';
import { response_text } from '#server/utils/response_text';

export default defineEventHandler(async (event): Promise<ContentPages<'task'>> => {
    try {
        const lang = get_lang(event);
        const t = create_i18n(lang).global.t;
        const settings = parse_settings(getQuery(event).settings);
        const tasks = await read_pages('task', lang);
        return response_text('task', 'page', tasks, settings, t);
    } catch (error) {
        console.error(error);
        throw createError({
            statusCode: 500,
            message: 'Failed to fetch task list',
        });
    }
});
