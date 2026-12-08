import { createI18n } from 'vue-i18n';
import de from '../../i18n/locales/de.json';
import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import fr from '../../i18n/locales/fr.json';
import id from '../../i18n/locales/id.json';
import it from '../../i18n/locales/it.json';
import ja from '../../i18n/locales/ja.json';
import ko from '../../i18n/locales/ko.json';
import pt from '../../i18n/locales/pt.json';
import ru from '../../i18n/locales/ru.json';
import th from '../../i18n/locales/th.json';
import tr from '../../i18n/locales/tr.json';
import vi from '../../i18n/locales/vi.json';
import zh_hans from '../../i18n/locales/zh_hans.json';
import zh_hant from '../../i18n/locales/zh_hant.json';
import { catalogue_codes, DEFAULT_LOCALE, PUBLISHED_LANGUAGE_CODES, type LocaleCode } from '../../shared/i18n';

type Catalogue = { [key: string]: string | Catalogue };
const sources = {
    de, en, es, fr, id, it, ja, ko, pt, ru, th, tr, vi, zh_hans, zh_hant,
} satisfies Record<LocaleCode, Catalogue>;

function merge(base: Catalogue, local: Catalogue): Catalogue {
    const messages = { ...base };
    for (const [key, value] of Object.entries(local)) {
        const previous = messages[key];
        messages[key] = typeof previous === 'object' && typeof value === 'object' ? merge(previous, value) : value;
    }
    return messages;
}

// Same ordered overlay as Nuxt. Only Wiki messages are merged; data readers
// always use the requested locale shard.
export const locale_messages = Object.fromEntries(PUBLISHED_LANGUAGE_CODES.map(lang => [
    lang, catalogue_codes(lang).reduce<Catalogue>((messages, code) => merge(messages, sources[code]), {}),
])) as Record<LocaleCode, Catalogue>;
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
// Concurrent requests never switch a shared active locale.
const instances = new Map<LocaleCode, ReturnType<typeof make_i18n>>();
export function get_i18n(lang: LocaleCode = DEFAULT_LOCALE) {
    let instance = instances.get(lang);
    if (!instance) { instance = make_i18n(lang); instances.set(lang, instance); }
    return instance;
}
