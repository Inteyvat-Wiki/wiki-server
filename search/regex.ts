import { visitRegExpAST } from '@eslint-community/regexpp';
import { parse_regex_pattern } from './regex_plan';
import { RE2JS } from 're2js';
import { createError } from 'h3';
import type { SearchRange } from '@inteyvat-wiki/wiki-contracts/api';

const invalid=()=>createError({statusCode:400,statusMessage:'Invalid or unsupported regular expression'});
export const regex_budget_error=()=>createError({statusCode:422,statusMessage:'Regular expression is too broad; narrow your search'});
export function regex_flag(v:unknown):boolean {
    if(v===undefined || v==='0')return false;
    if(v==='1')return true;
    throw createError({statusCode:400,statusMessage:'Expected regex=0 or regex=1'});
}
// An explicit slot and a wildcard both consume the whole name; digits inside its spelling are not searchable.
function compile(source:string,base:number){
    const {ast,slots}=parse_regex_pattern(source,base);
    let pattern=ast.raw;
    const edits:{start:number;end:number;text:string}[]=[];
    // Bound expansion before compiling counted repetitions, including nested counts.
    let factor=1,cost=0;
    visitRegExpAST(ast,{
        onQuantifierEnter(n){factor*=Math.max(1,n.max===Infinity?n.min+1:n.max);if(factor>2048)throw invalid();},
        onQuantifierLeave(n){factor/=Math.max(1,n.max===Infinity?n.min+1:n.max);},
        onAlternativeEnter(){cost+=factor;},
        onCharacterSetEnter(n){
            cost+=factor;
            if(n.kind==='property' && n.value && (n.key==='Script' || n.key==='sc' || n.key==='General_Category' || n.key==='gc')){
                edits.push({start:n.start,end:n.end,text:'\\'+(n.negate?'P':'p')+'{'+n.value+'}'});
            }
        },
        onAssertionEnter(n){if(n.kind==='lookahead'||n.kind==='lookbehind')throw invalid();cost+=factor;},
        onBackreferenceEnter(){throw invalid();},
        onCharacterEnter(n){
            cost+=factor;
            if(n.value>=0xfdd0 && n.value<=0xfdef && !slots.has(n.start))throw invalid();
            // Use the parsed code point: JS Unicode escapes and RE2 escapes differ.
            edits.push({start:n.start,end:n.end,text:'\\x{'+n.value.toString(16)+'}'});
        },
    });
    if(cost>2048)throw invalid();
    for(const e of edits.reverse())pattern=pattern.slice(0,e.start)+e.text+pattern.slice(e.end);
    const re=RE2JS.compile(pattern);
    if(re.programSize()>4096)throw invalid();
    return re;
}

export type RegexQuery={source:string;ranges:(body:string)=>SearchRange[]};
export type SearchNeedle=string|RegexQuery;
export function compile_regex(source:string):RegexQuery {
    const programs=new Map<number,RE2JS>();
    function engine(base:number){
        let re=programs.get(base);
        if(!re){
            try{re=compile(source,base);}catch{throw invalid();}
            programs.set(base,re);
        }
        return re;
    }
    engine(0xfdd0);
    let units=0,attempts=0,work=0,elapsed=0;
    return {source,ranges(body){
        // Per query (or per detail response), not per field. Never return partial ordinals.
        if((units+=body.length)>2_000_000 || body.length>250_000)throw regex_budget_error();
        let base=0xfdd0;
        if(/[\ufdd0-\ufdef]/u.test(body)){
            while(base<=0xfded && [0,1,2].some(n=>body.includes(String.fromCharCode(base+n))))base+=3;
            if(base>0xfded)throw regex_budget_error();
        }
        const re=engine(base);
        if((work+=body.length*Math.min(256,re.programSize()))>45_000_000)throw regex_budget_error();
        const startTime=performance.now();
        const encoded=body.replace(/\{#([012])\}/g,(_,n)=>String.fromCharCode(base+Number(n)));
        const matcher=re.matcher(encoded),result:SearchRange[]=[];
        let unit=0,cp=0;
        function project(to:number){
            while(unit<to){
                const c=encoded.codePointAt(unit)!;
                unit+=c>0xffff?2:1;cp+=c>=base && c<=base+2?4:1;
            }
            return cp;
        }
        while(matcher.find()){
            if(++attempts>50_000 || ((attempts&63)===0 && elapsed+performance.now()-startTime>750))throw regex_budget_error();
            const a=matcher.start(),b=matcher.end();
            if(a!==b)result.push({start:project(a),end:project(b)});
        }
        elapsed+=performance.now()-startTime;
        if(elapsed>750)throw regex_budget_error();
        return result;
    }};
}
