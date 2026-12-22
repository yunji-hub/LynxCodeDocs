import assert from 'node:assert/strict';
import { build } from 'esbuild';
const memory=new Map();globalThis.localStorage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)};globalThis.sessionStorage={getItem:()=>null};
const compiled=await build({stdin:{contents:"export * from './src/local/model.ts';export * from './src/local/documentGeneration.ts';",resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const api=await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
let requests=[];
const sse=(content,finish='stop')=>new Response('data: '+JSON.stringify({choices:[{delta:{reasoning_content:'private reasoning',content},finish_reason:finish}]})+'\n\ndata: [DONE]\n\n');
const select=(provider,model)=>{api.selectProvider(provider);api.saveProvider(provider,{apiKey:'test',model,baseUrl:api.PROVIDER_URLS[provider]});requests=[];};
globalThis.fetch=async(url,options)=>{const body=JSON.parse(options.body);requests.push(body);return body.stream?sse('Complete content'):new Response(JSON.stringify({choices:[{message:{content:'Complete content'}}]}));};
for(const name of ['kimi-k2.5','kimi-k2.6','kimi-k2.6-preview']){
 select('Kimi',name);assert.equal(await api.complete('Review',{temperature:0}),'Complete content');assert.deepEqual(requests[0].thinking,{type:'disabled'});assert.equal(requests[0].temperature,undefined);
}
for(const name of ['kimi-k3','kimi-k3.1-pro','kimi-k2.7-code','kimi-k2-thinking']){
 select('Kimi',name);await api.complete('Test',{temperature:0});assert.equal(requests[0].thinking,undefined);assert.equal(requests[0].temperature,undefined);assert.equal(requests[0].max_tokens,16384);
 if(name.startsWith('kimi-k3'))assert.equal(requests[0].reasoning_effort,'low');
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
