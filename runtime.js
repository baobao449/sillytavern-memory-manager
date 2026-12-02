import { NS } from './core.js?v=0.7.14';
export function context(){return window.SillyTavern?.getContext?.()||window.getContext?.()||{};}
export function runtime(){const existing=window.__ST_ADAPTER_CORE_INSTANCE__,c=context();if(!c.chat||!c.eventSource)throw Error('当前页面未提供酒馆聊天接口');const eventOn=(...args)=>existing?.capabilities?.eventOn?existing.events.on(...args):context().eventSource.on(...args);const setPrompt=text=>existing?.capabilities?.extensionPrompt?existing.prompt.set(text,NS,1,0):context().setExtensionPrompt(NS,text,1,0,false,0);return {ctx:context,chat:()=>context().chat,events:{on:eventOn},prompt:{set:setPrompt,clear:()=>setPrompt('')},shared:existing};}
export function chatKey(){const c=context();return [c.groupId?'group:'+c.groupId:'character:'+String(c.characters?.[c.characterId]?.avatar||c.characterId),c.chatId||''].join('::');}
export function characterKey(){const c=context();if(c.groupId)throw Error('群聊请暂时使用聊天独立记忆，角色阁楼仅支持单角色');const key=c.characters?.[c.characterId]?.avatar;if(!key)throw Error('尚未选择角色');return key;}
function head(x){const v=x.data||{};return {id:x.id,chat:x.chat,task:x.task,channel:x.channel,stage:x.stage,created:x.created,at:x.at,sequence:x.sequence,important:x.important,data:{level:v.level,range:v.range,message:typeof v.message==='string'?v.message.slice(0,700):undefined,phase:v.phase},floors:x.stage==='总结输入'?(v.sources||[]).flatMap(s=>s.originalFloors||[s.floor]):[]};}
let database;export async function db(){if(database)return database;database=await new Promise((resolve,reject)=>{const q=indexedDB.open(NS,2);q.onupgradeneeded=()=>{const d=q.result,t=q.transaction;for(const name of ['logs','snapshots']){const s=d.objectStoreNames.contains(name)?t.objectStore(name):d.createObjectStore(name,{keyPath:'id'});if(!s.indexNames.contains('chat'))s.createIndex('chat','chat');}const headers=d.createObjectStore('logHeaders',{keyPath:'id'});headers.createIndex('chat','chat');const cursor=t.objectStore('logs').openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c){headers.put(head(c.value));c.continue();}};};q.onsuccess=()=>{q.result.onversionchange=()=>{q.result.close();database=null;};resolve(q.result);};q.onerror=()=>reject(q.error);q.onblocked=()=>reject(Error('日志数据库升级被其他酒馆标签页阻挡，请关闭旧标签页后刷新'));});return database;}
export async function record(store,value){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction(store==='logs'?['logs','logHeaders']:store,'readwrite');t.objectStore(store).put(value);if(store==='logs')t.objectStore('logHeaders').put(head(value));t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('日志或备份写入已中止'));});}
export async function records(store,chat=null){const d=await db();return new Promise((resolve,reject)=>{const source=d.transaction(store).objectStore(store),q=chat===null?source.getAll():source.index('chat').getAll(IDBKeyRange.only(chat));q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
export async function readRecord(store,id){const d=await db();return new Promise((resolve,reject)=>{const q=d.transaction(store).objectStore(store).get(id);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
export async function logHeads(chat){return records('logHeaders',chat);}
export function download(name,value,type='application/json'){const blob=new Blob([typeof value==='string'?value:JSON.stringify(value,null,2)],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),15000);}
export { ApiClient } from './connection.js?v=0.7.14';
export async function nativeHide(start,end,unhide=false){const mod=await import('/scripts/chats.js');if(typeof mod.hideChatMessageRange!=='function')throw Error('当前酒馆缺少原生隐藏接口，记忆已保留，未隐藏楼层');await mod.hideChatMessageRange(start,end,unhide);}
export async function readWorldBooks(c,mod,selected=[]){
 const char=c.characters?.[c.characterId],avatar=String(char?.avatar||'').replace(/[.][^.]+$/,'');
 const extras=(mod.world_info?.charLore||[]).filter(x=>[avatar,char?.avatar,char?.name].includes(x.name)).flatMap(x=>x.extraBooks||[]);
 const names=[...new Set([char?.data?.extensions?.world,char?.extensions?.world,...extras].filter(x=>typeof x==='string'&&x.trim()))];
 const books=[];
 for(const name of [...new Set(selected)]){
  if(!names.includes(name))throw Error('世界书不属于当前角色绑定：'+name+'。请重新读取绑定列表并选择');
  const data=await mod.loadWorldInfo(name);if(!data||(!data.entries&&!data.character_book?.entries))throw Error('无法读取世界书内容：'+name+'。未把读取失败当作空资料发送');
  const entries=Object.values(data.entries||data.character_book.entries).filter(e=>e&&!e.disable&&e.enabled!==false&&typeof e.content==='string'&&e.content.trim()).map(e=>({id:e.uid,text:e.content,keys:e.key||[]}));
  books.push({name,entries});
 }
 return {names,books};
}
export async function worldBooks(selected){return readWorldBooks(context(),await import('/scripts/world-info.js'),selected);}


let generationModule;
export async function isMainGenerating(){try{generationModule??=import('/script.js');const mod=await generationModule;if(typeof mod.isGenerating==='function')return !!mod.isGenerating();}catch{}const c=context();return !!c.streamingProcessor&&!c.streamingProcessor.isFinished;}

export async function deleteRecords(store,ids){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction(store==='logs'?['logs','logHeaders']:store,'readwrite');for(const id of ids){t.objectStore(store).delete(id);if(store==='logs')t.objectStore('logHeaders').delete(id);}t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('删除未完成'));});}
