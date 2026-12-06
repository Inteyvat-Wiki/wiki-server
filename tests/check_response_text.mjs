import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';
import { CONTENT_CATEGORIES } from '@inteyvat-wiki/wiki-contracts/api';

const root = fileURLToPath(new URL('../../', import.meta.url));
const jiti = createJiti(import.meta.url, { fsCache: false, alias: { '#server': root + '/server', '~~': root, '~': root + '/app' } });
const { visit_text_fields, item_text_fields, page_text_fields, map_text_fields, transform_text_fields } = await jiti.import('../utils/text_fields.ts');
const { response_text } = await jiti.import('../utils/response_text.ts');
const { process_text } = await jiti.import('../utils/text.ts');
const token = '{NICKNAME}', settings = { traveller: 'aether', traveller_name: 'A{NICKNAME} & B' };
const show = category => value => response_text(category, 'item', value, settings, key => key);
const collect = (value, fields) => {
    const pairs = []; visit_text_fields(value, fields, (text, path) => pairs.push([path.join('/'), text]));
    return pairs;
};
for (const schemas of [item_text_fields, page_text_fields])
    assert.deepEqual(Object.keys(schemas).sort(), [...CONTENT_CATEGORIES].sort());
const item = { name: token, type: token, icon: token,
    info: [{ title: token, type: 'text-list', description: [token, token] }, { title: null, description: 'unchanged' }] };
const shown = show('book')(item);
assert.equal(shown.type, token);
assert.equal(shown.icon, token);
assert.equal(shown.info[0].title, 'A{NICKNAME} &amp; B');
assert.equal(shown.info[0].description[1], shown.name);
const pm = show('misc')({message_thread:{nodes:[{text:token}]}});
assert.equal(pm.message_thread.nodes[0].text,shown.name);
assert.equal(item.info[0].title, token);
assert.equal(item.info[1], shown.info[1], 'unchanged branches need no copy');
assert.deepEqual(collect(shown, item_text_fields.book).map(([path]) => path),
    ['name', 'info/0/title', 'info/0/description/0', 'info/0/description/1', 'info/1/description']);
const group = { name: token, type: token, chapters: [{ name: token, tasks: [token] }] };
assert.deepEqual(collect(show('chapter_group')(group), item_text_fields.chapter_group), [['chapters/0/name', shown.name]]);
assert.equal(show('chapter_group')(group).name, token);
assert.deepEqual(collect([group], page_text_fields.chapter_group), []);
const caption = { id: token, type: 'boolean', title: token, subtitle: token };
const task = { narrations: { n: { conditions: ['not', caption], dialogs: { d: { role: token, speaker: token, content: token } } } },
    bubbles: { b: { source: token, parameters: [token], dialog: { content: token } } } };
assert.deepEqual(collect(show('task')(task), item_text_fields.task).map(([path]) => path), [
    'narrations/n/conditions/1/title', 'narrations/n/conditions/1/subtitle',
    'narrations/n/dialogs/d/content', 'narrations/n/dialogs/d/speaker', 'bubbles/b/dialog/content']);
const card = show('tcg')({ name: token, card_type: { name: '<b>{NICKNAME}</b>' }, tags: [{ name: token }], type: token });
assert.equal(card.card_type.name, '&lt;b&gt;{NICKNAME}&lt;/b&gt;');
assert.deepEqual(collect(card, item_text_fields.tcg), [['name', shown.name]]);
const map = { markers: [{ id: token, label: token, position: [1, 2], description: 'a\nb #2' }],
    maskConditions: [{ rules: [{ when: [caption] }] }] };
const { with_matches } = await jiti.import('../search/text.ts');
const { display_names } = await jiti.import('../search/names.ts');
const canonical = transform_text_fields(map, map_text_fields.scene, (text, mode) => process_text(text, settings, x => x, mode === 'escaped' ? 'html' : 'plain'));
const drawn = with_matches(canonical, map_text_fields.scene, undefined, true, display_names(settings, x => x));
assert.equal(drawn.markers[0].id, token);
assert.equal(drawn.markers[0].description, 'a\nb #2');
assert.equal(drawn.markers[0].label, 'A{NICKNAME} & B');
assert.equal(drawn.maskConditions[0].rules[0].when[0].title, shown.name);
console.log('Response text: registry coverage, nested fields, search paths, exclusions, single-pass rendering and plain map labels passed.');
