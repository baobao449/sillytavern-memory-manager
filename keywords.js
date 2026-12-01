import {escapeHtml as h} from './core.js?v=0.7.12';
export function validateKeywordRows(data,items){
 if(!Array.isArray(data?.items))throw Error('关键词返回缺少items列表，可查看AI原始回复');
 const allowed=new Set(items.map(m=>m.id)),seen=new Set();
 for(const row of data.items){
  if(!row||!allowed.has(row.id))throw Error('关键词返回包含未知记忆ID，未填入候选，可查看AI原始回复');
  if(seen.has(row.id))throw Error('关键词返回包含重复记忆ID，可能对应错位，未填入候选，请查看AI原始回复后重试');
  seen.add(row.id);
  if(!Array.isArray(row.keywords)||row.keywords.some(w=>typeof w!=='string'))throw Error('关键词返回格式错误，未填入候选，可查看AI原始回复');
 }
 return data.items;
}
const stop=new Set(['测试','剧情','内容','条目','角色','动作','事情','对方','两人','众人','一边','开始','继续','发现','表示','说道','告诉','认为','知道','觉得','随后','此时','这里','那里','我们','你们','一些','一次','时候','情况','问题','可能','应该','需要','终于','仍然','这个','那个','他们','自己','已经','没有','进行','之后','之前','时候','可以','因为','所以','一个','记忆','总结','什么','这样','不是','就是','但是','然后']);
let segmenter;try{segmenter=new Intl.Segmenter('zh',{granularity:'word'});}catch{}
function addWords(counts,text,weight=1){
 const add=w=>{if(w.length>=2&&w.length<=24&&!stop.has(w)&&!/^记忆\d*$/.test(w)&&!/^[\d\s]+$/.test(w))counts.set(w,(counts.get(w)||0)+weight);};
 if(segmenter){for(const p of segmenter.segment(text))if(p.isWordLike)add(p.segment);}
 else {for(const m of text.matchAll(/[A-Za-z][A-Za-z0-9_-]{1,23}/g))add(m[0]);for(const m of text.matchAll(/[\p{Script=Han}]+/gu)){const run=m[0];if(run.length<=8)add(run);else for(let i=0;i<run.length-1;i++)add(run.slice(i,i+2));}}
 // Keep explicit named phrases when the dictionary splits Chinese names into single characters.
 for(const m of text.matchAll(/[《「『“]([^》」』”\n]{2,16})[》」』”]/g))add(m[1]);
 for(const m of text.matchAll(/(?:^|[，。！？；\s])([赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦许何吕张曹严华金魏陶姜谢邹苏潘葛范彭鲁韦马苗方任袁柳唐罗薛伍余萧尹姚陆白孟顾林钟徐邵汪田江郭段雷贺倪汤滕殷常黎乔文卢莫程方阿][\p{Script=Han}]{1,2})(?=在|与|和|向|把|将|已|说|交|归|持|离|走|来|去)/gu))add(m[1]);
}
const keywordText=m=>[m.title,m.summary,...Object.values(m.details||{})].join(' ');
const ranked=counts=>[...counts].sort((a,b)=>b[1]-a[1]||b[0].length-a[0].length).slice(0,12).map(([w])=>w);
export function localKeywords(memory){const counts=new Map(),text=keywordText(memory);for(let i=0;i<text.length;i+=2048)addWords(counts,text.slice(i,i+2048));addWords(counts,String(memory.title||''),3);return ranked(counts);}
export async function localKeywordsAsync(memory,onProgress=()=>{}){
 const counts=new Map(),text=keywordText(memory);let last=performance.now();
 for(let i=0;i<text.length;i+=2048){addWords(counts,text.slice(i,i+2048));if(performance.now()-last>12){onProgress(Math.min(i+2048,text.length),text.length);await new Promise(r=>setTimeout(r,0));last=performance.now();}}
 addWords(counts,String(memory.title||''),3);onProgress(text.length,text.length);return ranked(counts);
}
export function keywordDialog(items,generate,commit,health=null,viewRaw=null){return new Promise(resolve=>{
 const d=document.createElement('dialog');d.className='smm-editor smm-keywords';let busy=false;
 d.innerHTML='<h3>'+(health?'关键词检测（仅当前记忆）':'补充关键词')+' · '+items.length+'条</h3><p>脚本只检查当前记忆的关键词质量及匹配，不核对原始楼层。候选词不保证语义准确，核对保存后才写入。</p><label>补齐方式<select data-method><option value="local">本地脚本（不调用API）</option><option value="api">API一次补齐</option><option value="manual">手动填写</option></select></label><section data-api hidden><label>API连接<select data-connection><option value="summary">总结API</option><option value="check">检查API</option><option value="custom">独立API（OpenAI兼容）</option></select></label><div data-custom hidden><label>地址<input data-url placeholder="https://…/v1"></label><label>密钥<input data-key type="password" autocomplete="off"></label><label>模型<input data-model></label><p>连接默认保存在当前浏览器，不写入日志或导出。</p></div></section><p role="alert" aria-live="polite"></p><button data-generate>提取候选关键词</button>'+items.map(m=>'<label>'+h(m.title)+'<textarea data-keywords="'+h(m.id)+'" rows="2">'+h(health?(m.keywords||[]).join('、'):'')+'</textarea><small data-health="'+h(m.id)+'">'+h(health?.find(x=>x.id===m.id)?.message||'')+'</small></label>').join('')+'<footer><button data-cancel>取消</button><button data-save>保存关键词</button></footer>';
 if(viewRaw){const raw=document.createElement('button');raw.type='button';raw.className='smm-text-button';raw.dataset.rawReplies='';raw.textContent='查看AI原始回复';raw.onclick=()=>viewRaw();d.querySelector('footer').prepend(raw);}document.body.append(d);try{const saved=JSON.parse(localStorage.getItem('st_memory_manager:keyword-connection')||'null');if(saved){for(const [selector,key] of [['[data-url]','baseUrl'],['[data-key]','key'],['[data-model]','model']])d.querySelector(selector).value=saved[key]||'';}}catch{}const alert=d.querySelector('[role=alert]');const lock=value=>{busy=value;d.querySelectorAll('button').forEach(b=>b.disabled=value);};
 d.querySelector('[data-method]').onchange=e=>d.querySelector('[data-api]').hidden=e.target.value!=='api';
 d.querySelector('[data-connection]').onchange=e=>d.querySelector('[data-custom]').hidden=e.target.value!=='custom';
 d.querySelector('[data-generate]').onclick=async()=>{lock(true);alert.textContent='正在提取候选关键词…';await new Promise(r=>setTimeout(r,0));try{
  const mode=d.querySelector('[data-method]').value;if(mode==='api'&&d.querySelector('[data-connection]').value==='custom')localStorage.setItem('st_memory_manager:keyword-connection',JSON.stringify({baseUrl:d.querySelector('[data-url]').value,key:d.querySelector('[data-key]').value,model:d.querySelector('[data-model]').value}));const rows=[];if(mode==='api')rows.push(...await generate(items,{connection:d.querySelector('[data-connection]').value,baseUrl:d.querySelector('[data-url]').value,key:d.querySelector('[data-key]').value,model:d.querySelector('[data-model]').value}));else if(mode==='local'){for(const [index,m] of items.entries()){alert.textContent='本地提取 '+(index+1)+'/'+items.length+' 条（不调用API）';await new Promise(r=>setTimeout(r,0));const keywords=await localKeywordsAsync(m,(done,total)=>{alert.textContent='本地提取 '+(index+1)+'/'+items.length+' · '+done+'/'+total+' 字符';});rows.push({id:m.id,keywords,message:health?.find(x=>x.id===m.id)?.message||'',suggestion:keywords.length?'脚本已生成候选，请核对后保存':'未找到有效词，请手动填写或选择API'});}};
  validateKeywordRows({items:rows},items);let filled=0;for(const m of items){const r=rows.find(x=>x.id===m.id);const note=d.querySelector('[data-health="'+CSS.escape(m.id)+'"]');if(note&&r)note.textContent=[r.message,r.suggestion].filter(Boolean).join('；建议：');if(Array.isArray(r?.keywords)){d.querySelector('[data-keywords="'+CSS.escape(m.id)+'"]').value=r.keywords.filter(x=>typeof x==='string').join('、');if(r.keywords.length)filled++;}}
  alert.textContent=mode==='manual'?'请直接填写下方关键词。':'已补候选 '+filled+'/'+items.length+' 条，请核对后保存。未提取到候选的条目可手动填写或选择API。';
 }catch(e){alert.textContent=e.message;}finally{lock(false);}};
 d.querySelector('[data-save]').onclick=async()=>{lock(true);try{const rows=items.map(m=>({id:m.id,keywords:[...new Set(d.querySelector('[data-keywords="'+CSS.escape(m.id)+'"]').value.split(/[,，、\n]/).map(x=>x.trim()).filter(Boolean))]}));validateKeywordRows({items:rows},items);if(rows.some(r=>!r.keywords.length))throw Error('还有未填写关键词的条目，请补齐或取消。');await commit(rows);d.close('saved');}catch(e){alert.textContent=e.message;}finally{lock(false);}};
 d.querySelector('[data-cancel]').onclick=()=>d.close();d.oncancel=e=>{if(busy)e.preventDefault();};d.onclose=()=>{d.remove();resolve(d.returnValue==='saved');};d.showModal();
 });}
