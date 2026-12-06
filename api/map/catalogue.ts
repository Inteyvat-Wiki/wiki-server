import type { MapCataloguePageDisplayResponse } from '@inteyvat-wiki/wiki-contracts/api';
import { map_response_text } from '#server/utils/map_response_text';
import { read_lang } from '#server/utils/read';
import { get_lang } from '#server/utils/lang';
import { prepare_map_catalogue, page_map_catalogue } from '../../utils/map_catalogue';
import type { LocaleCode } from '~~/shared/i18n';
import { memo_scan_read } from '../../utils/scan_scope';

const read_catalogue = memo_scan_read(async (lang: LocaleCode) => prepare_map_catalogue(await read_lang('map/catalogue', lang)));

export default defineEventHandler(async (event): Promise<MapCataloguePageDisplayResponse> => {
    const query = getQuery(event);
    const value = (key: string) => typeof query[key] === 'string' ? query[key] as string : undefined;
    const offset = Number(value('offset') || 0);
    if (!Number.isSafeInteger(offset) || offset < 0) throw createError({ statusCode: 400, message: 'Invalid offset' });
    const page = page_map_catalogue(await read_catalogue(get_lang(event)), {
        search: value('search')?.slice(0, 200), kind: value('kind'), id: value('id'), offset,
    });
    return map_response_text('catalogue', page, event);
});
