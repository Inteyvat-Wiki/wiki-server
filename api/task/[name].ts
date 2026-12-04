import type { DisplayResponse } from '@inteyvat-wiki/wiki-contracts/registry';
import { isError } from 'h3';
import { read_object } from '#server/utils/page';
import { get_lang } from '#server/utils/lang';
import { create_i18n } from '#server/utils/i18n';
import { parse_settings } from '#server/utils/settings';
import { response_text } from '#server/utils/response_text';

export default defineEventHandler(async (event): Promise<DisplayResponse<'task'>> => {
    const id = event.context.params?.name;
    try {
        const lang = get_lang(event);
        const t = create_i18n(lang).global.t;
        const settings = parse_settings(getQuery(event).settings);
        const task = await read_object('task', id, lang);
        const value = { ...task, bubbles: task.bubbles ?? {}, narrations: task.narrations ?? {},
            steps: Object.fromEntries(Object.entries(task.steps).map(([id, step]) => [id, { ...step, fail_conditions: step.fail_conditions ?? [] }])) };
        return response_text('task', 'item', value, settings, t);
    } catch (error) {
        if (isError(error)) throw error;
        console.error(error);
        throw createError({
            statusCode: 500,
            message: 'Failed to fetch task',
        });
    }
});
