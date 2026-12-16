import prompts from './prompts.json';
export const DOCUMENT_SYSTEM_MESSAGE=prompts.document_system;
export function renderPrompt(name:keyof typeof prompts,values:Record<string,unknown>){return prompts[name].replace(/\{\{@(.*?)@\}\}/gs,(_match,key)=>{if(!(key in values))throw new Error(`Missing prompt value: ${key}`);return String(values[key]??'');});}
export function sanitizeDocumentContent(value:string){return value.replace(/<(think|analysis|reasoning)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'').replace(/<(think|analysis|reasoning)\b[^>]*>[\s\S]*$/gi,'').trim();}
export const containsDocumentReasoning=(value:string)=>/^\s*(?:thinking process|analy[sz]e the request|drafting strategy|constraint check|final plan|self-correction|思考过程|任务分析|生成规划)\s*[:：]/im.test(value.slice(0,4000));
export async function generateDocumentContent(prompt:string,complete:(prompt:string)=>Promise<string>){
 let limitRetries=0,reasoningRetries=0;
 while(true){
  try{
   const instruction=limitRetries ? '\nOutput a complete, concise response. Limit the response to '+(limitRetries===1?'1200':'600')+' words or Chinese characters. Summarize details and finish all sections within this limit.' : '';
   const value=sanitizeDocumentContent(await complete(prompt+instruction));
   if(!containsDocumentReasoning(value))return value;
   if(++reasoningRetries>=2)throw new Error('模型连续输出思考过程，已拒绝保存 / Model repeatedly returned reasoning; content was not saved');
  }catch(error){if(error instanceof Error&&(error.name==='ModelOutputLimitError'||error.message==='Model output exceeded token limit')&&limitRetries<2){limitRetries++;continue;}throw error;}
 }
}
export {prompts};
