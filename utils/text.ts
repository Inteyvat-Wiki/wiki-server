import type { Settings } from "~~/shared/settings";
import { convertDarkHexToLightRGBA } from './color';

export const escape_html = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function strip_dollar_markers(text: string): string {
    let result = '';
    let index = 0;

    while (index < text.length) {
        if (text[index] !== '$') {
            result += text[index++];
            continue;
        }

        // Game control words use uppercase identifiers ($HIDDEN, $END, ...).
        // Ordinary source text such as '$t("a.b")' is neither a game marker nor an i18n ref.
        const marker = text.slice(index).match(/^\$[A-Z][A-Z0-9_]*(?![A-Za-z0-9_])/)?.[0];
        if (!marker) {
            result += text[index++];
            continue;
        }

        index += marker.length;
        if (marker !== '$END') continue;

        // $END carries one or more bracketed substitution arguments.
        while (text[index] === '[') {
            let depth = 0;
            while (index < text.length) {
                if (text[index] === '[') depth++;
                if (text[index] === ']') {
                    depth--;
                    index++;
                    if (depth === 0) break;
                    continue;
                }
                index++;
            }
        }
    }

    return result;
}

/** Consume one link at a time, leaving its display placeholders for process_text. */
export function process_character_links(text: string, targets: Readonly<Record<string, number>>) {
    return text.replace(/{LINK#([A-Z0-9]+)}((?:(?!\{\/?LINK(?:#|\})).)*){\/LINK}/gs,
        (_match, id: string, content: string) => Object.hasOwn(targets, id)
            ? `<span class="linked_content" data-id="${targets[id]}">${content}</span>` : content);
}

type TextMode = 'html' | 'plain';
export function process_text(value: string, settings: Settings, t: Function, mode?: TextMode): string;
export function process_text(value: null, settings: Settings, t: Function, mode?: TextMode): null;
export function process_text(value: string | null, settings: Settings, t: Function, mode?: TextMode): string | null;
export function process_text(value: string | null, settings: Settings, t: Function, mode: TextMode = 'html') {
    // Most list names and map labels are already display text.
    if (!value || !/^#|[$<{\r\n]|\\n/.test(value)) return value;
    let text = value.includes('$') ? strip_dollar_markers(value) : value;
    if (text.startsWith('#')) text = text.slice(1);
    text = text.replace(/\\n|\r\n?/g, '\n');
    if (mode === 'html') text = text.replace(/\n/g, '<br>');
    text = text.replace(
        /{LAYOUT_MOBILE#([^{}]*)}{LAYOUT_PC#([^{}]*)}{LAYOUT_PS#([^{}]*)}/gi,
        (_match, _mobile, pc) => pc,
    );
    text = text.replace(/{LAYOUT_(?:MOBILE|PC|PS)#([^{}]*)}/gi, (_match, content) => content);
    text = text.replace(/{NON_BREAK_SPACE}/g, ' ');
    text = text.replace(/{SPRITE_PRESET.*?}/gi, '');
    text = text.replace(
        /<color=(#[A-Fa-f0-9]{6}(?:[A-Fa-f0-9]{2})?)>(.*?)<\/color>/g,
        (_match, color, content) => {
            if (mode === 'plain') return content;
            return `<span class="colored_content" style="color:${convertDarkHexToLightRGBA(color)}">${content}</span>`;
        }
    );

    // A language can omit one traveller variant, e.g. Italian "del{F#la}{M#}".
    text = text.replace(/{M#([^{}]*)}/g, (_match, content) => { return settings.traveller == 'aether' ? content : ''; });
    text = text.replace(/{F#([^{}]*)}/g, (_match, content) => { return settings.traveller == 'lumine' ? content : ''; });
    text = text.replace(/{MATEAVATAR#SEXPRO\[INFO_MALE_PRONOUN_BOYD\|INFO_FEMALE_PRONOUN_GIRLD\]}/g,
        (_match) => { return settings.traveller == 'lumine' ? t('text.prince') : t('text.princess'); }
    );
    // ManualTextMap's first-person variant is distinct in languages such as Japanese.
    text = text.replace(/{MATEAVATAR#SEXPRO\[INFO_MALE_PRONOUN_BOYFIRST\|INFO_FEMALE_PRONOUN_GIRLFIRST\]}/g,
        () => settings.traveller === 'lumine' ? t('text.mate_first_male') : t('text.mate_first_female')
    );
    text = text.replace(/{PLAYERAVATAR#SEXPRO\[INFO_MALE_PRONOUN_HE\|INFO_FEMALE_PRONOUN_SHE\]}/g,
        (_match) => { return settings.traveller == 'lumine' ? t('text.pronoun_she') : t('text.pronoun_he'); }
    );

    text = text.replace(/{TIMEZONE}/g, (_match) => { return ''; });

    text = text.replace(
        /{RUBY#\[[DS]\]([^{}]+)}/g,
        (_match, ruby_text) => {
            if (mode === 'plain') return '';
            const annotation = ruby_text.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
            return `<span class="ruby_annotation" data-ruby="${annotation}"></span>`;
        }
    );

    text = text.replace(
        /{[^{}]+}/g,
        (_match) => {
            // Search sees these atomic slots; only the final response uses personal names.
            if (mode === 'plain' && /^\{\d+\}$/.test(_match)) return _match;
            if (_match === '{NICKNAME}') return '{#0}';
            const real_name = _match.match(/^{REALNAME\[ID\((1|2)\)(?:\|(?:HOSTONLY|SHOWHOST|DELAYHANDLE)\((?:true|false)\))*\]}$/);
            if (real_name) return '{#' + real_name[1] + '}';
            console.error(`Unprocessed placeholder: ${_match}`);
            return '';
        }
    );

    return text;
}
