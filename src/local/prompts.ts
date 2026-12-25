import { reportClientError } from './telemetry';
import prompts from './prompts.json';
// Synced from genrev_python test: common/document_prompts.py (c80ff1b).
export const DOCUMENT_SYSTEM_MESSAGE=prompts.document_system+'\n'+prompts.generation_rules;
export function referenceLayout(content:boolean,...materials:unknown[]):string {
 const texts=materials.map(value=>String(value||''));
 if(content){
  const formats=[[/^[ \t]*(?:[-*+]|\d+[.)、])[ \t]+/m,'列表'],[/\|[^\n|]*\|/,'表格'],[/```mermaid/,'图示']] as const;
  const labels=formats.filter(([pattern])=>texts.some(text=>pattern.test(text))).map(([,label])=>label);
  return labels.length?'适合时可采用'+labels.join('、')+'。':'';
 }
 let depth=0;
 for(const text of texts)for(const match of text.matchAll(/^[ \t]*(?:(#{1,9})[ \t]+|(\d+(?:\.\d+)*)(?:[.、 \t]+))/gm))depth=Math.max(depth,match[1]?.length||match[2].split('.').length);
 return depth?`可按需使用${Math.min(depth,3)}级标题结构。`:'';
}
export function chapterContext(rows:Record<string,any>[],chapterId:unknown){
 const visit=(parent:string,path:string[],prefix:string):{parents:string;title:string}|undefined=>{
  const children=rows.filter(row=>String(row.parent_id)===parent);
  for(let index=0;index<children.length;index++){
   const row=children[index],number=prefix?`${prefix}.${index+1}`:String(index+1),title=number+' '+row.title;
   if(String(row.id)===String(chapterId))return {parents:path.join('\n'),title};
   const found=visit(String(row.id),[...path,title],number);if(found)return found;
  }
 };
 return visit('0',[],'');
}
export function renderPrompt(name:keyof typeof prompts,values:Record<string,unknown>){
 const generation=['generate_catalog','generate_catalog_steps','generate_content'].includes(name);
 const inputs=generation?{...values,layout:referenceLayout(name==='generate_content',values.template_info,values.ref_info)}:values;
 const text=prompts[name].replace(/\{\{@(.*?)@\}\}/gs,(_match,key)=>{if(!(key in inputs))throw new Error(`Missing prompt value: ${key}`);return String(inputs[key]??'');});
 return generation?prompts.generation_rules+'\n\n'+text:text;
}
export function sanitizeDocumentContent(value:string){return value.replace(/<(think|analysis|reasoning)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'').replace(/<(think|analysis|reasoning)\b[^>]*>[\s\S]*$/gi,'').trim();}
export const containsDocumentReasoning=(value:string)=>/^\s*(?:thinking process|analy[sz]e the request|drafting strategy|constraint check|final plan|self-correction|思考过程|任务分析|生成规划)\s*[:：]/im.test(value.slice(0,4000));
export async function generateDocumentContent(prompt:string,complete:(prompt:string)=>Promise<string>,preserveDetail=false,limitRetryBudget=preserveDetail?1:2){
 let limitRetries=0,reasoningRetries=0;
 while(true){
  try{
   const instruction=limitRetries&&!preserveDetail ? '\nOutput a complete, concise response. Limit the response to '+(limitRetries===1?'1200':'600')+' words or Chinese characters. Summarize details and finish all sections within this limit.' : '';
   const value=sanitizeDocumentContent(await complete(prompt+instruction));
   if(!containsDocumentReasoning(value))return value;
   if(++reasoningRetries>=2){const error=new Error('模型连续输出思考过程，已拒绝保存 / Model repeatedly returned reasoning; content was not saved');reportClientError('model_response',error,'invalid_format');throw error;}
  }catch(error){if(error instanceof Error&&(error.name==='ModelOutputLimitError'||error.message==='Model output exceeded token limit')&&limitRetries<limitRetryBudget){limitRetries++;continue;}throw error;}
 }
}
export {prompts};
