import { INLINE_LINK_FOLDERS, is_inline_link_category, is_inline_link_id } from '@inteyvat-wiki/wiki-contracts/inline_link';
import type { InlineLinkInfo } from '@inteyvat-wiki/wiki-contracts/inline_link';
import { read_pages } from '#server/utils/page';
import { get_wiki_data_release } from '#server/utils/data_root';
import { get_lang } from '#server/utils/lang';
import { create_i18n } from '#server/utils/i18n';
import { response_text } from '#server/utils/response_text';
import { parse_settings } from '#server/utils/settings';
import type { PageDataTrait } from '@inteyvat-wiki/wiki-contracts/common';

type Summaries = Map<string, Promise<Map<string, PageDataTrait>>>;
let cached: { release: string; folders: Summaries } | undefined;

export default defineEventHandler(async (event): Promise<InlineLinkInfo> => {
    const category = event.context.params?.category || '';
    const id = event.context.params?.name || '';
    if (!is_inline_link_category(category) || !is_inline_link_id(id)) {
        throw createError({ statusCode: 400, message: 'Invalid inline link' });
    }
    const folder = INLINE_LINK_FOLDERS[category];
    const lang = get_lang(event);
    const release = get_wiki_data_release(); // pinned to the same request as read_pages
    let page: PageDataTrait | undefined;
    if (release === 'legacy') {
        // Local exports can change in place without a release ID.
        page = (await read_pages(folder, lang)).find(row => row.id === id);
    } else {
        if (cached?.release !== release) cached = { release, folders: new Map() };
        const summaries = cached.folders, key = `${lang}/${folder}`;
        let loading = summaries.get(key);
        if (!loading) {
            loading = read_pages(folder, lang)
                .then(pages => new Map(pages.map(row => [row.id, row])))
                .catch(error => { summaries.delete(key); throw error; });
            summaries.set(key, loading);
        }
        page = (await loading).get(id);
    }
    if (!page) throw createError({ statusCode: 404, message: 'Inline link target not found' });
    const t = create_i18n(lang).global.t;
    const settings = parse_settings(getQuery(event).settings);
    const name = page.name || (category === 'task' ? t('travel-log.hidden_task') : id);
    const summary = { name, ...(page.icon ? { icon: page.icon } : {}) };
    return page.name ? response_text(folder, 'page', summary, settings, t) : summary;
});
