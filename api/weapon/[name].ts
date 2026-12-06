import type { DisplayResponse, WeaponDisplayResponse } from '@inteyvat-wiki/wiki-contracts/api';
import { define_content_handler } from '#server/utils/content_error';
import { read_object } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import type { LocaleCode } from '~~/shared/i18n';
import { create_i18n } from '#server/utils/i18n';
import { response_text } from '#server/utils/response_text';
import { parse_settings } from '#server/utils/settings';
import { round, round_string } from '#server/utils/value';

function get_weapon_stats_list(val: Record<number, string>[]): Record<number, string>[] {
    for (let row of val) {
        for (let key in row) {
            if (row[key]) row[key] = round_string(row[key], 0);
        }
    }
    return val;
}
function get_weapon_substats_list(val: Record<number, string>[]): Record<number, string>[] {
    for (let row of val) {
        for (let key in row) {
            if (row[key]) row[key] = round_string(row[key], 1);
        }
    }
    return val;
}

export default define_content_handler('Failed to fetch weapon data', async (event): Promise<DisplayResponse<'weapon'>> => {
    const lang: LocaleCode = get_lang(event);
    const query = getQuery(event);
    const t = create_i18n(lang).global.t;
    const settings = parse_settings(query.settings);

    const name = event.context.params?.name;

    const rawdata = await read_object('weapon', name, lang);

    function get_weapon_effect() {
        if (!rawdata.effect) return null;

        let description = rawdata.effect.description.replace(/\{(\d+)\}/g, (_, key) => {
            let value_text = '';
            for (let row of rawdata.effect?.values || []) {
                if (row[key]) value_text = value_text + row[key] + '-';
            }
            return value_text.slice(0, -1);
        });

        return {
            name: rawdata.effect.name,
            description: description,
        }
    }

    const res: WeaponDisplayResponse = {
        name: rawdata.name,
        icon: rawdata.icon,
        awaken_icon: rawdata.awaken_icon,
        type: rawdata.type,
        star: rawdata.star,
        stats: {
            base: get_weapon_stats_list(rawdata.stats.base),
            substats_name: rawdata.stats.substats_name,
            substats: get_weapon_substats_list(rawdata.stats.substats || []),
        },
        effect: get_weapon_effect(),
        description: rawdata.description,
        story: rawdata.story,
        refine_material: rawdata.refine_material ? {
            name: rawdata.refine_material.name,
            icon: rawdata.refine_material.icon,
            description: rawdata.refine_material.description,
        } : null
    };

    return response_text('weapon', 'item', res, settings, t);
});
