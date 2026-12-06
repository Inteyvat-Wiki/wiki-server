import { readFile } from 'fs/promises'
import { get_wiki_data_root, resolve_data_path } from './data_root'
import type { LocaleCode } from '~~/shared/i18n'
import { localize_export } from './export_i18n'

// Maps use a separate protocol; keep its index typed without changing map handlers.
export function read_common(file: 'maps'): Promise<Record<string, string[]>>;
export function read_common(file: string): Promise<unknown>;
export async function read_common(file: string): Promise<unknown> {
    const path = resolve_data_path(get_wiki_data_root(), 'common', `${file}.json`)
    const value = await read_json(path);
    if (file === 'maps' && (!value || typeof value !== 'object' || Array.isArray(value)
        || !Object.values(value).every(ids => Array.isArray(ids) && ids.every(id => typeof id === 'string')))) {
        throw new Error('Invalid map index: ' + path);
    }
    return value;
}

export async function read_lang(file: string, lang: LocaleCode): Promise<unknown> {
    const path = resolve_data_path(get_wiki_data_root(), lang, `${file}.json`)
    return localize_export(await read_json(path), lang);
}

export async function read_optional_common(file: string): Promise<unknown> {
    try { return await read_common(file); }
    catch (error) {
        if ((error as NodeJS.ErrnoException | null)?.code === 'ENOENT') return undefined;
        throw error;
    }
}

async function read_json(path: string): Promise<unknown> {
    try {
        return JSON.parse(await readFile(path, 'utf-8'));
    } catch (cause) {
        throw Object.assign(new Error(`Failed to read file: ${path}`, { cause }),
            { code: (cause as NodeJS.ErrnoException | null)?.code });
    }
}
