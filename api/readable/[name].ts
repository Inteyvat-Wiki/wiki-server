import { define_content_handler } from '#server/utils/content_error';
import type { DisplayResponse } from '@inteyvat-wiki/wiki-contracts/api';
import { read_object } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import { create_i18n } from '#server/utils/i18n';
import { parse_settings } from '#server/utils/settings';
import { response_text } from '#server/utils/response_text';

export default define_content_handler('Failed to fetch readable data', async (event): Promise<DisplayResponse<'readable'>> => {
    const name = event.context.params?.name;
    const lang = get_lang(event);
    const t = create_i18n(lang).global.t;
    const settings = parse_settings(getQuery(event).settings);
    const data = await read_object('readable', name, lang);
    return response_text('readable', 'item', { name: data.name, content: data.content }, settings, t);
});
