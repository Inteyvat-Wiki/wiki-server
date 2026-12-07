import { RegExpParser, type AST } from '@eslint-community/regexpp';

// A plan is a necessary condition for a match, never a replacement for RE2.
// undefined means TRUE (scan): it is neutral in AND, absorbing in OR.
type Plan = string | undefined;
const parser = new RegExpParser({ ecmaVersion: 2024 });
const slotBase = 0xfdd0;

function combine(op: 'AND' | 'OR', parts: Plan[]): Plan {
    if (op === 'OR' && parts.includes(undefined)) return undefined;
    const terms = [...new Set(parts.filter((p): p is string => p !== undefined))];
    if (terms.length <= 1) return terms[0];
    const expr = '(' + terms.join(' ' + op + ' ') + ')';
    return expr.length <= 1024 ? expr : undefined;
}

/** Parse once using the engine's slot alphabet. slots contains UTF-16 offsets
 * in ast.raw (the encoded pattern), directly comparable to Character.start.
 * Other regex syntax/escapes are passed unchanged to regexpp in Unicode mode.
 * Throws on invalid syntax; RE2-specific validation belongs to the caller. */
export function parse_regex_pattern(source: string, base = slotBase): { ast: AST.Pattern; slots: Set<number> } {
    let encoded = '', inClass = false;
    const slots = new Set<number>();
    for (let i = 0; i < source.length; i++) {
        const c = source[i]!;
        if (c === '\\') {
            encoded += source.slice(i, i + 2);
            i++;
            continue;
        }
        if (!inClass && c === '{' && source[i + 1] === '#') {
            const digit = source.charCodeAt(i + 2) - 48;
            if (!(digit >= 0 && digit <= 2 && source[i + 3] === '}')) throw new SyntaxError('Invalid name slot');
            slots.add(encoded.length);
            encoded += String.fromCodePoint(base + digit);
            i += 3;
            continue;
        }
        if (c === '#') throw new SyntaxError('Unexpected # outside a name slot');
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        encoded += c;
    }
    return { ast: parser.parsePattern(encoded, 0, encoded.length, { unicode: true }), slots };
}

// These are NFC starters, unchanged by NFC and never the second half of a
// canonical composition. Basic/Ext-A Han, digits and most ASCII punctuation
// also never compose forward. Latin letters and <=> need a known next starter:
// regex /cat/ matches "cat\u0307", but the field indexes "caṫ", not "cat".
const graphic = /^[!-~\u3400-\u4dbf\u4e00-\u9fff]$/u;
const needsGuard = /^[a-zA-Z<=>]$/u;

function literalPlan(raw: string): Plan {
    const chars = Array.from(raw.replace(/[\t-\r ]+/g, ' '));
    const tokens = new Set<string>();
    let last = '', single = false;
    function cut() {
        if (single) tokens.add('u' + last);
        last = '';
        single = false;
    }
    for (let i = 0; i < chars.length; i++) {
        const c = chars[i]!, next = chars[i + 1] ?? '';
        // Only an interior space survives whole-field trim for sure. Never
        // join across an ignored character (marks, sigma, Hangul Jamo, etc.).
        const safe = c === ' ' ? graphic.test(chars[i - 1] ?? '') && graphic.test(next)
            : graphic.test(c) && (!needsGuard.test(c) || next === ' ' || graphic.test(next));
        if (!safe) { cut(); continue; }
        const hex = c.toLowerCase().codePointAt(0)!.toString(16);
        if (last) tokens.add('b' + last + 'z' + hex);
        single = !last;
        last = hex;
    }
    cut();
    return combine('AND', [...tokens]);
}

function classPlan(node: AST.CharacterClass): Plan {
    // Enumerate only small positive literal classes. \D, Unicode properties,
    // negation or a single unprovable alternative make this class unrestricted.
    if (node.negate) return undefined;
    const parts: Plan[] = [];
    for (const item of node.elements) {
        if (item.type !== 'Character' && item.type !== 'CharacterClassRange') return undefined;
        const lo = item.type === 'Character' ? item.value : item.min.value;
        const hi = item.type === 'Character' ? lo : item.max.value;
        if (parts.length + hi - lo + 1 > 16) return undefined;
        for (let cp = lo; cp <= hi; cp++) parts.push(literalPlan(String.fromCodePoint(cp)));
    }
    return combine('OR', parts);
}

function alternatives(branches: AST.Alternative[], slots: Set<number>, depth: number): Plan {
    if (depth > 24) return undefined;
    return combine('OR', branches.map(({ elements }) => {
        const parts: Plan[] = [];
        let run = '';
        function flush() {
            if (run) parts.push(literalPlan(run));
            run = '';
        }
        for (const element of elements) {
            const q = element.type === 'Quantifier' ? element : undefined;
            if (q?.min === 0) { flush(); continue; }
            const atom = q?.element ?? element;
            if (atom.type === 'Character') {
                const s = slots.has(atom.start) ? '{#' + (atom.value - slotBase) + '}' : String.fromCodePoint(atom.value);
                const copies = Math.min(q?.min ?? 1, 2);
                run += s.repeat(copies);
                // A mandatory prefix is adjacent to the *preceding* run. Its
                // end is not adjacent to the suffix if extra copies may occur.
                if (q && q.max !== copies) flush();
            } else {
                flush();
                if (atom.type === 'Group' || atom.type === 'CapturingGroup')
                    parts.push(alternatives(atom.alternatives, slots, depth + 1));
                else if (atom.type === 'CharacterClass') parts.push(classPlan(atom));
                // Dot, assertions, sets and unknown atoms contribute no grams.
            }
        }
        flush();
        return combine('AND', parts);
    }));
}

/** A cheap second filter on the original text, not on the NFC/case-folded index. */
function required_literal(ast: AST.Pattern, slots: Set<number>): string | undefined {
    // Keep this deliberately conservative: no alternatives, quantifiers, classes
    // or joins across assertions/slots. Only plain ASCII runs, which a name
    // slot (encoded as one non-ASCII character) cannot introduce into a match.
    if (ast.alternatives.length !== 1) return;
    let longest = '', run = '';
    for (const atom of ast.alternatives[0]!.elements) {
        if (atom.type === 'Character' && !slots.has(atom.start) && atom.value >= 32 && atom.value <= 126) {
            run += String.fromCodePoint(atom.value);
            if (run.length > longest.length) longest = run;
        } else run = '';
    }
    return longest.length >= 3 ? longest : undefined;
}

export function regex_plan(pattern: string): { grams?: string; literal?: string } {
    if (pattern.length > 512) return {};
    try {
        const { ast, slots } = parse_regex_pattern(pattern);
        const grams = alternatives(ast.alternatives, slots, 0);
        // Only inspect body after FTS narrows the scan; there is no body index.
        return grams ? { grams, literal: required_literal(ast, slots) } : {};
    } catch {
        // Validation is the engine's job. Unsupported syntax must not narrow a scan.
        return {};
    }
}
