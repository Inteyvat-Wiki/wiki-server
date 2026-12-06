import type { ContentCategory, ContentPage, DisplayResponse } from '@inteyvat-wiki/wiki-contracts/api';
import type { MapCataloguePageDisplayResponse, MapSceneDisplayResponse, MapSceneIndexDisplayResponse } from '@inteyvat-wiki/wiki-contracts/api';

// Arrays are transparent; '*' enumerates a record's values, never its keys.
// All declared fields are searchable on detail responses. 'escaped' only
// specifies how to interpret map text already HTML-escaped by the export.
type Leaf = true | 'escaped';
export type TextFields = { readonly [key: string]: Leaf | TextFields };
type Elements<T> = T extends readonly (infer U)[] ? Elements<U> : T;
type Objects<T> = Extract<Elements<T>, object>;
type Keys<T> = T extends unknown ? keyof T : never;
type UnionProperty<T, K> = T extends unknown ? (K extends keyof T ? T[K] : never) : never;
// A selector can mention fields from different variants (e.g. areas OR dungeons).
type FieldsOf<T> = (Extract<Elements<T>, string> extends never ? never : Leaf)
    | ([Objects<T>] extends [never] ? never : { [K in Keys<Objects<T>>]?: FieldsOf<UnionProperty<Objects<T>, K>> });

const name = { name: true } as const;
const described = { ...name, description: true } as const;
const caption = { title: true, subtitle: true } as const;
const section = { title: true, text: true } as const;
const info = { title: true, description: true } as const;
const commonItem = { ...name, info } as const;
const operation = { conditions: caption, items: name, choices: name } as const;
const next = { conditions: caption } as const;
const dialog = { content: true, speaker: true, speaker_subtitle: true, next_dialogs: next, operations: operation } as const;
const talk = { objects: true, conditions: caption, initial_dialogs: next, operations: operation, dialogs: { '*': dialog } } as const;
const titledTalks = { '*': { ...talk, title: true } } as const;
const document = { ...described, sections: section, relations: name } as const;
const archive = { ...document, talks: titledTalks } as const;
const outfit = { ...described, character: name } as const;
const story = { title: true, content: true, tips: true } as const;
const piece = { ...described, story: true } as const;
const taskPage = { ...described, chapter: true } as const;

// These schemas describe the API RESPONSE (after projecting numeric stats, template
// parameters and IDs). No implicit field-name matching; new metadata stays out.
export const item_text_fields = {
    character: { ...name, info, stats: { substats: name }, skills: { ...info, details: { title: true } },
        talents: info, constellations: info, link_description: info, stories: story, voiceovers: story, images: info },
    weapon: { ...described, stats: { substats_name: true }, effect: described, story: true, refine_material: described },
    artifact: { ...name, effect: { '1-piece': true, '2-piece': true, '3-piece': true, '4-piece': true, '5-piece': true }, flower: piece, plume: piece, sands: piece, goblet: piece, circlet: piece },
    material: commonItem, book: commonItem, living_being: commonItem, quest_item: commonItem,
    readable: { ...name, content: true }, geography: { ...described, tabs: described },
    chapter_group: { chapters: name }, // The editorial group name is never searched or substituted.
    task: { ...taskPage, unlock_description: true, operations: operation, talks: { '*': talk },
        steps: { '*': { description: true, operations: operation, finish_conditions: caption, fail_conditions: caption } },
        narrations: { '*': { conditions: caption, dialogs: { '*': dialog } } },
        bubbles: { '*': { conditions: caption, dialog } } },
    npc: { ...name, title: true, talks: titledTalks },
    serenitea: archive, tcg: archive, miliastra: archive,
    misc: { ...document, message_thread: { nodes: { text: true, speaker: true, location: true } },
        loading_situations: { areas: name, dungeons: name } },
    outfit: { ...outfit, story: true, sources: true },
} as const satisfies { [K in ContentCategory]: FieldsOf<DisplayResponse<K>> };

export const page_text_fields = {
    character: name, weapon: name, artifact: name, material: name, book: { ...name, set: true },
    living_being: name, quest_item: name, geography: name, readable: name, npc: name,
    task: taskPage, chapter_group: {}, serenitea: described, tcg: described, miliastra: described,
    misc: described, outfit,
} as const satisfies { [K in ContentCategory]: FieldsOf<ContentPage<K>> };

const label = { label: true } as const;
const labelled = { ...label, description: true } as const;
const mapCaption = { title: 'escaped', subtitle: 'escaped' } as const;
export const map_text_fields = {
    catalogue: { items: { label: 'escaped', description: 'escaped', texts: { label: 'escaped', text: 'escaped' } } },
    index: { scenes: label },
    scene: { ...label, markers: { ...labelled, labelVariants: label }, regions: labelled, areas: { ...labelled, labelVariants: label }, overlays: label,
        layers: { ...label, groupLabel: true, labelVariants: label },
        states: { ...labelled, options: labelled, taskCondition: mapCaption },
        maskGroups: label, maskConditions: { ...label, rules: { ...label, effect: true, when: mapCaption } } },
} as const satisfies { catalogue: FieldsOf<MapCataloguePageDisplayResponse>; index: FieldsOf<MapSceneIndexDisplayResponse>; scene: FieldsOf<MapSceneDisplayResponse> };

type Path = readonly (string | number)[];
type Visitor = (text: string, path: Path | undefined, mode: Leaf) => string | void;

// Shared, copy-on-write traversal. Visiting a rendered response for search uses
// exactly the same paths as rendering and never parses/substitutes its text again.
function walk(value: unknown, fields: TextFields | Leaf, visit: Visitor, path?: Path): unknown {
    if (typeof value === 'string') return typeof fields === 'object' ? value : visit(value, path, fields) ?? value;
    if (Array.isArray(value)) {
        let result = value;
        for (let i = 0; i < value.length; i++) {
            const changed = walk(value[i], fields, visit, path && [...path, i]);
            if (changed !== value[i]) { if (result === value) result = value.slice(); result[i] = changed; }
        }
        return result;
    }
    if (!value || typeof value !== 'object' || typeof fields !== 'object') return value;
    const source = value as Record<string, unknown>;
    let result = source;
    const wildcard = fields['*'];
    for (const key of wildcard ? Object.keys(source) : Object.keys(fields)) {
        if (!Object.hasOwn(source, key)) continue;
        const changed = walk(source[key], wildcard ?? fields[key]!, visit, path && [...path, key]);
        if (changed !== source[key]) { if (result === source) result = { ...source }; result[key] = changed; }
    }
    return result;
}
export function transform_text_fields<T>(value: T, fields: TextFields, render: (value: string, mode: Leaf) => string): T {
    return walk(value, fields, (text, _path, mode) => render(text, mode)) as T;
}
export function visit_text_fields(value: unknown, fields: TextFields, visit: (text: string, path: Path, mode: Leaf) => void): void {
    walk(value, fields, (text, path, mode) => { visit(text, path!, mode); }, []);
}
