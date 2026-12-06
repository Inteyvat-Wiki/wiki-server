import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root = fileURLToPath(new URL('../../',import.meta.url));
const jiti = createJiti(import.meta.url,{fsCache:false,alias:{'~~':root}});
const { search_segments, search_term, with_matches } = await jiti.import('../search/text.ts');
const { create_writer, query_index } = await jiti.import('../search/database.ts');
const { item_text_fields, page_text_fields, map_text_fields } = await jiti.import('../utils/text_fields.ts');

const fixture = { talks:{3:{dialogs:{12:{speaker:'胡桃',content:'<b title="invisible">胡</b>桃&amp;树 [[iw:character/hutao]]<script>hidden</script>'}}}},
    type:'unindexed',steps:{1:{finish_conditions:[{title:'另一种条件'}]}} };
const fields = item_text_fields.task;
const thread = {message_thread:{nodes:[{text:'same passage {#0}'}]}};
const renderedThread = with_matches(thread, item_text_fields.misc, 'same passage', false, ['Traveler','x','y']);
assert.deepEqual(renderedThread.match_paths,[['message_thread','nodes',0,'text']]);
assert.equal(renderedThread.message_thread.nodes[0].text,'same passage Traveler');
const captionTemplate = 'caption {#0}';
const talkTitle = { talks: { 1: { title: captionTemplate } } };
const relations = { relations: [{ name: captionTemplate }] };
const textCases = [
    [talkTitle, item_text_fields.npc, [['talks','1','title']]],
    ...['serenitea','tcg','miliastra'].map(category => [
        { ...talkTitle, ...relations }, item_text_fields[category], [['relations',0,'name'],['talks','1','title']],
    ]),
    [relations, item_text_fields.misc, [['relations',0,'name']]],
    [{ character: { name: captionTemplate } }, item_text_fields.outfit, [['character','name']]],
];
for (const [document, schema, paths] of textCases) {
    const result = with_matches(document,schema,'{#0}',false,['Traveler','x','y']);
    assert.deepEqual(result.match_paths,paths);
    assert.deepEqual(result.match_texts,paths.map(() => 'caption Traveler'));
    assert.deepEqual(result.matches,paths.map(path => ({path,start:8,end:16})));
}
assert.deepEqual(with_matches(fixture,fields,'胡桃').match_paths,[
    ['talks','3','dialogs','12','content'], ['talks','3','dialogs','12','speaker'],
]);
assert.deepEqual(with_matches(fixture,fields,'条件').match_paths,[['steps','1','finish_conditions',0,'title']]);
for (const q of ['invisible','unindexed','hutao','hidden','amp;',undefined,''])
    assert.equal(with_matches(fixture,fields,q),fixture);
assert.equal(with_matches({name:'group'},page_text_fields.chapter_group,'group').match_paths,undefined);
assert.deepEqual(with_matches({label:'A<B>'},map_text_fields.scene,'a<b>',true).match_paths,[['label']]);
assert.deepEqual(with_matches({label:'A&lt;B&gt;'},map_text_fields.catalogue.items,'a<b>',true).match_paths,[['label']]);
for (const q of [['a','b'],null,'a'.repeat(129),'a\0b']) assert.throws(()=>search_term(q));
assert.equal(search_term('  A\ne\u0301  '),'a é');

for(const bad of ['{','}', '#', '#0','{#}','{#3}','{#01}','{{#0}}','{#0}x}'])assert.throws(()=>search_term(bad));
const visible=with_matches({name:'🙂e\u0301 e\u0301'}, {name:true},'é');
assert.deepEqual(visible.matches,[{path:['name'],start:1,end:3},{path:['name'],start:4,end:6}]);
const db = new DatabaseSync(':memory:');
try {
    const writer = create_writer(db);
    const page = (id, lang='zh_hans')=>writer.page({lang,category:'task',id,name:id,href:'/travel-log/task/'+id});
    const a=page('one'), b=page('two'), en=page('third','en');
    search_segments(thread,item_text_fields.misc,false,(text,path)=>writer.text('zh_hans',[a],'item','thread',path,text,1));
    for (const [index, [document, schema]] of textCases.entries())
        search_segments(document,schema,false,(text,path)=>writer.text('zh_hans',[a],'item',`caption-${index}`,path,text,1));
    for(const variant of [1,2]) search_segments(fixture,fields,false,(text,path)=>
        writer.text('zh_hans',[a,b],'item','member',path,text,variant));
    writer.text('zh_hans',[a],'item','member',['description'],'abXbc 中文 🙂 中 AbA 100%_*',1);
    writer.text('zh_hans',[a],'item','member',['chapter'],'e\u0301',2);
    writer.text('en',[en],'item','third',['name'],'Hu Tao',1);
    writer.text('zh_hans',[b],'item','names',['name'],'🙂风🙂/{#0}/{#0}：{#1}{#2}',1);
    const put=(path,text,variant)=>writer.text('zh_hans',[b],'item','branch',path,text,variant);
    put(['shared'],'xy xy',1);put(['shared'],'before xy',2);
    put(['left'],'xy',1);put(['right'],'xy xy',2);
    writer.finish('release','version');
    const search=(q,v=3,limit=20,offset=0,lang='zh_hans',cat=null)=>query_index(db,q,lang,cat,v,limit,offset,['风🙂','阿帽','小家伙']);
    const diffs=(limit,offset)=>query_index(db,'xy','zh_hans',null,2,limit,offset,['a','b','c'],true);
    assert.deepEqual(search('same passage').results[0].fields.map(f=>f.path),[['message_thread','nodes',0,'text']]);
    assert.deepEqual(search('caption').results[0].fields.map(f=>f.path),textCases.flatMap(([, , paths]) => paths));
    assert.equal(search('xy',1).results[0].fields.length,2);
    assert.equal(search('xy',2).results[0].fields.length,2);
    assert.deepEqual(diffs(1,0).results[0].fields.map(f=>[f.path,f.variants,f.ranges.length]),[[['right'],2,2],[['left'],1,1]]);
    assert.equal(diffs(1,0).hasMore,false);assert.deepEqual(diffs(1,1).results,[]);
    const hit=search('胡桃');
    assert.equal(hit.results.length,2);
    assert.deepEqual(hit.results.map(r=>r.fields.length),[2,2]);
    assert.equal(hit.results[0].fields[0].variants,3);
    assert.deepEqual(hit.results[0].fields[0].path,['talks','3','dialogs','12','content']);
    assert.equal(search('胡',1,1).hasMore,true);
    assert.equal(search('胡',1,1,1).results[0].pageId,'two');
    assert.equal(search('🙂').results.length,2);
    for (const q of ['文','aba','%_*']) assert.equal(search(q).results.length,1);
    for (const q of ['abc','abab','" OR *']) assert.equal(search(q).results.length,0);
    assert.equal(search('文',2).results.length,0);
    assert.equal(search('é',2).results.length,1);
    assert.equal(search('é',1).results.length,0);
    assert.equal(search('胡',3,20,0,'zh_hans','map').results.length,0);
    assert.equal(search('HU TAO',3,20,0,'en').results.length,1);
    assert.equal(search('HU TAO').results.length,0);
    const named=search('{#0}').results.find(row => row.pageId === 'two').fields[0];
    assert.equal(named.text,'🙂风🙂/风🙂/风🙂：阿帽小家伙');
    assert.deepEqual(named.ranges,[{start:4,end:6},{start:7,end:9}]);
    assert.equal(search('0').results.length,1); // the literal 100%, not a digit inside a slot
    assert.deepEqual(search('{#1}{#2}').results[0].fields[0].ranges,[{start:10,end:15}]);
} finally { db.close(); }
console.log('Search: declared paths, literal display text, Unicode substring verification, grouped pages, language and traveller filters passed.');
