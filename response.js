// 只解析明确的结构化数据，不执行模型附带的脚本、标签或指令。
export const JSON_RECOVERED=Symbol('memory-manager-json-quote-recovery');
// Only paired, unescaped quotes inside a value string are eligible. Never
// invent missing commas/braces, repair keys, or accept an incomplete document.
function nextNonSpace(text,start){while(start<text.length&&/\s/.test(text[start]))start++;return start;}
export function recoverValueQuotes(text){
 let out='',quoted=false,escaped=false,value=false,objectValue=false,changed=0,inside=0,previous='';
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(!quoted){out+=c;if(c==='"'){quoted=true;value=previous===':'||previous==='[';objectValue=previous===':';inside=0;}if(!/\s/.test(c))previous=c;continue;}
  if(escaped){out+=c;escaped=false;continue;}if(c==='\\'){out+=c;escaped=true;continue;}
  if(c!=='"'){out+=c;continue;}
  const nextIndex=nextNonSpace(text,i+1),next=text[nextIndex]||'';
  const afterComma=next===','?text[nextNonSpace(text,nextIndex+1)]:null;
  const textComma=objectValue&&next===','&&afterComma&&!/["}]/.test(afterComma);
  const textColon=next===':'&&inside%2===1;
  if(value&&next&&(!/[,\]}:]/.test(next)||textComma||textColon)){
   if(/["{\[]/.test(next)&&!(next==='"'&&inside%2===1&&/[,}\]]/.test(text[nextNonSpace(text,nextIndex+1)]||'')))return null;
   out+='\\"';changed++;inside++;continue;
  }
  if(inside%2)return null;
  quoted=false;previous='"';out+=c;
 }
 return !quoted&&changed?{text:out,changes:changed}:null;
}
function assertUniqueKeys(text){
 const stack=[];for(let i=0;i<text.length;i++){const c=text[i];if(c==='{'||c==='['){stack.push(c==='{'?new Set():null);continue;}if(c==='}'||c===']'){stack.pop();continue;}if(c!=='"')continue;let end=i+1;for(;end<text.length;end++){if(text[end]==='\\'){end++;continue;}if(text[end]==='"')break;}let next=end+1;while(/\s/.test(text[next]||'')&&next<text.length)next++;const keys=stack.at(-1);if(text[next]===':'&&keys){const key=JSON.parse(text.slice(i,end+1));if(keys.has(key)){const e=Error('[条目边界] 同一JSON对象出现重复字段：'+key+'；未覆盖或拼接记忆，请查看原始回复');e.duplicate=true;throw e;}keys.add(key);}i=end;}
}
function recoveredResponse(candidates){
 const values=[];
 for(const candidate of candidates){const fixed=recoverValueQuotes(candidate);if(!fixed)continue;try{const data=JSON.parse(fixed.text);assertUniqueKeys(fixed.text);if(!data||typeof data!=='object'||!Array.isArray(data.memories)&&!Array.isArray(data.issues)&&!Array.isArray(data.items))continue;Object.defineProperty(data,JSON_RECOVERED,{value:fixed.changes});values.push(data);}catch(e){if(e.duplicate)throw e;}}
 const unique=[...new Map(values.map(v=>[JSON.stringify(v),v])).values()];if(unique.length>1)throw Error('返回含多份不同修复结果，未自动选用');return unique[0]||null;
}
export function responseProblem(raw){
 const text=String(raw??'').trim();
 if(!text)return '模型返回空正文';
 if(/<stm4-record\b/i.test(text))return '当前选择 JSON，但模型返回了专用标签格式';
 if(/===\s*STM4条目/.test(text))return '当前选择 JSON，但模型返回了分段格式';
 if(!/[{\[]/.test(text))return '模型未按约定输出 JSON，返回的是普通文字或 Markdown；这不是合法 JSON 被误判';
 return '返回包含结构符号，但未提取到完整、可解析的 JSON';
}
function stripTrailingCommas(text){let out='',quoted=false,escaped=false;for(let i=0;i<text.length;i++){const c=text[i];if(quoted){out+=c;if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue;}if(c==='"')quoted=true;if(c===','&&/[}\]]/.test(text[nextNonSpace(text,i+1)]||''))continue;out+=c;}return out;}
function balanced(text,start){let stack=[],quoted=false,escaped=false;for(let i=start;i<text.length;i++){const c=text[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue;}if(c==='"'){quoted=true;continue;}if(c==='{'||c==='[')stack.push(c);else if(c==='}'||c===']'){const opening=stack.pop();if(opening!==(c==='}'?'{':'['))return null;if(!stack.length)return text.slice(start,i+1);}}return null;}
export function parseResponse(raw){const text=String(raw??'').trim(),candidates=[text];for(const m of text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi))candidates.push(m[1].trim());const clean=text.replace(/<think(?:ing)?\b[^>]*>[\s\S]*?<\/think(?:ing)?\s*>/gi,'');let root=-1,stack=[],quoted=false,escaped=false;for(let i=0;i<clean.length;i++){const c=clean[i];if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue;}if(c==='"'&&stack.length){quoted=true;continue;}if(c==='{'||c==='['){if(!stack.length)root=i;stack.push(c);}else if((c==='}'||c===']')&&stack.length){const opening=stack.pop();if(opening!==(c==='}'?'{':'[')){stack=[];root=-1;continue;}if(!stack.length&&root>=0){candidates.push(clean.slice(root,i+1));root=-1;}}}const parsed=[];for(const c of candidates){try{const fixed=stripTrailingCommas(c),v=JSON.parse(fixed);assertUniqueKeys(fixed);if(v&&typeof v==='object')parsed.push(v);}catch(e){if(e.duplicate)throw e;}}const structured=parsed.filter(v=>Array.isArray(v.memories)||Array.isArray(v.issues)||Array.isArray(v.items));const unique=[...new Map(structured.map(v=>[JSON.stringify(v),v])).values()];if(unique.length>1)throw Error('返回含多份不同结果，请核对原始回复；未自动选用');if(unique.length===1)return unique[0];const distinct=[...new Map(parsed.map(v=>[JSON.stringify(v),v])).values()];if(distinct.length===1)return distinct[0];const recovered=recoveredResponse(candidates);if(recovered)return recovered;throw Error('[JSON语法/提取] 未找到完整可解析的JSON；原始回复已保留，未写入或隐藏。');}
