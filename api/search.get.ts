import { createError, getQuery, setResponseHeader, defineEventHandler } from 'h3';
import { isContentCategory } from '@inteyvat-wiki/wiki-contracts/registry';
import { get_lang } from '../utils/lang';
import { search_term } from '../search/text';
import { search_current } from '../search/service';
import { display_names } from '../search/names';
import { parse_settings } from '../utils/settings';
import { search_traveller } from '~~/shared/settings';
import { create_i18n } from '../utils/i18n';

export default defineEventHandler(event => {
    const query = getQuery(event), q = search_term(query.q,query.regex);
    const invalid = () => { throw createError({statusCode:400,message:'Invalid search query'}); };
    if (!q) invalid();
    function integer(value: unknown, fallback: number, min: number, max: number) {
        if (value === undefined) return fallback;
        if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) < min || Number(value) > max) return invalid();
        return Number(value);
    }
    const cat = query.category;
    if (cat !== undefined && cat !== 'map' && !isContentCategory(cat)) return invalid();
    const traveller = query.traveller;
    if (traveller !== undefined && traveller !== 'aether' && traveller !== 'lumine') return invalid();
    setResponseHeader(event,'cache-control','no-store');
    if(query.view!==undefined && query.view!=='differences')return invalid();
    const lang=get_lang(event),settings=parse_settings(query.settings);
    const selected=search_traveller(traveller,settings.traveller);
    return search_current(q,lang,cat ?? null,selected==='aether'?1:2,
        integer(query.limit,20,1,100),integer(query.offset,0,0,1000000),
        display_names(settings,create_i18n(lang).global.t),query.view==='differences');
});
