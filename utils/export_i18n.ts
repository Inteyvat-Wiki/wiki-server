import { mapExportMessages, type ExportMessage } from '@inteyvat-wiki/wiki-contracts/export';
import type { LocaleCode } from '../../shared/i18n';
import { get_i18n, locale_messages } from './locale_messages';

// These are data-protocol names, not a general-purpose path into the UI catalogue.
const fields: Record<string, string> = {
    'book.collection': 'book.collection',
    'book.description': 'common.description',
    'character.constellation': 'character.constellation',
    'character.description': 'common.description',
    'living-being.description': 'common.description',
    'living-being.type': 'common.type',
    'material.base_food': 'material.base_food',
    'material.belong_character': 'material.specialty_character',
    'material.description': 'common.description',
    'material.type': 'common.type',
    'quest_item.description': 'common.description',
    'quest_item.related_tasks': 'quest_item.related_tasks',
    'task_condition.character': 'common.character',
    'task_condition.city': 'common.region',
    'task_condition.weapon': 'common.weapon',
    'ingame.mate_name': 'ingame.mate_name',
};
const groups = ['ingame.chapter_name', 'task_condition', 'map.condition', 'map.effect', 'map.event',
    'map.issues', 'map.layer', 'map.mask', 'map.state', 'map.unnamed'];

function translator(locale: LocaleCode) {
    const keys = new Map<string, { path: string; params: string[] }>();
    const resource = locale_messages[locale];
    function lookup(path: string): unknown {
        let node: unknown = resource;
        for (const part of path.split('.')) {
            if (!node || typeof node !== 'object' || !Object.hasOwn(node, part))
                throw new Error(`Missing translation: ${locale}:${path}`);
            node = (node as Record<string, unknown>)[part];
        }
        return node;
    }
    function register(key: string, path: string, value: unknown) {
        if (typeof value === 'string') {
            keys.set('exported.' + key, { path, params: [...new Set(Array.from(
                value.matchAll(/\{([a-zA-Z_]\w*)\}/g), match => match[1]!))] });
        } else if (value && typeof value === 'object') {
            for (const [child, entry] of Object.entries(value))
                register(key + '.' + child, path + '.' + child, entry);
        }
    }
    for (const [key, path] of Object.entries(fields)) register(key, path, lookup(path));
    for (const group of groups) register(group, group, lookup(group));
    const { t } = get_i18n(locale).global;
    return (ref: ExportMessage): string => {
        const label = keys.get(ref.$t);
        if (!label) throw new Error(`Unknown exported message: ${locale}:${ref.$t}`);
        const params = ref.params ?? {};
        if (Object.keys(params).length !== label.params.length || !label.params.every(key => Object.hasOwn(params, key)))
            throw new Error(`Invalid parameters for exported message: ${ref.$t}`);
        return t(label.path, params);
    };
}
const translators = new Map<LocaleCode, ReturnType<typeof translator>>();

/** Resolve whole JSON values only. Raw strings (including literal '$t(...)') never enter i18n. */
export function localize_export(value: unknown, locale: LocaleCode): unknown {
    return mapExportMessages(value, ref => {
        let translate = translators.get(locale);
        if (!translate) { translate = translator(locale); translators.set(locale, translate); }
        return translate(ref);
    });
}
