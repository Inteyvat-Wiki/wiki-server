import assert from 'node:assert/strict';
import { createJiti } from 'jiti';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const jiti = createJiti(import.meta.url, { fsCache: false, alias: { '#server': `${root}/server`, '~': `${root}/app`, '~~': root } });
const { process_text } = await jiti.import('../utils/text.ts');
const { create_archive_text_processor } = await jiti.import('../utils/archive_text.ts');
const { convertDarkHexToLightRGBA } = await jiti.import('../utils/color.ts');
const settings = { traveller: 'aether', traveller_name: '', wanderer_name: '', littleone_name: '' };
const translate = key => key;
for (const newline of ['\\n', '\r\n', '\r', '\n']) {
    assert.equal(process_text('A' + newline + 'B', settings, translate), 'A<br>B');
    assert.equal(process_text('A' + newline + 'B', settings, translate, 'plain'), 'A\nB');
}
assert.equal(process_text('A/nB', settings, translate), 'A/nB');
assert.equal(process_text('literal $t("exported.book.collection") / $Test', settings, translate),
    'literal $t("exported.book.collection") / $Test');
assert.equal(process_text('$HIDDEN$UNRELEASED原文$END[x[y]][z]!', settings, translate), '原文!');
for (const hex of ['#FFCC33', '#112233', '#FFFFFF', '#000000']) {
    const color = convertDarkHexToLightRGBA(hex);
    assert.match(color, /^rgba\(\d+, \d+, \d+, 1\.00\)$/);
    assert.equal(color, convertDarkHexToLightRGBA(`${hex}FF`));
    const expected = `<span class="colored_content" style="color:${color}">text</span>`;
    assert.equal(process_text(`<color=${hex}>text</color>`, settings, translate), expected);
    assert.equal(create_archive_text_processor(settings, translate)(`<color=${hex}>text</color>`), expected);
}
assert.match(convertDarkHexToLightRGBA('#FFCC3380'), /, 0\.50\)$/);
assert.equal(convertDarkHexToLightRGBA('#1234567'), '#1234567');
const name = '<img src=x onerror="alert(1)"> & #1 {F#literal}';
const escaped = '&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; #1 {F#literal}';
const named = { ...settings, traveller_name: name, wanderer_name: name, littleone_name: name };
const { response_text } = await jiti.import('../utils/response_text.ts');
const tokens = ['{NICKNAME}', '{REALNAME[ID(1)]}', '{REALNAME[ID(2)|HOSTONLY(true)|DELAYHANDLE(false)]}'];
for (const [i, token] of tokens.entries()) {
    assert.equal(process_text(token, named, translate), '{#'+i+'}');
    assert.equal(create_archive_text_processor(named, translate)(token), '{#'+i+'}');
    for (const category of ['book','misc']) {
        assert.equal(response_text(category, 'item', {name:token}, named, translate).name, escaped);
        assert.equal(response_text(category, 'item', {name:token}, settings, () => name).name, escaped);
    }
}
assert.equal(process_text('A {M#brother}{F#sister}\n{NICKNAME}', named, translate), 'A brother<br>{#0}');
const lumine = { ...settings, traveller: 'lumine' };
assert.equal(process_text('del{F#la}{M#}', settings, translate), 'del');
assert.equal(process_text('del{F#la}{M#}', lumine, translate), 'della');
assert.equal(process_text('A{M#o}{F#}B', lumine, translate, 'plain'), 'AB');
const { get_i18n } = await jiti.import('../utils/locale_messages.ts');
const { localize_export } = await jiti.import('../utils/export_i18n.ts');
const { t } = get_i18n('en').global;
const wire = (key, params) => localize_export({ $t: 'exported.' + key, ...(params && { params }) }, 'en');
const mateName = wire('ingame.mate_name');
assert.equal(mateName, '{M#Lumine}{F#Aether}');
const mateTitle = '{MATEAVATAR#SEXPRO[INFO_MALE_PRONOUN_BOYD|INFO_FEMALE_PRONOUN_GIRLD]}';
assert.equal(process_text(mateTitle, settings, t), 'Princess');
assert.equal(process_text(mateTitle, { ...settings, traveller: 'lumine' }, t), 'Prince');
const japanese = get_i18n('ja').global.t;
const mateSelf = '{MATEAVATAR#SEXPRO[INFO_MALE_PRONOUN_BOYFIRST|INFO_FEMALE_PRONOUN_GIRLFIRST]}';
assert.equal(process_text(mateSelf, settings, japanese), '私');
assert.equal(process_text(mateSelf, lumine, japanese), '俺');
assert.equal(process_text(mateTitle, lumine, japanese), '王子');
assert.equal(process_text(mateName, settings, t), 'Lumine');
assert.equal(process_text(mateName, { ...settings, traveller: 'lumine' }, t), 'Aether');
const asHtml = create_archive_text_processor(settings, t);
assert.equal(asHtml(wire('ingame.chapter_name.witchs_homework')), 'Witch&apos;s Homework');
assert.equal(asHtml(wire('map.unnamed.scene', { id: "<O'Neil & Co>" })),
    'Unnamed scene &lt;O&apos;Neil &amp; Co&gt;', 'translation is plain text and the HTML renderer escapes it once');
assert.equal(process_text(null, settings, translate), null);
console.log('Text rendering: six/eight-digit colors and literal escaped personal names passed');
