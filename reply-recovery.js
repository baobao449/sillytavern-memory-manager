import {parseResponse} from './response.js?v=0.7.15';
import {parseAlternative,LABELS} from './formats.js?v=0.7.15';
const aliases={摘要:'summary',剧情摘要:'summary',记忆摘要:'summary',正文:'summary',内容:'summary',content:'summary',text:'summary',description:'summary',标题:'title',名称:'title',关键词:'keywords',来源:'sources',楼层:'sources',人物栏:'characters',约定:'promises',待办:'unresolved',未定事件:'unresolved',地点:'place'};
for(const [key,label] of Object.entries(LABELS)){aliases[label]=key;aliases[key]=key;}
const text=v=>typeof v==='string'?v:v==null?'':JSON.stringify(v,null,2);
export function recoveryFields(settings){return ['title','summary','brief','keywords',...Object.keys(settings.modes||{}).filter(k=>settings.modes[k]==='separate')];}
export function recoveryParentMatches(candidates,parentIds,snapshots){const expected=new Map((snapshots||[]).map(m=>[m.id,m]));return (candidates||[]).filter(m=>parentIds?.includes(m.id)&&expected.has(m.id)&&JSON.stringify({id:m.id,title:m.title,summary:m.summary,brief:m.brief,details:m.details,kind:m.kind,level:m.level,status:m.status,locked:m.locked,sources:m.sources,selectedFloors:m.selectedFloors,parentIds:m.parentIds})===JSON.stringify(expected.get(m.id)));}
export function mergeRecoveryIntoSummary(row,settings){const blocks=[row.summary,row.brief?`简述：${row.brief}`:'',...Object.keys(settings.modes||{}).filter(k=>settings.modes[k]==='separate').map(k=>row.details?.[k]?`${LABELS[k]||k}：${row.details[k]}`:''),(row.unmapped||'').trim()?`未分配内容：${row.unmapped.trim()}`:'',...(row.extraFields||[]).map(x=>x.value?.trim()?`${x.label||'其他栏目'}：${x.value.trim()}`:'')].filter(Boolean);row.summary=blocks.join('\n\n');row.brief='';row.unmapped='';row.extraFields=[];row.details=Object.fromEntries(Object.entries(row.details||{}).filter(([k])=>settings.modes?.[k]!=='separate'));return row.summary;}
export function recoveryReadable(rows,settings){return rows.map((r,i)=>['标题：'+(r.title||''),r.summary,...Object.keys(settings.modes||{}).filter(k=>settings.modes[k]==='separate').map(k=>r.details?.[k]?`${LABELS[k]||k}：${r.details[k]}`:''),r.brief?`简述：${r.brief}`:'',...(r.extraFields||[]).map(x=>x.value?`${x.label||'其他栏目'}：${x.value}`:''),r.unmapped?`未分配内容：${r.unmapped}`:'','关键词：'+(r.keywords||'')].filter(Boolean).join('\n\n')).join('\n\n────────\n\n');}
export function normalizeRecoveryItem(value,settings){
 const row={title:'',summary:'',brief:'',keywords:'',details:{},unmapped:'',claimedSources:[]},enabled=new Set(recoveryFields(settings));
 const put=(key,value)=>{if(value==null||value===''||(Array.isArray(value)&&!value.length)||(typeof value==='object'&&!Array.isArray(value)&&!Object.keys(value).length))return;key=aliases[key]||key;if(key==='sources'){row.claimedSources=value;return;}if(key==='details'&&value&&typeof value==='object'&&!Array.isArray(value)){for(const [k,v] of Object.entries(value))put(k,v);return;}if(enabled.has(key)){const v=key==='keywords'&&Array.isArray(value)?value.join('、'):text(value);if(['title','summary','brief','keywords'].includes(key))row[key]+=(row[key]?'\n':'')+v;else row.details[key]=(row.details[key]?row.details[key]+'\n':'')+v;}else row.unmapped+=(row.unmapped?'\n':'')+key+'：'+text(value);};
 if(value&&typeof value==='object'&&!Array.isArray(value))for(const [key,v] of Object.entries(value))put(key,v);else row.unmapped=text(value);
 return row;
}
// Recovery is deliberately separate from strict automatic validation. It never saves.
export function recoverReply(raw,settings){
 const original=String(raw||'');let data=null,method='未识别结构';
 try{data=parseResponse(original);method='JSON本地识别';}catch{}
 if(!data)for(const mode of ['tags','plain'])try{data=parseAlternative(original,mode);method=mode==='tags'?'专用标签识别':'分段格式识别';break;}catch{}
 if(data){const values=Array.isArray(data)?data:Array.isArray(data.memories)?data.memories:Array.isArray(data.items)?data.items:[data];const notes=!Array.isArray(data)?Object.fromEntries(Object.entries(data).filter(([k])=>!['memories','items'].includes(k))):{};return {rows:values.map(v=>normalizeRecoveryItem(v,settings)),method,unassigned:(Array.isArray(data?.memories)||Array.isArray(data?.items))&&Object.keys(notes).length?text(notes):'',original};}
 // Only explicit record headings split prose. Never infer events from dialogue/persons.
 const chunks=original.split(/^\s*(?:#{1,6}\s*)?(?:(?:记忆|条目|事件)\s*[一二三四五六七八九十\d]+|第[一二三四五六七八九十\d]+条(?:记忆)?)[^\n]*\n/gm).filter(x=>x.trim());
 const rows=[];for(const chunk of chunks.length?chunks:[original]){const values={};let current=null,unknown='';for(const line of chunk.split('\n')){const m=line.match(/^\s*(?:[-*]\s*)?(?:\*\*)?([^：:\n]{1,24}?)(?:\*\*)?\s*[：:]\s*(.*)$/);const key=m&&(aliases[m[1].trim()]||null);if(key){current=key;values[key]=(values[key]?values[key]+'\n':'')+m[2];}else if(current)values[current]+='\n'+line;else unknown+=(unknown?'\n':'')+line;}const row=normalizeRecoveryItem(values,settings);row.unmapped=[unknown.trim(),row.unmapped].filter(Boolean).join('\n');rows.push(row);}
 return {rows:rows.length?rows:[normalizeRecoveryItem({},settings)],method:'按明确字段标题识别；其余文字待分配',unassigned:'',original};
}
export function recoveryMemories(rows,settings){
 if(!rows.length)throw Error('至少保留一条记忆');
 return rows.map((r,i)=>{if(!r.title.trim())throw Error('第'+(i+1)+'条标题不能为空');if(!r.summary.trim())throw Error('第'+(i+1)+'条摘要不能为空');if(!r.keywords.trim())throw Error('第'+(i+1)+'条关键词不能为空');const details=Object.fromEntries(Object.entries(r.details||{}).filter(([k,v])=>settings.modes?.[k]==='separate'&&v.trim()).map(([k,v])=>[k,v.trim()]));const summary=[r.summary.trim(),...(r.extraFields||[]).filter(x=>x.value.trim()).map(x=>(x.label||'其他栏目')+'：'+x.value.trim()),r.unmapped?.trim()?`未分配内容：${r.unmapped.trim()}`:''].filter(Boolean).join('\n\n');return {title:r.title.trim(),summary,brief:r.brief.trim()||r.summary.trim(),keywords:[...new Set(r.keywords.split(/[,，、\n]/).map(x=>x.trim()).filter(Boolean))],details,claimedSources:r.claimedSources};});
}
