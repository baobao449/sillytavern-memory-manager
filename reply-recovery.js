import {parseResponse} from './response.js?v=0.7.12';
import {parseAlternative,LABELS} from './formats.js?v=0.7.12';
const aliases={摘要:'summary',剧情摘要:'summary',记忆摘要:'summary',正文:'summary',内容:'summary',content:'summary',text:'summary',description:'summary',标题:'title',名称:'title',关键词:'keywords',来源:'sources',楼层:'sources',人物栏:'characters',约定:'promises',待办:'unresolved',未定事件:'unresolved',地点:'place'};
for(const [key,label] of Object.entries(LABELS)){aliases[label]=key;aliases[key]=key;}
const text=v=>typeof v==='string'?v:v==null?'':JSON.stringify(v,null,2);
export function recoveryFields(settings){return ['title','summary','brief','keywords',...Object.keys(settings.modes||{}).filter(k=>settings.modes[k]==='separate')];}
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
 return rows.map((r,i)=>{if(!r.summary.trim())throw Error('第'+(i+1)+'条摘要为空，请分配原文或手动填写');if(r.unmapped?.trim())throw Error('第'+(i+1)+'条仍有未分配内容，请放入所选栏目或明确清除');const details=Object.fromEntries(Object.entries(r.details||{}).filter(([k,v])=>settings.modes?.[k]==='separate'&&v.trim()).map(([k,v])=>[k,v.trim()]));return {title:r.title.trim()||r.summary.trim().slice(0,30),summary:r.summary.trim(),brief:r.brief.trim()||r.summary.trim(),keywords:[...new Set(r.keywords.split(/[,，、\n]/).map(x=>x.trim()).filter(Boolean))],details,claimedSources:r.claimedSources};});
}
