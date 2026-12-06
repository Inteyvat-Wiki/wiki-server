import type { LocalizedDocument } from '@inteyvat-wiki/wiki-contracts/export';

// These references point to fixed source skill rows, not a user-selected level.
// Snapshot their values before the skill-detail formatter fills missing display levels.
export function character_parameter_text(character: Pick<LocalizedDocument<'character'>, 'skills' | 'talents'>) {
    const parameters = new Map<number, Record<string, number>>();
    for (const skill of character.skills) {
        if (!skill.sub_ids || !skill.params) continue;
        for (const [index, id] of skill.sub_ids.entries()) {
            const values: Record<string, number> = {};
            for (const [key, series] of Object.entries(skill.params)) {
                const value = series[index];
                if (value !== undefined) values[key] = value;
            }
            parameters.set(id, values);
        }
    }
    for (const talent of character.talents) parameters.set(talent.id, talent.params || {});
    return (text: string): string => text.replace(/\{PARAM#[^{}]*\}/g, token => {
        const match = /^\{PARAM#P(\d+)\|(\d+)S(\d+)(?::(I))?\}$/.exec(token);
        if (!match) throw new Error(`Unsupported character parameter: ${token}`);
        const [, id, index, scale, format] = match;
        const value = parameters.get(Number(id))?.[`param${index}`];
        if (value === undefined || !Number.isFinite(value)) throw new Error(`Missing character parameter: ${token}`);
        const scaled = value * Number(scale);
        if (!Number.isFinite(scaled)) throw new Error(`Invalid character parameter: ${token}`);
        return String(format === 'I' ? Math.round(scaled) : scaled);
    });
}
