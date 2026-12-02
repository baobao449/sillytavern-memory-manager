import test from 'node:test';
import assert from 'node:assert/strict';
import {referenceMemories,REVIEW_GROUNDING} from '../material-policy.js';
import {buildSummaryMessages} from '../summary-request.js';
import {DEFAULTS,summaryPrompt,validateDraft} from '../core.js';
import {operationSchema} from '../output-contract.js';
import {parseResponse} from '../response.js';
import {parseAlternative} from '../formats.js';
import {recoverReply,recoveryMemories,mergeRecoveryIntoSummary,recoveryReadable,recoveryParentMatches} from '../reply-recovery.js';
import {canRecoverReply,recoveryDialog} from '../reply-dialog.js';
import {readCompletion} from '../stream-reader.js';
import {readNative} from '../native-api.js';
import {ApiClient} from '../connection.js';
test('all fixed/short references included without count cap; long, archived and selected IDs excluded',()=>{
 const memories=Array.from({length:300},(_,i)=>({id:String(i),status:'active',kind:i<100?'long':i<200?'short':'fixed',summary:'fact'+i,raw:'NEVER',sources:[i]}));
 memories.push({id:'archive',kind:'fixed',status:'archived'});
 const refs=referenceMemories(memories,['101']);assert.equal(refs.length,199);assert.ok(refs.every(m=>!('sources'in m)&&!('raw'in m)&&m.kind!=='long'));assert.equal(refs.at(-1).id,'299');
});
test('all variants/details/levels retain anti-retelling and reference role boundaries even with custom instructions',()=>{
 for(const detail of ['concise','standard','detailed'])for(const promptVariant of ['original','extended','custom'])for(const level of [1,2,3]){
  const s={...DEFAULTS,detail,promptVariant,shortPrompt:'尽量详细',longPrompt:'尽量详细',tertiaryPrompt:'尽量详细'};
  assert.match(summaryPrompt(s,'详细复述',level),/禁止复述原文/);
  const out=buildSummaryMessages(s,[{floor:101,text:'source',raw:'private'}],{memories:[{kind:'long',summary:'old'},{kind:'short',summary:'ref'}]},'详细复述',level>1,level);
  assert.ok(out[0].content.startsWith('【任务边界'));assert.equal(JSON.parse(out[1].content).reference.memories.length,1);assert.match(out[1].content,/仅供参考/);assert.ok(!out[1].content.includes('private'));
 }
 assert.match(REVIEW_GROUNDING,/检查不是必须挑错/);assert.match(REVIEW_GROUNDING,/证据不足就不报问题/);
});
test('review repair and keyword responses use their own schema independent of summary output mode',()=>{
 assert.ok(operationSchema('check-repair').value.properties.issues);assert.ok(!operationSchema('check-repair').value.properties.memories);
 assert.ok(operationSchema('keywords').value.properties.items.items.properties.keywords);
 assert.equal(parseResponse('{"items":[{"id":"a","keywords":["铜印"],"message":"需保留"铜印"相关词"}]}').items.length,1);
 assert.throws(()=>parseResponse('{"items":[]}\n{"items":[{"id":"a"}]}'),/多份/);
});
test('nested or duplicate alternative records cannot silently merge two memories',()=>{
 assert.throws(()=>parseAlternative('<stm4-record><stm4-summary>A</stm4-summary><stm4-record><stm4-summary>B</stm4-summary></stm4-record></stm4-record>','tags'),/未结束|嵌套/);
 assert.throws(()=>parseAlternative('=== STM4条目 ===\n摘要：A\n摘要：B\n=== STM4结束 ===','plain'),/重复/);
 assert.throws(()=>validateDraft('{"memories":[{"summary":{"text":"nested"}}]}',[],DEFAULTS),/memories\[0\].summary.*object/);
});
test('bulk recovery preserves configured fields and carries optional unassigned text into summary',()=>{
 const s={modes:{characters:'separate',promises:'inline',time:'off'}};
 const parsed=recoverReply('```json\n{"memories":[{"标题":"一","摘要":"A","details":{"characters":"阿宁：使者","promises":"赴约","time":"晚"},"sources":[120]},{"summary":"B","details":{"characters":"乙：守卫"}}]}\n```',s);
 assert.equal(parsed.rows.length,2);assert.equal(parsed.rows[0].details.characters,'阿宁：使者');assert.match(parsed.rows[0].unmapped,/promises/);assert.match(parsed.rows[0].unmapped,/time/);assert.deepEqual(parsed.rows[0].claimedSources,[120]);
 parsed.rows[0].keywords='约定';parsed.rows[1].title='乙归来';parsed.rows[1].keywords='返回';const rows=recoveryMemories(parsed.rows,s);assert.deepEqual(rows[0].details,{characters:'阿宁：使者'});assert.match(rows[0].summary,/未分配内容：/);assert.equal(rows.length,2);assert.ok(!('sources'in rows[0]));
 const prose=recoverReply('记忆1\n标题：赴约\n摘要：甲赴约\n人物：甲：使者\n记忆2\n摘要：乙归来',s);assert.equal(prose.rows.length,2);assert.equal(prose.rows[1].summary,'乙归来');
 const unknown=recoverReply('模型道歉文字，不是结构',s);assert.equal(unknown.rows[0].summary,'');assert.match(unknown.rows[0].unmapped,/道歉/);
});
test('stream truncation preserves partial original text across OpenAI and native protocols',async()=>{
 await assert.rejects(readCompletion(new Response('data: {"choices":[{"delta":{"content":"已有部分"}}]}\n'),true),e=>e.partialContent==='已有部分'&&e.partialRaw.includes('data:'));
 await assert.rejects(readNative(new Response('data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"已有原生部分"}}\n'),'anthropic',true,async()=>{},async()=>{}),e=>e.partialContent==='已有原生部分');
});
test('log quota failure never retries or prevents a valid model response; capture retains task and attempt',async()=>{
 const original=global.fetch;let calls=0;global.fetch=async()=>{calls++;return new Response(JSON.stringify({choices:[{message:{content:'{"items":[]}'},finish_reason:'stop'}]}));};
 try{const c=new ApiClient(()=>({...DEFAULTS,model:'x',baseUrl:'https://example.invalid/v1',retries:2}),async()=>{throw Error('quota');},()=>({chatId:'test',characterId:0,getRequestHeaders:()=>({})}));c.key='private-key';c.taskId='task';assert.equal(await c.request('keywords',[]),'{"items":[]}');assert.equal(calls,1);assert.equal(c.lastReply.task,'task');assert.equal(c.lastReply.kind,'keywords');assert.equal(c.lastReply.text,'{"items":[]}');assert.equal(c.lastReply.persisted,false);assert.ok(!JSON.stringify(c.lastReply).includes(c.key));}finally{global.fetch=original;}
});

test('duplicate JSON fields cannot overwrite earlier summaries; recovery requires title, summary, and keywords only',()=>{
 assert.throws(()=>parseResponse('{"memories":[{"summary":"A","summary":"B"}]}'),/重复/);
 const s={modes:{}};const parsed=recoverReply('{"memories":[{"title":"标题","summary":"A","keywords":["关键词"],"excerpt":"","statusUpdates":[]}]}',s);
 assert.equal(parsed.rows[0].unmapped,'');const row=recoveryMemories(parsed.rows,s)[0];assert.equal(row.summary,'A');assert.deepEqual(row.keywords,['关键词']);assert.throws(()=>recoveryMemories([{title:'',summary:'A',keywords:'K',details:{}}],s),/标题不能为空/);assert.throws(()=>recoveryMemories([{title:'T',summary:'',keywords:'K',details:{}}],s),/摘要不能为空/);assert.throws(()=>recoveryMemories([{title:'T',summary:'A',keywords:'',details:{}}],s),/关键词不能为空/);
});
test('recovery reading mode is plain text and one-click merge keeps title/keywords separate',()=>{
 const settings={modes:{characters:'separate',promises:'separate'}};const row={title:'标题',summary:'主摘要',brief:'简述',keywords:'关键词',details:{characters:'人物：身份',promises:'约定：赴约'},extraFields:[{label:'补充',value:'补充内容'}],unmapped:''};
 const readable=recoveryReadable([row],settings);assert.match(readable,/标题：标题/);assert.match(readable,/人物：人物：身份/);assert.doesNotMatch(readable,/\{"title"/);
 mergeRecoveryIntoSummary(row,settings);assert.equal(row.title,'标题');assert.equal(row.keywords,'关键词');assert.match(row.summary,/人物：人物：身份/);assert.match(row.summary,/约定与任务：约定：赴约/);assert.match(row.summary,/补充：补充内容/);assert.equal(row.details.characters,undefined);assert.equal(row.extraFields.length,0);
});
test('only summary replies and summary-format repairs can become memory drafts',()=>{
 assert.equal(canRecoverReply({kind:'summary'}),true);assert.equal(canRecoverReply({kind:'repair'}),true);
 for(const kind of ['check','check-repair','keywords','unknown',undefined]){assert.equal(canRecoverReply({kind}),false);assert.throws(()=>recoveryDialog({kind,text:'{}'},{modes:{}},()=>{}),/仅总结回复/);}
});

test('failed second, later, and continued merges can relink unchanged source memories for normal approval',()=>{
 const parent={id:'p2',title:'先前归纳',summary:'已确认事实',brief:'短版',details:{promises:'赴约'},kind:'long',level:2,status:'active',locked:false,sources:[10,11],selectedFloors:[10,11],parentIds:['a','b']};
 const snapshot=structuredClone(parent);
 assert.deepEqual(recoveryParentMatches([parent],['p2'],[snapshot]),[parent]);
 assert.deepEqual(recoveryParentMatches([parent],['p2'],[]),[]);
 assert.deepEqual(recoveryParentMatches([{...parent,summary:'已被修改'}],['p2'],[snapshot]),[]);
 const continued={...parent,id:'p3',kind:'fixed',level:3};
 assert.deepEqual(recoveryParentMatches([continued],['p3'],[structuredClone(continued)]),[continued]);
});

test('alternative record boundaries reject stray or incomplete content instead of silently dropping it',()=>{
 assert.throws(()=>parseAlternative('<stm4-record><stm4-summary>A</stm4-summary></stm4-record>遗落B','tags'),/未分配/);
 assert.throws(()=>parseAlternative('<stm4-record><stm4-summary>A</stm4-summary><stm4-time>未结束</stm4-record>','tags'),/不完整/);
 assert.throws(()=>parseAlternative('<stm4-record><stm4-unknown>A</stm4-unknown></stm4-record>','tags'),/未知栏目/);
 assert.throws(()=>parseAlternative('=== STM4条目 ===\n遗落A\n摘要：B\n=== STM4结束 ===','plain'),/未分配/);
 assert.equal(parseAlternative('```xml\n<stm4-record><stm4-summary>A</stm4-summary></stm4-record>\n```','tags').memories[0].summary,'A');
});

test('large real-shaped responses retain all summaries with local quote repair',()=>{
 const summaries=Array.from({length:500},(_,i)=>({summary:'事件'+i+'：'+ '事实。'.repeat(500),sources:[i]}));
 const result=parseResponse(JSON.stringify({memories:summaries}));
 assert.equal(result.memories.length,500);assert.equal(result.memories[499].summary,summaries[499].summary);
 assert.equal(parseResponse('{"memories":[{"summary":"持有"铜印"后离开","sources":[101]}]}').memories[0].summary,'持有"铜印"后离开');
});
import {validateKeywordRows} from '../keywords.js';
test('keyword candidates cannot silently map duplicate or unknown IDs to another memory',()=>{
 const items=[{id:'a'},{id:'b'}];
 assert.throws(()=>validateKeywordRows({items:[{id:'b',keywords:['A']},{id:'b',keywords:['B']}]},items),/重复/);
 assert.throws(()=>validateKeywordRows({items:[{id:'other',keywords:['A']}]},items),/未知/);
 assert.deepEqual(validateKeywordRows({items:[{id:'b',keywords:['B']}]},items),[{id:'b',keywords:['B']}]);
});
