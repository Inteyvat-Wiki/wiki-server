import { createError, defineEventHandler, getQuery, setResponseHeader } from 'h3';
import { useNitroApp } from 'nitropack/runtime';
import { isContentCategory, type ContentPages, type DisplayResponse, type SearchKind,
    type MapSceneDisplayResponse, type MapSceneIndexDisplayResponse, type MapCataloguePageDisplayResponse } from '@inteyvat-wiki/wiki-contracts/api';
import { isWikiId } from '@inteyvat-wiki/wiki-contracts/ids';
import { CONTENT_ROUTES, content_item_path } from '~~/shared/content_routes';
import { DATA_RELEASE_HEADER } from '~~/shared/data_release';
import { resolve_map_location } from '~~/shared/map_location';
import { ordered_hits, response_fields, field_position, type HitDoc } from '~~/shared/search_order';
import { get_wiki_data_release } from '../../utils/data_root';
import { search_term } from '../../search/text';
import { get_lang } from '../../utils/lang';

export default defineEventHandler(async event=>{
    const query=getQuery(event),{category,page,field,occ,record,traveller}=query;
    const integer=(v:unknown)=>typeof v==='string' && /^(?:0|[1-9]\d*)$/.test(v) && Number.isSafeInteger(Number(v));
    const term=search_term(query.q,query.regex), q=typeof term==='string'?term:term.source;
    if(!q||typeof field!=='string'||field.length>4096||!integer(occ)||Number(occ)<1 || (traveller!==undefined && traveller!=='aether' && traveller!=='lumine') ||
        (category!=='map' && (!isContentCategory(category)||!isWikiId(page))) ||
        (record!==undefined && (typeof record!=='string'||!/^[a-zA-Z0-9_-]+$/.test(record))))
        throw createError({statusCode:400,message:'Invalid search location'});
    const params=new URLSearchParams({q,lang:get_lang(event)});
    if(typeof term!=='string')params.set('regex','1');
    params.set('settings',JSON.stringify({traveller:traveller??'aether'}));
    const app=useNitroApp(),release=get_wiki_data_release();
    async function read<T>(path:string,extra?:Record<string,string>, directory=false):Promise<T>{
        const qs=new URLSearchParams(params);for(const [k,v] of Object.entries(extra||{}))qs.set(k,v);
        if(directory){qs.delete('q');qs.delete('regex');}
        const r=await app.localFetch(path+'?'+qs);
        if(!r.ok)throw createError({statusCode:r.status,message:'Could not read target page'});
        if(r.headers.get(DATA_RELEASE_HEADER)!==release)throw createError({statusCode:409,message:'Data release changed'});
        return await r.json() as T;
    }
    const docs:HitDoc[]=[], members:string[]=[];
    function accept(kind:SearchKind,id:string,row:unknown){
        if(row && typeof row==='object')docs.push({kind,id,fields:response_fields(kind,id,row as Record<string,unknown>)});
    }
    if(category==='map'){
        const {scenes}=await read<MapSceneIndexDisplayResponse>('/api/map/scenes',undefined,true);
        const loc=resolve_map_location(query,scenes);
        const scene=loc.location?.scene ?? (scenes.find(s=>s.id==='teyvat')||scenes[0])?.id;
        if(scene)accept('scene',scene,await read<MapSceneDisplayResponse>('/api/map/scenes/'+encodeURIComponent(scene)));
        if(typeof record==='string'){
            const batch=await read<MapCataloguePageDisplayResponse>('/api/map/catalogue',{id:record});accept('record',record,batch.items[0]);
        }
    }else {
        const pages=await read<ContentPages<typeof category>>(CONTENT_ROUTES[category].pages,undefined,true);
        const owner=pages.find(p=>p.id===page);
        if(!owner)throw createError({statusCode:404,message:'Unknown page'});
        members.push(...new Set(owner.items));
        for(const id of members)accept('item',id,await read<DisplayResponse<typeof category>>(content_item_path(category,id)));
    }
    const hits=ordered_hits(docs,members);
    const index=field_position(hits,field,Number(occ));
    const matched=index===-1?undefined:hits[index];
    setResponseHeader(event,'cache-control','no-store');
    if(!matched)return {hit:null};
    return members.length>1 && matched.field.kind==='item'
        ? {hit:matched.itemHit,item:matched.field.id}
        : {hit:matched.itemHit};
});
