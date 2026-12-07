// Run directly: node server/tests/check_regex_plan.mjs (no on-disk index needed).
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import { RE2JS } from 're2js';

const alias = { '~~': fileURLToPath(new URL('../../', import.meta.url)) };
const jiti = createJiti(import.meta.url, { fsCache: false, alias });
const { parse_regex_pattern, regex_plan } = await jiti.import('../search/regex_plan.ts');
const { create_writer } = await jiti.import('../search/database.ts');
const grams = raw => regex_plan(raw).grams;

// Audit the small Unicode allowlist against the running Node/ICU tables.
// All its members are fixed points. None can combine backward; only the
// guarded characters may participate in a nontrivial canonical decomposition.
const starters = /^[\t-\r -~\u3400-\u4dbf\u4e00-\u9fff]$/u;
for (let cp = 0; cp <= 0x10ffff; cp++) {
    const c = String.fromCodePoint(cp), d = c.normalize('NFD');
    if (starters.test(c)) assert.equal(d, c);
    if (d === c) continue;
    const units = [...d];
    if (units.length < 2) continue;
    assert.ok(!units.slice(1).some(x => starters.test(x)), 'backward composition: ' + d);
    if (starters.test(units[0])) assert.match(units[0], /^[A-Za-z<=>]$/);
}

for (const raw of ['', '.*', '^$', 'a', 'e\u0301', 'Σ', '가', ' ', '[^龙]', '[雪\\d]',
    '(?:胡桃)?', '(?:胡桃|\\d+)', '(?:钟离|)', '(?i)wiki', '\\Q钟离\\E', '(', '长'.repeat(513)])
    assert.deepEqual(regex_plan(raw), {}, raw);
assert.equal(grams('cat'), 'b63z61');
assert.equal(grams('龙'), 'u9f99');
assert.equal(grams('胡桃'), 'b80e1z6843');
assert.equal(grams('e\u0301雪'), 'u96ea');
assert.equal(grams('\\u{96ea}'), 'u96ea');
assert.equal(regex_plan('\\bHu Tao\\b').literal, 'Hu Tao');
assert.equal(regex_plan('Hu Tao|Zhongli').literal, undefined);
assert.equal(regex_plan('abc(?:XYZ)?DEF').literal, 'abc');
assert.equal(regex_plan('abc{#0}DEF').literal, 'abc');

const slot0 = '\ufdd0', slot1 = '\ufdd1', slot2 = '\ufdd2';
// Both consumers use AST offsets, not original-source indices or code points.
for (const base of [undefined, 0xfdd9]) {
    const b = base ?? 0xfdd0, s = String.fromCodePoint(b);
    const { ast, slots } = parse_regex_pattern('🙂{#1}+{#0}' + s + '\\u{' + b.toString(16) + '}', base);
    const [, quantified, second, literal, escaped] = ast.alternatives[0].elements;
    assert.equal(ast.raw, '🙂' + String.fromCodePoint(b + 1) + '+' + s + s + '\\u{' + b.toString(16) + '}');
    assert.equal(quantified.type, 'Quantifier');
    assert.equal(quantified.element.value, b + 1);
    assert.equal(second.value, b);
    assert.deepEqual([...slots], [2, 4]);
    assert.deepEqual([...slots], [quantified.element.start, second.start]);
    assert.ok(!slots.has(literal.start) && !slots.has(escaped.start));
}
for (const raw of ['#', '雪#', '{#', '{#}', '{#3}', '{#01}', '[{#0}]', '[#]', '\\{#0\\}', '\\\\#']) {
    assert.throws(() => parse_regex_pattern(raw), SyntaxError, raw);
    assert.deepEqual(regex_plan(raw), {});
}
for (const prefix of ['\\[', '[\\]]', '[{\\x230}]', '\\\\', '\\{\\u00230\\}']) {
    const { ast, slots } = parse_regex_pattern(prefix + '{#2}');
    assert.equal(ast.raw, prefix + slot2);
    assert.deepEqual([...slots], [prefix.length]);
}
assert.throws(() => parse_regex_pattern('\\#')); // preserved, then rejected by regexpp u
const fields = new Set(['胡桃', '钟离', '胡离', '胡桃雪', '5雪', '龙', '雪', '山雪', '山龙', '山5', '草木',
    '雪龙', '风暴', '中文', 'ABC', 'deF', 'abXYdef', 'qt', '{#0}', '{#1}', '{#2}', '#0',
    '风{#0}雪', '风{#0}{#0}雪', '风雪', '风{#1}{#2}雪', '\\{#0}', 'A \t\n B', 'ΣΣ中',
    '가雪', 'e\u0301雪', '雪\u0301', '木\u3099山', '山=雪', '<\u0338', 'abc', '1', '安安安', '🙂']);
for (const core of ['cat', 'AT', 'AB', 'XYZ', 'abcDEF', 'foo', 'bar', '胡桃', '钟离', '胡桃钟离',
    'ABBC', 'ABC', 'ABBBBC', '中Σ', '中A', 'ΩΣ', '中A\u0301', '风', '雪', '=', 'A B', 'A\nB',
    '{#0}', '{#2}雪', 'a{#0}z', '中\u0301英', '山A\u0323', 'q', '#']) {
    for (const before of ['', '\u0301', 'ᄀ', 'A'])
        for (const after of ['', '\u0307', '\u0323\u0301', '\u0338', '\u0345Σ', 'ᅡ', ' \n'])
            fields.add(before + core + after);
}

// Explicit oracle sources for cases where RE2 syntax differs or a name is
// one atom. Do not use the planner's preprocessing to generate expectations.
const cases = [
    ['胡桃|钟离'], ['(?:胡桃|钟离)+'], ['(?:胡桃|\\d+)雪'], ['(?:龙|)雪'], ['[雪龙]'],
    ['山[0-9雪]'], ['山[^雪]'], ['(?:胡桃)?钟离'], ['安{2,3}'], ['A(B)?C'], ['AB+C'],
    ['AB{2,3}C'], ['AB{2}C'], ['abc(?:XYZ)?DEF'], ['(?:foo|bar)'], ['A\\s+B'],
    ['A \t\n B'], ['^ABC$'], ['cat'], ['AT'], ['中A'], ['中Σ'], ['ΩΣ'], ['中A\u0301'],
    ['e\u0301雪'], ['雪\\p{M}*'], ['가雪'], ['='], ['中\u0301英'], ['山A\u0323'],
    ['\\u{80e1}\\u6843', '胡桃'], ['山\\x3d雪', '山=雪'],
    ['{#0}', slot0], ['风{#0}+雪', '风' + slot0 + '+雪'], ['风{#0}?雪', '风' + slot0 + '?雪'],
    ['(?:{#1}{#2}|{#0})雪', '(?:' + slot1 + slot2 + '|' + slot0 + ')雪'],
    ['a{#0}z', 'a' + slot0 + 'z'], ['[{\\x230}]'], ['\\\\{#0}', '\\\\' + slot0],
    ['\\{\\x230\\}|雪'], ['\\bcat\\b'],
];
const db = new DatabaseSync(':memory:');
try {
    const writer = create_writer(db);
    const p = writer.page({ lang: 'zh_hans', category: 'task', id: '1', name: 'plan', href: '/' });
    for (const body of fields) writer.text('zh_hans', [p], 'item', '1', ['name'], body, 1);
    writer.finish('test', 'test');
    const query = db.prepare('SELECT rowid AS id FROM grams WHERE grams MATCH ?');
    const rows = db.prepare('SELECT id,body FROM segment').all().map(r => ({
        ...r, subject: r.body.replace(/\{#([012])\}/g, (_, n) => [slot0, slot1, slot2][Number(n)]),
    }));
    let matches = 0, planned = 0;
    for (const [raw, oracle = raw] of cases) {
        const re = RE2JS.compile(oracle);
        const { grams: plan, literal } = regex_plan(raw);
        if (plan) assert.match(plan, /^(?:[() ]|AND|OR|u[0-9a-f]+|b[0-9a-f]+z[0-9a-f]+)+$/);
        const candidates = plan && new Set(query.all(plan).map(r => r.id));
        if (plan) planned++;
        let witnesses = 0;
        for (const { id, body, subject } of rows) {
            if (!re.test(subject)) continue;
            witnesses++;
            assert.ok(!candidates || candidates.has(id), JSON.stringify({ raw, body, plan }));
            assert.ok(!literal || body.includes(literal), JSON.stringify({ raw, body, literal }));
        }
        assert.ok(witnesses, 'missing positive fixture: ' + raw);
        matches += witnesses;
    }
    // Check useful narrowing too: an implementation returning TRUE everywhere
    // passes the inclusion property but is not much of an index planner.
    for (const [raw, hit, miss] of [
        ['胡桃|钟离', '钟离', '胡离'], ['foo|bar', 'bar', 'ABC'], ['风{#0}+雪', '风{#0}{#0}雪', '风雪'],
        ['{#0}', '{#0}', '{#1}'], ['[雪龙]', '龙', '草木'], ['AB{2}C', 'ABBC', 'ABC'],
    ]) {
        const ids = new Set(query.all(grams(raw)).map(r => r.id));
        assert.ok(ids.has(rows.find(r => r.body === hit).id), raw);
        assert.ok(!ids.has(rows.find(r => r.body === miss).id), raw);
    }
    console.log('regex_plan: %d patterns, %d planned, %d fields, %d positive RE2 witnesses',
        cases.length, planned, rows.length, matches);
} finally { db.close(); }
