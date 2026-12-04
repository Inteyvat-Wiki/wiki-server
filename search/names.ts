import type { Settings } from '../../shared/settings';
import type { SearchRange } from '../../shared/search';

import { SEARCH_NAME_TOKENS } from '../../shared/search';
export type Names = readonly [string,string,string];
export function display_names(settings:Settings,t:Function):Names {
    return [settings.traveller_name || String(t('settings.default_traveller_name')),
        settings.wanderer_name || String(t('settings.default_wanderer_name')),
        settings.littleone_name || String(t('settings.default_littleone_name'))];
}
export const TEMPLATE_NAMES:Names=[SEARCH_NAME_TOKENS.traveller_name,SEARCH_NAME_TOKENS.wanderer_name,SEARCH_NAME_TOKENS.littleone_name];
const slots=/\{#([012])\}/g;
export const valid_slots=(query:string)=>!/[{}#]/.test(query.replace(slots,''));
export const substitute_names=(s:string,names:Names)=>s.replace(slots,(_,i:'0'|'1'|'2')=>names[i]);

/** Map *template* matches, never search the personalized string again: a literal
 * name elsewhere may be identical but was not a match for the placeholder. */
export function display_matches(template:string,ranges:SearchRange[],names:Names){
    if(!template.includes('{#'))return {text:template,ranges};
    let lastUnit=0,pos=0,delta=0;
    const shifts:{end:number;delta:number}[]=[];
    const text=template.replace(slots,(token,i:'0'|'1'|'2',unit:number)=>{
        pos+=[...template.slice(lastUnit,unit)].length+token.length;
        lastUnit=unit+token.length;
        delta+=[...names[i]].length-token.length;
        shifts.push({end:pos,delta});return names[i];
    });
    let cursor=0;
    function project(n:number){
        while(cursor<shifts.length && shifts[cursor]!.end<=n)cursor++;
        return n+(cursor?shifts[cursor-1]!.delta:0);
    }
    return {text,ranges:ranges.map(r=>({start:project(r.start),end:project(r.end)}))};
}
