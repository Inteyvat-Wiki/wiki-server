import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const root=fileURLToPath(new URL('../../',import.meta.url));
const jiti=createJiti(import.meta.url,{fsCache:false,alias:{'~~':root}});
const {search_term,with_matches}=await jiti.import('../search/text.ts');
const {create_writer,query_index}=await jiti.import('../search/database.ts');
const re=s=>search_term(s,'1');
const on=(s,body)=>re(s).ranges(body);
assert.deepEqual(on('.','{#2}🙂'),[{start:0,end:4},{start:4,end:5}]);
assert.deepEqual(on('🙂|\\u{1f642}','a🙂🙂'),[{start:1,end:2},{start:2,end:3}]);
assert.deepEqual(on('[A-Z]{2,3}','aABcAb'),[{start:1,end:3}]);
assert.deepEqual(on('\\d+','{#1}1'),[{start:4,end:5}]);
assert.deepEqual(on(' a\\s+B ',' a\nB '),[{start:0,end:5}]);
assert.deepEqual(on('^|$','🙂'),[]);
assert.deepEqual(on('\\p{Script=Han}+','🙂深渊'),[{start:1,end:3}]);
assert.deepEqual(on('{#2}+','\ufdd2{#2}{#2}'),[{start:1,end:9}]);
for(const s of ['[','{#3}','(?=a)','(?i)abc','(.)\\1','(a{999}){999}'])
    assert.throws(()=>re(s),e=>e.statusCode===400);
assert.throws(()=>search_term('x','maybe'),e=>e.statusCode===400);
assert.deepEqual(with_matches({name:'🙂{#0}/{#0}'},{name:true},re('{#0}'),false,['月🌙光','b','c']).matches,[
    {path:['name'],start:1,end:4},{path:['name'],start:5,end:8}]);
const db=new DatabaseSync(':memory:');
try {
    const w=create_writer(db),page=w.page({lang:'en',category:'book',id:'one',name:'Test',href:'/book/one'});
    for(let i=0;i<6002;i++)w.text('en',[page],'item','one',['values',i],'word #'+i,1);
    // Together these decoys exceed the regex text budget. Each has every
    // indexed bigram in "Hu Tao", but none contains the contiguous phrase.
    const decoy='Hu, u T, Ta! '.repeat(1_600);
    for(let i=0;i<110;i++)w.text('en',[page],'item','one',['decoys',i],decoy+i,1);
    w.text('en',[page],'item','one',['note'],'🙂qXqX',1);
    w.text('en',[page],'item','one',['line'],'🙂Hu Tao / Hu Tao',1);
    w.finish('release','version');
    const search=term=>query_index(db,re(term),'en',null,1,20,0,['a','b','c']);
    assert.throws(()=>search('word'),e=>e.statusCode===422);
    assert.throws(()=>search('.'),e=>e.statusCode===422);
    const field=search('🙂(qX)+').results[0].fields[0];
    assert.deepEqual(field.ranges,[{start:0,end:5}]);
    for(const term of ['Hu Tao','\\bHu Tao\\b','\\u0048u Tao']){
        for(const category of [null,'book']){
            const result=query_index(db,re(term),'en',category,1,20,0,['a','b','c']);
            assert.equal(result.results.length,1);
            assert.deepEqual(result.results[0].fields.map(f=>[f.path,f.ranges]),[
                [['line'],[{start:1,end:7},{start:10,end:16}]],
            ]);
        }
    }
} finally {db.close();}
console.log('Regex: common syntax, Unicode offsets, atomic names, limits, exact ranges and unchanged index format passed.');
