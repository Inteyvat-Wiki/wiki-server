import type { DisplayResponse } from '@inteyvat-wiki/wiki-contracts/registry';
import { isError } from 'h3';
import { read_object } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import type { LocaleCode } from '~~/shared/i18n';
import type { Artifact, ArtifactItem } from '@inteyvat-wiki/wiki-contracts/artifact';
import { create_i18n } from '#server/utils/i18n';
import { parse_settings } from '#server/utils/settings';
import { response_text } from '#server/utils/response_text';

export default defineEventHandler(async (event): Promise<DisplayResponse<'artifact'>> => {
    const lang: LocaleCode = get_lang(event);
    const query = getQuery(event);
    const t = create_i18n(lang).global.t;
    const settings = parse_settings(query.settings);

    const name = event.context.params?.name;

    try {
        const rawdata: Artifact = await read_object('artifact', name, lang);
        const piece = (item: ArtifactItem | null) => item && ({
            name: item.name, description: item.description, story: item.story, icon: item.icon,
        });
        const { name: title, icon, stars, effect } = rawdata;
        const item: Artifact = { name: title, icon, stars, effect: {
            '1-piece': effect['1-piece'], '2-piece': effect['2-piece'], '3-piece': effect['3-piece'],
            '4-piece': effect['4-piece'], '5-piece': effect['5-piece'],
        }, flower: piece(rawdata.flower), plume: piece(rawdata.plume), sands: piece(rawdata.sands),
            goblet: piece(rawdata.goblet), circlet: piece(rawdata.circlet) };
        return response_text('artifact', 'item', item, settings, t);
    } catch (error) {
        if (isError(error)) throw error;
        console.error(error);
        throw createError({
            statusCode: 500,
            message: 'Failed to fetch artifact data'
        });
    }
});
