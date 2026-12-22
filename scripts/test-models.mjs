import assert from 'node:assert/strict';
import { build } from 'esbuild';
const memory=new Map();globalThis.localStorage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,v)};globalThis.sessionStorage={getItem:()=>null};
const compiled=await build({entryPoints:['src/local/model.ts'],bundle:true,platform:'node',format:'esm',write:false});
const model=await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
assert.equal(model.PROVIDER_LIST.length,16);
assert.equal(model.hasModelConfiguration(),false,'new users must configure a provider before creating documents');
const base={provider:'Deepseek',baseUrl:'https://api.deepseek.com/v1',model:'deepseek-chat',apiKey:''};
assert.equal(model.hasModelConfiguration(base),false);
assert.equal(model.hasModelConfiguration({...base,apiKey:'test-key'}),true);
assert.equal(model.hasModelConfiguration({...base,apiKey:'   '}),false);
assert.equal(model.hasModelConfiguration({...base,provider:'Ollama',baseUrl:'http://localhost:11434'}),true);
assert.equal(model.hasModelConfiguration({...base,provider:'LMStudio',baseUrl:'http://localhost:1234'}),true);
assert.equal(model.hasModelConfiguration({...base,provider:'OpenAILike'}),true);
assert.equal(model.hasModelConfiguration({...base,provider:'Ollama',model:'  '}),false);
assert.equal(model.hasModelConfiguration({...base,apiKey:'test',baseUrl:'invalid'}),false);

model.selectProvider('Deepseek');model.saveProvider('Deepseek',{apiKey:'deepseek-key',model:'new-model-not-in-catalog'});
model.selectProvider('OpenAI');model.saveProvider('OpenAI',{apiKey:'openai-key',model:'custom-openai'});
model.selectProvider('Deepseek');assert.equal(model.readConfig().apiKey,'deepseek-key');assert.equal(model.readConfig().model,'new-model-not-in-catalog');
let calls=[];globalThis.fetch=async(url,options)=>{calls.push({url:String(url),options});return new Response(JSON.stringify({data:[{id:'new-model-from-provider',name:'New Model'}]}));};
assert.equal((await model.getProviderModels('Deepseek'))[0].name,'new-model-from-provider');assert.equal(calls[0].options.headers.Authorization,'Bearer deepseek-key');
globalThis.fetch=async()=>new Response('',{status:503});assert.ok((await model.getProviderModels('Deepseek')).length>0,'catalog failure must preserve built-in models');
for(const provider of ['Anthropic','Google','Cohere','Ollama','LMStudio','OpenAI','Deepseek','Kimi','Qwen']){
 model.selectProvider(provider);model.saveProvider(provider,{model:'test-model',apiKey:'provider-key'});
 globalThis.fetch=async(url,options)=>{calls.push({url:String(url),options});const data=provider==='Anthropic'?{content:[{type:'text',text:'Result'}]}:provider==='Google'?{candidates:[{content:{parts:[{text:'Result'}]}}]}:provider==='Cohere'?{message:{content:[{text:'Result'}]}}:provider==='Ollama'?{message:{content:'Result'}}:{choices:[{message:{content:'Result'}}]};return new Response(['Kimi','Qwen'].includes(provider)?'data: '+JSON.stringify({choices:[{delta:{content:'Result'}}]})+'\n\ndata: [DONE]\n\n':JSON.stringify(data));};
 assert.equal(await model.complete('Test'),'Result',provider+' completion adapter');
 const request=calls.at(-1);assert.ok(!request.url.includes('provider-key'));
 if(['Kimi','Qwen'].includes(provider)){assert.ok(request.url.startsWith(model.PROVIDER_URLS[provider]));assert.ok(request.url.endsWith('/chat/completions'));assert.equal(request.options.headers.Authorization,'Bearer provider-key');assert.equal(model.hasModelConfiguration(),true);}
 if(provider==='Qwen')assert.equal(JSON.parse(request.options.body).enable_thinking,undefined,'unknown model IDs retain their API defaults');
 if(provider==='Anthropic'){assert.ok(request.url.endsWith('/v1/messages'));assert.equal(request.options.headers['x-api-key'],'provider-key');}
 if(provider==='Google')assert.ok(request.url.includes(':generateContent'));
 if(provider==='Ollama')assert.ok(request.url.endsWith('/api/chat'));
 if(provider==='LMStudio')assert.ok(request.url.endsWith('/v1/chat/completions'));
}
let page=0;globalThis.fetch=async()=>new Response(JSON.stringify(++page===1?{data:[{id:'first'}],has_more:true,last_id:'first'}:{data:[{id:'second'}],has_more:false}));
assert.equal((await model.getProviderModels('Anthropic')).length,2,'load paginated catalogs');
console.log('Passed: provider isolation, custom IDs, live/default catalogs, pagination and provider-specific completion protocols.');

for(const provider of ['Kimi','Qwen']){
 model.selectProvider(provider);model.saveProvider(provider,{apiKey:provider+'-key',baseUrl:'https://custom.example/v1',model:provider==='Kimi'?'kimi-k2.5':'qwen-plus'});
 const liveModel=provider==='Qwen'?'qwen-plus-latest':'kimi-latest';
 globalThis.fetch=async(url,options)=>{calls.push({url:String(url),options});return new Response(options?.method==='POST'?'data: '+JSON.stringify({choices:[{delta:{content:'Result'}}]})+'\n\ndata: [DONE]\n\n':JSON.stringify({data:[{id:liveModel}]}));};
 assert.equal((await model.getProviderModels(provider))[0].name,liveModel);assert.equal(calls.at(-1).url,'https://custom.example/v1/models');
 await model.complete('Test',{temperature:0.7});assert.equal(calls.at(-1).url,'https://custom.example/v1/chat/completions');
 if(provider==='Kimi'){const body=JSON.parse(calls.at(-1).options.body);assert.deepEqual(body.thinking,{type:'disabled'});assert.equal(body.temperature,undefined);}
 globalThis.fetch=async()=>new Response('',{status:503});assert.ok((await model.getProviderModels(provider)).length>0);
}
console.log('Passed: Kimi/Qwen endpoints, saved keys, live catalog fallback and non-thinking completion.');

globalThis.fetch=async()=>new Response(JSON.stringify({data:['deepseek-v4.1-flash','MiniMax/MiniMax-M4','qwen4-35b-a3b','glm-5.4','Qwen/Qwen3-32B','qwq-plus','qwen-embedding-v4'].map(id=>({id}))}));
assert.deepEqual((await model.getProviderModels('Qwen')).map(m=>m.name),['qwen4-35b-a3b','Qwen/Qwen3-32B','qwq-plus'],'Qwen catalog excludes other vendors and embeddings');
globalThis.fetch=async()=>new Response(JSON.stringify({data:[{id:'deepseek-chat'}]}));
assert.ok((await model.getProviderModels('Qwen')).every(m=>m.name.startsWith('qwen')),'use built-in Qwen models when no matching models are returned');
console.log('Passed: Qwen model-family filtering and empty filtered catalog fallback.');
