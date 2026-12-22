import assert from 'node:assert/strict';
import { build } from 'esbuild';
const memory=new Map();globalThis.localStorage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)};globalThis.sessionStorage={getItem:()=>null};
const compiled=await build({stdin:{contents:"export * from './src/local/model.ts';export * from './src/local/documentGeneration.ts';export {prompts} from './src/local/prompts.ts';export {runChapterTasks} from './src/local/chapterTasks.ts';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const api=await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
let requests=[];
const sse=(content,finish='stop')=>new Response('data: '+JSON.stringify({choices:[{delta:{reasoning_content:'private reasoning',content},finish_reason:finish}]})+'\n\ndata: [DONE]\n\n');
const select=(provider,model)=>{api.selectProvider(provider);api.saveProvider(provider,{apiKey:'test',model,baseUrl:api.PROVIDER_URLS[provider]});requests=[];};
globalThis.fetch=async(url,options)=>{const body=JSON.parse(options.body);requests.push(body);return body.stream?sse('Complete content'):new Response(JSON.stringify({choices:[{message:{content:'Complete content'}}]}));};
for(const name of ['kimi-k2.5','kimi-k2.6','kimi-k2.6-preview']){
 select('Kimi',name);assert.equal(await api.complete('Review',{temperature:0}),'Complete content');assert.deepEqual(requests[0].thinking,{type:'disabled'});assert.equal(requests[0].temperature,undefined);
}
for(const name of ['kimi-k3','kimi-k3.1-pro','kimi-k2.7-code','kimi-k2-thinking']){
 select('Kimi',name);await api.complete('Test',{temperature:0});assert.equal(requests[0].thinking,undefined);assert.equal(requests[0].temperature,undefined);assert.equal(requests[0].max_completion_tokens??requests[0].max_tokens,16384);
 if(name.startsWith('kimi-k3')){assert.equal(requests[0].reasoning_effort,'low');assert.equal(requests[0].max_tokens,undefined);}
}
for(const name of ['qwen-plus','qwen-flash','qwen3-32b','qwen3.5-plus','qwen4-max']){
 select('Qwen',name);await api.complete('Test');assert.equal(requests[0].enable_thinking,false,name);
}
for(const name of ['qwen2.5-72b-instruct','qwen3-coder-plus','qwq-plus','qvq-max','qwen3-max-thinking','qwen3.7-max-preview','qwen3.8-2.4t-a95b','future-model']){
 select('Qwen',name);await api.complete('Test');assert.equal(requests[0].enable_thinking,undefined,name);
}
for(const [provider,name] of [['Kimi','kimi-k2.6'],['Qwen','qwen-plus']]){
 select(provider,name);let reset=0;let output='';
 globalThis.fetch=async(url,options)=>{const body=JSON.parse(options.body);requests.push(body);return requests.length===1?sse('partial','length'):sse('Full chapter content');};
 assert.equal(await api.generateChapterContent('Target chapter',chunk=>output+=chunk,()=>{output='';reset++;}),'Full chapter content');
 assert.deepEqual(requests.map(r=>r.max_tokens),[16384,32768]);assert.equal(reset,1);assert.equal(output,'Full chapter content');
 assert.ok(requests.every(r=>!r.messages[1].content.includes('1200')&&!r.messages[1].content.includes('600')));
 select(provider,name);globalThis.fetch=async(url,options)=>{requests.push(JSON.parse(options.body));return sse('partial','length');};
 await assert.rejects(()=>api.generateChapterContent('Target chapter'),/token limit/);assert.equal(requests.length,2,'stop after one expanded-budget retry');
}
console.log('Passed: model-family thinking parameters, fixed sampling, internally streamed responses, chapter budgets, preserved detail and bounded truncation retries.');

select('Kimi','kimi-k2.6');
globalThis.fetch=async(url,options)=>{requests.push(JSON.parse(options.body));return sse('Full content');};
await api.generateChapterContent('Target chapter: write 200 words only.');
assert.ok(requests[0].messages[1].content.includes('write 200 words only.'));
assert.ok(requests[0].messages[1].content.includes('1500'));
assert.equal(requests[0].max_tokens,16384);assert.deepEqual(requests[0].thinking,{type:'disabled'});
select('Kimi','kimi-k2.5');await api.generateChapterContent('Target chapter');assert.ok(!requests[0].messages[1].content.includes('1500'));
console.log('Passed: Kimi 2.6 chapter-depth guidance preserves explicit user length and leaves other models unchanged.');

select('Kimi','kimi-k2.6');await api.generateChapterContent(api.prompts.generation_rules+'\n\nTarget chapter');assert.ok(requests[0].messages[0].content.includes(api.prompts.generation_rules));assert.ok(!requests[0].messages[1].content.includes(api.prompts.generation_rules),'rules occur only in the system message');

select('Kimi','kimi-k2.6');await api.generateCatalogContent(api.prompts.generation_rules+'\n\nTarget document: only three chapters.');
assert.ok(requests[0].messages[1].content.includes('only three chapters.'));
assert.ok(requests[0].messages[1].content.includes('8—12'));
assert.equal(requests[0].max_tokens,8192);assert.deepEqual(requests[0].thinking,{type:'disabled'});
assert.ok(!requests[0].messages[1].content.includes(api.prompts.generation_rules));
select('Kimi','kimi-k2.6');globalThis.fetch=async(url,options)=>{requests.push(JSON.parse(options.body));return requests.length===1?sse('# Partial','length'):sse('# Full catalog');};
assert.equal(await api.generateCatalogContent('Target document'),'# Full catalog');assert.deepEqual(requests.map(r=>r.max_tokens),[8192,16384]);
console.log('Passed: Kimi 2.6 catalog depth guidance, explicit user scope, dedicated catalog system prompt and bounded output retry.');

let running=0,peak=0;const completed=[];
await api.runChapterTasks([1,2,3,4],2,async id=>{running++;peak=Math.max(peak,running);await new Promise(resolve=>setTimeout(resolve,5));completed.push(id);running--;});
assert.equal(peak,2);assert.deepEqual(completed.sort(),[1,2,3,4]);
const started=[];let saved=false;await assert.rejects(()=>api.runChapterTasks([1,2,3,4],2,async id=>{started.push(id);if(id===1)throw Error('failure');await new Promise(resolve=>setTimeout(resolve,10));saved=true;}),/failure/);
assert.deepEqual(started,[1,2]);assert.equal(saved,true);
let rejectTask;const gate=new Promise((resolve,reject)=>{rejectTask=reject;});let finishOther;const other=new Promise(resolve=>{finishOther=resolve;});let returned=false;
const failedRun=api.runChapterTasks([1,2,3],2,async id=>{if(id===1)await gate;else{await other;saved=true;}}).catch(error=>{returned=true;throw error;});
rejectTask(Error('failure'));await new Promise(resolve=>setTimeout(resolve,0));assert.equal(returned,false,'wait for in-flight saves before failure status');finishOther();await assert.rejects(()=>failedRun,/failure/);
console.log('Passed: bounded chapter concurrency and failure handling await in-flight saves.');

select('Kimi','kimi-k2.6');globalThis.fetch=async(url,options)=>{requests.push(JSON.parse(options.body));return sse('# Catalog');};
await api.generateCatalogContent('文档名称：《登录需求文档》');assert.ok(requests[0].messages[1].content.includes('登录输入与校验'));
select('Kimi','kimi-k2.6');await api.generateCatalogContent('文档名称：《库存设计文档》');assert.ok(!requests[0].messages[1].content.includes('以登录需求为例'),'login-specific guidance does not leak to unrelated documents');
console.log('Passed: login-specific catalog detail is scoped to login documents.');

for(const [name,budget] of [['qwen-turbo-0624',2000],['qwen1.5-7b-chat',2000],['qwen2.5-7b-instruct',4096],['qwen-plus-2024-08-06',4096]]){
 select('Qwen',name);globalThis.fetch=async(url,options)=>{requests.push(JSON.parse(options.body));return sse('Complete chapter');};
 await api.generateChapterContent('Target chapter');assert.equal(requests.length,1);assert.equal(requests[0].model,name);assert.equal(requests[0].max_tokens,budget);assert.equal(requests[0].enable_thinking,undefined);
}
select('Qwen','user-selected-private-model');let rawCalls=0;
globalThis.fetch=async(url,options)=>{const body=JSON.parse(options.body);requests.push(body);if(++rawCalls===1)return new Response('max_tokens must be between 1 and 2048',{status:400});return sse('Complete chapter');};
await api.generateChapterContent('Target chapter');assert.deepEqual(requests.map(r=>r.model),['user-selected-private-model','user-selected-private-model']);assert.deepEqual(requests.map(r=>r.max_tokens),[8192,2048]);
requests=[];await api.generateChapterContent('Target chapter');assert.equal(requests.length,1);assert.equal(requests[0].max_tokens,2048,'reuse explicitly reported server limit');
requests=[];globalThis.fetch=async(url,options)=>{requests.push(JSON.parse(options.body));return sse('partial','length');};
await assert.rejects(()=>api.generateChapterContent('Target chapter'),error=>error.name==='ModelProviderOutputLimitError');assert.equal(requests.length,1,'do not regenerate at an unchanged provider cap');
select('Qwen','qwen-turbo-0624');globalThis.fetch=async(url,options)=>{requests.push(JSON.parse(options.body));return new Response('maximum context length exceeded',{status:400});};
await assert.rejects(()=>api.generateChapterContent('Full original requirement '.repeat(1000)),error=>error.name==='ModelInputBudgetError');assert.equal(requests.length,1);assert.ok(requests[0].messages[1].content.includes('Full original requirement '.repeat(1000)),'no silent input trimming');
console.log('Passed: legacy Qwen budgets, explicit server output-limit negotiation, fixed model identity, full input preservation and no repeated calls at provider limits.');

for(const provider of ['Kimi','Qwen']){
 select(provider,provider==='Kimi'?'kimi-k2.6':'qwen2.5-7b-instruct');globalThis.fetch=async(url,options)=>{requests.push(JSON.parse(options.body));return sse('Complete content');};
 await api.complete('Task',{maxTokens:undefined});assert.ok(Number.isInteger(requests[0].max_tokens)&&requests[0].max_tokens>0,'always explicitly send a valid output budget');
}
console.log('Passed: every Kimi/Qwen completion explicitly sends max_tokens.');

for(const [provider,name] of [['Kimi','kimi-k2.6'],['Qwen','qwen-turbo-0624'],['Qwen','qwen2.5-7b-instruct'],['Qwen','unknown-user-model']]){
 for(const budget of [undefined,0,-1,NaN,Infinity,1.5]){
  select(provider,name);globalThis.fetch=async(url,options)=>{requests.push(JSON.parse(options.body));return sse('Complete content');};
  await api.complete('Task',{maxTokens:budget});assert.ok(Number.isInteger(requests[0].max_tokens)&&requests[0].max_tokens>0,name+' budget '+budget);assert.equal(requests[0].model,name);
 }
}
console.log('Passed: explicit max_tokens remains a positive integer for missing, invalid and legacy-model options without model switching.');

for(const [provider,name] of [['Kimi','kimi-k2.6'],['Kimi','kimi-k3.1-pro'],['Qwen','qwen2.5-7b-instruct']]){select(provider,name);globalThis.fetch=async(url,options)=>{requests.push(JSON.parse(options.body));return sse('Complete content');};await api.complete('Task');assert.equal(requests[0].max_input_tokens,undefined,'model input specification is not an invented chat parameter');assert.ok(Number.isInteger(requests[0].max_completion_tokens??requests[0].max_tokens));assert.ok(!(requests[0].max_tokens&&requests[0].max_completion_tokens),'only the supported output limit field is sent');}
