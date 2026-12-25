import { modelDisplayName } from './modelDisplay';
import { reportClientError, observeClientOperation } from './telemetry';
import { beginGeneration } from './generationGuard';
import { modelPolicy } from './modelPolicy';
import { legacyOutputBudget, reportedOutputLimit } from './qwenLegacy';
import { DOCUMENT_SYSTEM_MESSAGE, sanitizeDocumentContent } from './prompts';
﻿import catalog from './providers.json';
import { fetchProviderModels, uniqueModels, type ModelInfo } from './modelCatalog';
export const PROVIDER_LIST = catalog;
export const PROVIDER_URLS:Record<string,string> = {Anthropic:'https://api.anthropic.com/v1',OpenAI:'https://api.openai.com/v1',Google:'https://generativelanguage.googleapis.com/v1beta',Cohere:'https://api.cohere.com/v2',OpenRouter:'https://openrouter.ai/api/v1',Groq:'https://api.groq.com/openai/v1',HuggingFace:'https://router.huggingface.co/v1',xAI:'https://api.x.ai/v1',Deepseek:'https://api.deepseek.com/v1',Mistral:'https://api.mistral.ai/v1',Together:'https://api.together.xyz/v1',Kimi:'https://api.moonshot.cn/v1',Qwen:'https://dashscope.aliyuncs.com/compatible-mode/v1',Ollama:'http://localhost:11434',LMStudio:'http://localhost:1234',OpenAILike:''};
export const CUSTOM_URL_PROVIDERS=['Ollama','LMStudio','OpenAILike'];
const reportedLimits=new Map<string,number>();
export interface ModelConfig {modelLabel?:string;provider?:string;baseUrl:string;apiKey:string;model:string}
interface Settings {provider:string;providers:Record<string,{baseUrl:string;apiKey:string;model:string}>}
function json(key:string,fallback:any){try{return JSON.parse(localStorage.getItem(key)||'null')||fallback}catch{return fallback}}
export function readSettings():Settings {
 const settings=json('genrev-model-settings',null);if(settings)return settings;
 const legacy=json('genrev-model-preferences',{});
 const provider=legacy.baseUrl?'OpenAILike':'Anthropic';
 return {provider,providers:{[provider]:{baseUrl:legacy.baseUrl||PROVIDER_URLS[provider],model:legacy.model||PROVIDER_LIST.find(p=>p.name===provider)?.staticModels[0]?.name||'',apiKey:sessionStorage.getItem('genrev-api-key')||''}}};
}
export function readProvider(provider:string){return readSettings().providers[provider]||{baseUrl:PROVIDER_URLS[provider]||'',apiKey:'',model:PROVIDER_LIST.find(p=>p.name===provider)?.staticModels[0]?.name||''}}
export function selectProvider(provider:string){const settings=readSettings();settings.provider=provider;settings.providers[provider]??=readProvider(provider);localStorage.setItem('genrev-model-settings',JSON.stringify(settings));}
export function saveProvider(provider:string,patch:Partial<Omit<ModelConfig,'provider'>>){const settings=readSettings();settings.providers[provider]={...readProvider(provider),...patch};localStorage.setItem('genrev-model-settings',JSON.stringify(settings));}
export function readConfig():ModelConfig {const provider=readSettings().provider,config=readProvider(provider);return {provider,...config,modelLabel:modelDisplayName(provider,config.model,PROVIDER_LIST.find(p=>p.name===provider)?.staticModels.find(m=>m.name===config.model)?.label)}}
export function hasModelConfiguration(config:ModelConfig=readConfig()):boolean {
 if(!config.model?.trim() || !config.baseUrl?.trim())return false;
 try{if(!['http:','https:'].includes(new URL(config.baseUrl).protocol))return false;}catch{return false;}
 return CUSTOM_URL_PROVIDERS.includes(config.provider||'OpenAILike') || !!config.apiKey?.trim();
}
export function saveConfig(config:ModelConfig){const provider=config.provider||'OpenAILike';selectProvider(provider);saveProvider(provider,config)}
export function providerBase(provider:string,baseUrl:string){const base=baseUrl.replace(/\/+$/,'');return provider==='LMStudio'&&!base.endsWith('/v1')?base+'/v1':base;}
export async function getProviderModels(provider:string):Promise<ModelInfo[]>{
 const config=readProvider(provider);const fallback=PROVIDER_LIST.find(p=>p.name===provider)?.staticModels||[];
 try{
 let models:ModelInfo[];
 if(['Ollama','LMStudio','OpenAILike','OpenRouter'].includes(provider)){
 const base=providerBase(provider,config.baseUrl);if(!base)return fallback;
 const url=base+(provider==='Ollama'?'/api/tags':'/models');
 const response=await fetch(url,{headers:config.apiKey?{Authorization:`Bearer ${config.apiKey}`}:{},signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw new Error('Catalog HTTP '+response.status);const data=await response.json();const rows=data.data||data.models;if(!Array.isArray(rows))throw new Error('Invalid model catalog');
 models=rows.map((r:any)=>({name:r.id||r.name,label:r.display_name||r.name||r.id,provider}));
 }else models=await fetchProviderModels(provider,config.apiKey,['Kimi','Qwen'].includes(provider)?config.baseUrl:undefined);
 return models.length?uniqueModels(models):fallback;
 }catch(error){reportClientError('model_request',error);return fallback;}
}
export interface CompletionOptions {onModel?:(model:string,label?:string)=>void;system?:string;maxTokens?:number;temperature?:number;onChunk?:(text:string)=>void}
export async function complete(prompt:string,options:CompletionOptions={}):Promise<string>{
 const config=readConfig(),policy=modelPolicy(config.provider||'',config.model);
 options={maxTokens:policy.kimiReasoning||policy.qwenReasoning?16384:8192,...options};
 const finish=beginGeneration();
 try{return await requestCompletion(prompt,options);}catch(error){
  try {const text=error instanceof Error?error.message:'';
   reportClientError(/^Model HTTP/.test(text)?'model_request':'model_response',error);
  } catch {}
  throw error;
 }finally{finish();}
}
async function requestCompletion(prompt:string,options:CompletionOptions):Promise<string>{
 const config=readConfig();if(!config.model||!config.baseUrl)throw new Error('请先配置模型 / Configure your model first');
 const provider=config.provider||'OpenAILike';const base=providerBase(provider,config.baseUrl);let endpoint=base+'/chat/completions';let headers:Record<string,string>={'Content-Type':'application/json',...(config.apiKey?{Authorization:`Bearer ${config.apiKey}`}:{})};let body:any={model:config.model,messages:[{role:'system',content:options.system||DOCUMENT_SYSTEM_MESSAGE},{role:'user',content:prompt}],stream:false};
 if(provider==='Anthropic'){endpoint=base+'/messages';headers={'Content-Type':'application/json','x-api-key':config.apiKey,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'};body={model:config.model,max_tokens:options.maxTokens||8000,system:options.system||DOCUMENT_SYSTEM_MESSAGE,messages:[{role:'user',content:prompt}]};}
 if(provider==='Google'){endpoint=base+'/models/'+encodeURIComponent(config.model)+':generateContent';headers={'Content-Type':'application/json','x-goog-api-key':config.apiKey};body={systemInstruction:{parts:[{text:options.system||DOCUMENT_SYSTEM_MESSAGE}]},contents:[{role:'user',parts:[{text:prompt}]}]};}
 if(provider==='Cohere')endpoint=base+'/chat';
 if(provider==='Ollama'){endpoint=base+'/api/chat';body.think=false;}
 if(options.maxTokens){if(provider==='Google')body.generationConfig={maxOutputTokens:options.maxTokens};else if(provider==='Ollama')body.options={num_predict:options.maxTokens};else body[provider==='OpenAI'&&/^(o[1-9]|gpt-5)/.test(config.model)?'max_completion_tokens':'max_tokens']=options.maxTokens;}
 if(options.temperature!==undefined){if(provider==='Google')body.generationConfig={...body.generationConfig,temperature:options.temperature};else if(provider==='Ollama')body.options={...body.options,temperature:options.temperature};else body.temperature=options.temperature;}
 if(provider==='Deepseek')body.thinking={type:'disabled'};
 const policy=modelPolicy(provider,config.model);
 if(policy.stream&&(!Number.isInteger(body.max_tokens)||body.max_tokens<=0))body.max_tokens=policy.legacy?.output??(policy.kimiReasoning||policy.qwenReasoning?16384:8192);
 if(policy.legacy)body.max_tokens=legacyOutputBudget(policy.legacy,body.messages,body.max_tokens);
 if(policy.qwenHybrid)body.enable_thinking=false;
 if(policy.kimiHybrid)body.thinking={type:'disabled'};
 if(policy.kimiHybrid||policy.kimiReasoning)delete body.temperature;
 if(policy.kimiReasoning&&/^kimi-k3(?:[.-]|$)/i.test(config.model))body.reasoning_effort='low';
 // K3's official API deprecates max_tokens in favor of max_completion_tokens.
 if(provider==='Kimi'&&/^kimi-k3(?:[.-]|$)/i.test(config.model)){body.max_completion_tokens=body.max_tokens;delete body.max_tokens;}
 if(policy.stream)body.stream=true;
 if(options.onChunk){body.stream=true;if(provider==='Google')endpoint=endpoint.replace(':generateContent',':streamGenerateContent')+'?alt=sse';}
 const url=new URL(endpoint);if(!['http:','https:'].includes(url.protocol))throw new Error('Invalid model URL');
 const capKey=endpoint+'\0'+config.model;
 if(provider==='Qwen'&&reportedLimits.has(capKey))body.max_tokens=Math.min(body.max_tokens||8192,reportedLimits.get(capKey)!);
 const signal=AbortSignal.timeout(180000);
 const send=()=>observeClientOperation('model_request',()=>fetch(url,{method:'POST',headers,body:JSON.stringify(body),signal}));
 try{options.onModel?.(config.model,config.modelLabel);}catch{}
 let response=await send();
 if(!response.ok){
  const detail=await response.text();const limit=provider==='Qwen'&&response.status===400?reportedOutputLimit(detail):undefined;
  if(limit&&body.max_tokens>limit){body.max_tokens=limit;reportedLimits.set(capKey,limit);response=await send();}
  else {const error=new Error(`Model HTTP ${response.status}: ${detail.slice(0,300)}`);if(provider==='Qwen'&&response.status===400&&/context.{0,30}(length|limit|exceed)|input.{0,30}(length|tokens?).{0,30}(limit|exceed|maximum)|max_input_tokens/i.test(detail))error.name='ModelInputBudgetError';throw error;}
 }
 if(!response.ok)throw new Error(`Model HTTP ${response.status}: ${(await response.text()).slice(0,300)}`);
 const outputLimitError=()=>{const capped=provider==='Qwen'&&((reportedLimits.has(capKey)&&body.max_tokens>=reportedLimits.get(capKey)!)||(!!policy.legacy&&body.max_tokens>=policy.legacy.retry));const error=new Error(capped?'Model output exceeded token limit at provider maximum; narrow the chapter scope while retaining the selected model.':'Model output exceeded token limit');error.name=capped?'ModelProviderOutputLimitError':'ModelOutputLimitError';return error;};
 if(body.stream){
 if(!response.body)reportClientError('model_response',new Error('Missing response body'),'invalid_format');
 const reader=response.body!.getReader();const decoder=new TextDecoder();let buffer='',result='';
 const consume=(line:string)=>{line=line.trim();if(line.startsWith('data:'))line=line.slice(5).trim();else if(provider!=='Ollama')return;if(!line||line==='[DONE]')return;const d=JSON.parse(line);if(d.error){const error=new Error(JSON.stringify(d.error));reportClientError('model_response',error,'invalid_format');throw error;}if(d.choices?.[0]?.delta?.refusal||d.candidates?.[0]?.finishReason==='SAFETY')reportClientError('model_response',new Error('Refused'),'refused');if(d.choices?.[0]?.finish_reason==='length'||d.stop_reason==='max_tokens'||d.delta?.stop_reason==='max_tokens'||d.candidates?.[0]?.finishReason==='MAX_TOKENS')throw outputLimitError();const chunk=d.choices?.[0]?.delta?.content||d.delta?.text||d.delta?.message?.content?.text||d.message?.content||d.candidates?.[0]?.content?.parts?.filter((p:any)=>!p.thought).map((p:any)=>p.text||'').join('')||'';if(chunk){result+=chunk;options.onChunk?.(chunk);}};
 try{while(true){const {done,value}=await observeClientOperation('model_response',()=>reader.read());buffer+=decoder.decode(value,{stream:!done});const lines=buffer.split('\n');buffer=lines.pop()||'';for(const line of lines)consume(line);if(done){if(buffer)consume(buffer);break;}}}finally{reader.releaseLock();}if(!sanitizeDocumentContent(result).trim())reportClientError('model_response',new Error('Empty model response'),'empty');return sanitizeDocumentContent(result);
 }
 const data=await response.json();if(data?.error)reportClientError('model_response',new Error('Provider error payload'),'invalid_format');if(data?.choices?.[0]?.message?.refusal||data?.promptFeedback?.blockReason||data?.candidates?.[0]?.finishReason==='SAFETY')reportClientError('model_response',new Error('Refused'),'refused');if(data.choices?.[0]?.finish_reason==='length'||data.candidates?.[0]?.finishReason==='MAX_TOKENS'||data.stop_reason==='max_tokens'){throw outputLimitError();}const content=provider==='Anthropic'?data.content?.filter((p:any)=>p.type==='text').map((p:any)=>p.text).join(''):provider==='Google'?data.candidates?.[0]?.content?.parts?.map((p:any)=>p.text||'').join(''):provider==='Cohere'?data.message?.content?.map((p:any)=>p.text||'').join(''):provider==='Ollama'?data.message?.content:data.choices?.[0]?.message?.content;
 if(typeof content!=='string')throw new Error('Invalid model response');if(!sanitizeDocumentContent(content).trim())reportClientError('model_response',new Error('Empty model response'),'empty');return sanitizeDocumentContent(content);
}
