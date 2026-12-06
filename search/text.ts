import { parseDocument } from 'htmlparser2';
import { parse_inline_links } from '@inteyvat-wiki/wiki-contracts/inline_link';
import { createError } from 'h3';
import { transform_text_fields, visit_text_fields, type TextFields } from '../utils/text_fields';

import type { FieldMatch, HitPath, WithSearchHits } from '@inteyvat-wiki/wiki-contracts/api';
import { codepoint_ranges, normalize_text } from '../../shared/search_ranges';
import { display_matches, substitute_names, TEMPLATE_NAMES, valid_slots, type Names } from './names';
import { escape_html } from '../utils/text';

import { compile_regex, regex_flag, type SearchNeedle } from './regex';
export { normalize_text };
export function search_input(value: unknown, regex=false): string {
    if (value === undefined) return '';
    if (typeof value !== 'string' || value.length > 256 || [...value].length > 128 || value.includes('\0'))
        throw createError({ statusCode: 400, message: 'Expected a single search term of at most 128 characters' });
    if(!regex && !valid_slots(value)) throw createError({statusCode:400,message:'Invalid name placeholder: use {#0}, {#1} or {#2}'});
    return value;
}
export function search_term(value:unknown,flag?:unknown):SearchNeedle {
    const regex=regex_flag(flag), raw=search_input(value,regex);
    return raw && regex ? compile_regex(raw) : normalize_text(raw);
}

const blocked = new Set(['script','style','iframe','object','embed','svg','math','template','textarea','xmp','noscript','plaintext']);
type Node = ReturnType<typeof parseDocument>['children'][number];
function visible(node: Node, depth = 0): string {
    if (depth > 64) return '';
    if (node.type === 'text') return node.data;
    if (node.type !== 'tag' || blocked.has(node.name)) return '';
    if (node.name === 'br') return '\n';
    const content = node.children.map(child => visible(child, depth + 1)).join('');
    return ['p','div','li','center'].includes(node.name) ? '\n' + content + '\n' : content;
}
export function search_plain_text(rendered:string,plain=false) {
    let text = !plain && /[<&]/.test(rendered)
        ? parseDocument(rendered, { decodeEntities: true }).children.map(node => visible(node)).join('') : rendered;
    // Dynamic inline targets have no label in this response. Do not index their IDs.
    if (!plain && text.includes('[[iw:')) text = parse_inline_links(text).map(part => typeof part === 'string' ? part : ' ').join('');
    return text;
}
export function search_segments(value: unknown, fields: TextFields, plainMap: boolean,
    visit: (text: string, path: HitPath) => void) {
    visit_text_fields(value, fields, (rendered, path, mode) => {
        const text = search_plain_text(rendered, plainMap && mode !== 'escaped');
        if (text.trim()) visit(text, path);
    });
}
/** Search the rendered template before substituting names. No display text is re-searched. */
export function with_matches<T>(value: T, fields: TextFields, needle: SearchNeedle | undefined, plainMap = false, names: Names = TEMPLATE_NAMES): WithSearchHits<T> {
    const paths: HitPath[] = [], texts: string[] = [], templates: (string | null)[] = [], matches: FieldMatch[] = [];
    if (needle) search_segments(value, fields, plainMap, (template, path) => {
        const ranges = typeof needle==='string' ? codepoint_ranges(template, needle, true) : needle.ranges(template);
        if (!ranges.length) return;
        const display = display_matches(template, ranges, names);
        paths.push(path);
        texts.push(display.text);
        templates.push(display.text === template ? null : template);
        for (const range of display.ranges) matches.push({ path, ...range });
    });
    // During an index crawl every slot is its own display name.
    let escaped: Names | undefined;
    const display = names.every((name, i) => name === TEMPLATE_NAMES[i]) ? value
        : transform_text_fields(value, fields, (text, mode) => !text.includes('{#') ? text
            : substitute_names(text, plainMap && mode !== 'escaped' ? names : (escaped ??= escaped_names(names))));
    return paths.length ? { ...display, match_paths: paths, match_texts: texts, matches,
        ...(templates.some(t => t !== null) && { match_templates: templates }) } : display as WithSearchHits<T>;
}

function escaped_names([a,b,c]: Names): Names {
    return [escape_html(a), escape_html(b), escape_html(c)];
}
