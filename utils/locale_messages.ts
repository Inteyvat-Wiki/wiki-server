import { createI18n } from 'vue-i18n';
import en from '../../i18n/locales/en.json';
import zh_hans from '../../i18n/locales/zh_hans.json';
import { DEFAULT_LOCALE, type LocaleCode } from '../../shared/i18n';

// Nuxt loads these same catalogues in the browser. On the server, concurrent
// requests must never switch a shared active locale.
export const locale_messages = { en, zh_hans } satisfies Record<LocaleCode, object>;
// UI help is not indexed content. Editing it must not invalidate a published search index.
export const index_locale_messages = Object.fromEntries(
    Object.entries(locale_messages).map(([lang, { uiHelp: _help, ...messages }]) => [lang, messages]),
);
function make_i18n(lang: LocaleCode) {
    return createI18n({
        legacy: false, locale: lang, fallbackLocale: false,
        messages: locale_messages,
    });
}
const instances = new Map<LocaleCode, ReturnType<typeof make_i18n>>();
export function get_i18n(lang: LocaleCode = DEFAULT_LOCALE) {
    let instance = instances.get(lang);
    if (!instance) { instance = make_i18n(lang); instances.set(lang, instance); }
    return instance;
}
