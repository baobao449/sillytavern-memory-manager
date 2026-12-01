// Separate large response/session storage from localStorage's small synchronous quota.
let opening;
const cache=new Map();
export function recoveryDB(){
 if(!globalThis.indexedDB)return Promise.reject(Error('浏览器不支持IndexedDB'));
 return opening??=new Promise((resolve,reject)=>{let settled=false;const q=indexedDB.open('st_memory_manager_recovery',1),timer=setTimeout(()=>fail(Error('恢复存储打开超时，请关闭旧的酒馆页面后重试')),10000);function fail(e){if(settled)return;settled=true;clearTimeout(timer);opening=null;reject(e);}q.onblocked=()=>fail(Error('恢复存储被旧页面占用，请关闭旧的酒馆页面后重试'));q.onupgradeneeded=()=>{const s=q.result.createObjectStore('replies',{keyPath:'id'});s.createIndex('chat','chat');q.result.createObjectStore('sessions',{keyPath:'id'});};q.onsuccess=()=>{if(settled){q.result.close();return;}settled=true;clearTimeout(timer);q.result.onversionchange=()=>{q.result.close();opening=null;};resolve(q.result);};q.onerror=()=>fail(q.error);});
}
export async function recoveryPut(store,row){const db=await recoveryDB();return new Promise((resolve,reject)=>{const t=db.transaction(store,'readwrite');t.objectStore(store).put(row);t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('浏览器恢复存储写入中止'));});}
export async function recoveryGet(store,id){const db=await recoveryDB();return new Promise((resolve,reject)=>{const q=db.transaction(store).objectStore(store).get(id);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
export function replyChat(context){const c=context();return [c.groupId?'group:'+c.groupId:'character:'+String(c.characters?.[c.characterId]?.avatar||c.characterId),c.chatId||''].join('::');}
export async function captureReply(row){
 cache.set(row.id,row);
 try{await recoveryPut('replies',row);row.persisted=true;for(const [id,old] of cache){if(cache.size<=8)break;if(old.persisted===true)cache.delete(id);}}catch(e){row.persisted=false;row.storageError=String(e.message||e);}
 return row;
}
export async function readReply(id){if(cache.has(id))return cache.get(id);try{return await recoveryGet('replies',id);}catch{return null;}}
export async function replyHeads(chat,task=null){
 const rows=new Map();let storageError='';
 try{const db=await recoveryDB();await new Promise((resolve,reject)=>{const q=db.transaction('replies').objectStore('replies').index('chat').openCursor(IDBKeyRange.only(chat));q.onsuccess=()=>{const c=q.result;if(!c){resolve();return;}const {text,wire,recovery,...head}=c.value;rows.set(head.id,{...head,persisted:true});c.continue();};q.onerror=()=>reject(q.error);});}catch(e){storageError=String(e.message||e);}
 for(const {text,wire,recovery,...head} of cache.values())if(head.chat===chat)rows.set(head.id,head);
 return {rows:[...rows.values()].filter(x=>!task||x.task===task).sort((a,b)=>b.at-a.at),storageError};
}

export async function clearRecoveryChat(chat){
 for(const [id,row] of cache)if(row.chat===chat)cache.delete(id);
 const db=await recoveryDB();await new Promise((resolve,reject)=>{
  const t=db.transaction(['replies','sessions'],'readwrite');t.objectStore('sessions').delete(chat);
  const q=t.objectStore('replies').index('chat').openCursor(IDBKeyRange.only(chat));
  q.onsuccess=()=>{const c=q.result;if(c){c.delete();c.continue();}};
  t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('清空恢复记录中止'));
 });
}
