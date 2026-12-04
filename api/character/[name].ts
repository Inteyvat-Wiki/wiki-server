import type { DisplayResponse } from '@inteyvat-wiki/wiki-contracts/registry';
import { isError } from 'h3';
import { read_object } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import type { LocaleCode } from '~~/shared/i18n';
import type { Character } from '~/types/character';
import type { Character as RawCharacter } from '#server/types/raw_character';
import { create_i18n } from '#server/utils/i18n';
import { response_text } from '#server/utils/response_text';
import { character_parameter_text } from '#server/utils/character_parameters';
import { parse_settings } from '#server/utils/settings';
import { round, round_string } from '#server/utils/value';

function get_character_stats_list(val: Record<number, string>[]): Record<number, string>[] {
    for (let row of val) {
        for (let key in row) {
            if (row[key]) row[key] = round_string(row[key], 0);
        }
    }
    return val;
}
function get_character_substats_list(val: string[]): string[] {
    for (let i = 0; i < val.length; i++) {
        if (val[i]) val[i] = round_string(val[i] || '0', 1);
    }
    return val;
}

export default defineEventHandler(async (event): Promise<DisplayResponse<'character'>> => {
    const lang: LocaleCode = get_lang(event);
    const query = getQuery(event);
    const t = create_i18n(lang).global.t;
    const settings = parse_settings(query.settings);

    const name = event.context.params?.name;

    try {
        const rawdata: RawCharacter = await read_object('character', name, lang);
        let res: Character = {
            name: rawdata.name,
            icon: rawdata.icon,
            splash: rawdata.splash,
            element: rawdata.element,
            weapon: rawdata.weapon,
            star: rawdata.star,
            info: [],
            stats: {
                hp: [],
                atk: [],
                def: [],
                substats: [],
            },
            skills: [],
            talents: [],
            constellations: [],
            link_description: [],
            stories: [],
            voiceovers: [],
            images: [],
        };

        let links: Record<string, number> = {}, count = 0;
        for (let skill of rawdata.skills) {
            if (skill.id) links[`S${skill.id}`] = ++count;
        }
        for (let talent of rawdata.talents) {
            if (talent.id) links[`P${talent.id}`] = ++count;

        }
        for (let constellation of rawdata.constellations) {
            if (constellation.id) links[`T${constellation.id}`] = ++count;
        }
        for (let link_desc of rawdata.link_description) {
            if (link_desc.id) links[`N${link_desc.id}`] = ++count;
        }

        const resolve_body_parameters = character_parameter_text(rawdata);
        function parse_details(text: string, params: Record<string, number[]> | null) {
            let values: string[] = [];
            let [title, value_text] = text.split('|');

            for (let i = 0; i < 15; i++) {
                if (!value_text) continue;
                values.push(value_text.replace(/{(param\d+):([^{}]*)}/g, (match, key, format) => {
                    const series = params?.[key];
                    if (!series) throw new Error(`Missing skill parameter: ${key}`);
                    const current = series[i] ?? series[i - 1];
                    if (current !== undefined) series[i] = current;
                    // Preserve the existing NaN display for an empty series; changing
                    // that fallback is a separate data/presentation policy decision.
                    let val = Number(current);

                    if (format.includes('P')) {
                        val = val * 100;
                    }

                    if (format.includes('F')) {
                        let digit = format.match(/F([\d]+)P?/);
                        if (digit) {
                            val = round(val, parseInt(digit[1]));
                        }
                    } else {
                        val = round(val, 0);
                    }

                    return val.toString() + (format.endsWith('P') ? '%' : '');
                }));
            }

            return {
                title: title || '',
                value: values,
            };
        }
        function prepare_character_text(text: string): string {
            if (!text) return text;
            return resolve_body_parameters(text).replace(
                /{LINK#([A-Z0-9]+)}([^{}]+){\/LINK}/g,
                (_match, id, content) => {
                    return `<span class="linked_content" data-id="${links[id]}">${content}</span>`;
                }
            );
        }

        res.info = rawdata.info;

        res.stats.hp = get_character_stats_list(rawdata.stats.hp);
        res.stats.atk = get_character_stats_list(rawdata.stats.atk);
        res.stats.def = get_character_stats_list(rawdata.stats.def);
        for (let stat of rawdata.stats.substats) {
            const val = get_character_substats_list(stat.value);
            res.stats.substats.push({
                name: stat.name,
                value: val,
            });
        }

        {
            let index = 0;
            for (let skill of rawdata.skills) {
                let details: { title: string, value: string[] }[] | null = [];
                if (skill.details) {
                    for (let i = 0; i < skill.details.length; i++) {
                        details.push(parse_details(skill.details[i] || '|', skill.params));
                    }
                } else {
                    details = null;
                }

                let sub_title = null;
                ++index;
                if (index == 1) {
                    sub_title = t('skill.normal_attack');
                } else if (index == 2) {
                    sub_title = t('skill.elemental_skill');
                } else if (index == rawdata.skills.length) {
                    sub_title = t('skill.elemental_burst');
                } else {
                    sub_title = t('skill.passive_talent');
                }

                res.skills.push({
                    id: links[`S${skill.id}`] || null,
                    title: skill.title,
                    sub_title: sub_title,
                    icon: skill.icon,
                    description: skill.description,
                    details: details,
                });
            }
        }

        for (let talent of rawdata.talents) {
            let sub_title = null;
            if (talent.unlock_ascension > 0) {
                sub_title = t('talent.ascension_talent');
            } else if (talent.unlock_ascension == 0) {
                sub_title = t('talent.passive_talent');
            } else if (talent.unlock_ascension == -1) {
                sub_title = t("talent.additional_talent");
            }

            res.talents.push({
                id: links[`P${talent.id}`] || null,
                title: talent.title,
                sub_title: sub_title,
                icon: talent.icon,
                description: talent.description,
            });
        }
        {
            let index = 0;
            for (let constellation of rawdata.constellations) {
                res.constellations.push({
                    id: links[`T${constellation.id}`] || null,
                    title: constellation.title,
                    sub_title: t(`constellation.constellation${++index}`),
                    icon: constellation.icon,
                    description: constellation.description,
                })
            }
        }
        for (let link_desc of rawdata.link_description) {
            res.link_description.push({
                id: links[`N${link_desc.id}`] || 0,
                title: link_desc.title,
                description: link_desc.description,
            })
        }
        for (let story of rawdata.stories) {
            res.stories.push({
                title: story.title,
                content: story.content,
                tips: story.tips,
            })
        }
        for (let voiceover of rawdata.voiceovers) {
            if (voiceover.type === 'dialog') {
                res.voiceovers.push({
                    title: voiceover.title,
                    type: voiceover.type,
                    content: voiceover.content,
                    tips: voiceover.tips,
                })
            }
        }
        for (let image of rawdata.images) {
            res.images.push({
                title: image.title,
                image: image.image,
                description: image.description ?? null,
            })
        }

        return response_text('character', 'item', res, settings, t, prepare_character_text);

    } catch (error) {
        if (isError(error)) throw error;
        console.error(error);
        throw createError({
            statusCode: 500,
            message: 'Failed to fetch character data'
        });
    }
});
