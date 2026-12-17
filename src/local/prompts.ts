import prompts from './prompts.json';
// Synced from genrev_python test: common/document_prompts.py (270f335).
export const DOCUMENT_SYSTEM_MESSAGE=prompts.document_system+'\n'+prompts.generation_rules;
export function referenceHints(material:unknown):string {
 if(!material)return '';
 const text=String(material);
 const dimensions=[...new Set(text.match(/项目背景|编写目的|适用范围|术语定义|需求分析|总体设计|详细设计|系统架构|业务流程|功能设计|接口设计|数据设计|安全设计|部署方案|验收标准|前置条件|输入参数|输出参数|处理逻辑|操作步骤|预期结果|异常处理|附录/g)||[])];
 const hints=dimensions.length?['组织维度包括'+dimensions.join('、')]:[];
 let depth=0;
 for(const match of text.matchAll(/^[ \t]*(?:(#{1,9})[ \t]+|(\d+(?:\.\d+)*)(?:[.、 \t]+))/gm))depth=Math.max(depth,match[1]?.length||match[2].split('.').length);
 if(depth)hints.push(`原文有${Math.min(depth,9)}级标题`);
 if(/^[ \t]*[-*+]\s+/m.test(text))hints.push('分点列举');
 if(/\|[^\n|]*\|/.test(text))hints.push('表格');
 if(text.includes('```mermaid'))hints.push('图示');
 return hints.join('，');
}
export function renderPrompt(name:keyof typeof prompts,values:Record<string,unknown>){
 const generation=['generate_catalog','generate_catalog_steps','generate_content'].includes(name);
 const inputs=generation?{...values,template_info:referenceHints(values.template_info),ref_info:referenceHints(values.ref_info)}:values;
 const text=prompts[name].replace(/\{\{@(.*?)@\}\}/gs,(_match,key)=>{if(!(key in inputs))throw new Error(`Missing prompt value: ${key}`);return String(inputs[key]??'');});
 return generation?prompts.generation_rules+'\n\n'+text:text;
}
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
