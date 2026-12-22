import { complete, readConfig } from './model';
import { generateDocumentContent } from './prompts';
import { modelPolicy } from './modelPolicy';

export async function generateChapterContent(prompt:string,onChunk?:(text:string)=>void,onRetry?:()=>void){
 const config=readConfig();
 const tuned=['Kimi','Qwen'].includes(config.provider||'');
 const policy=modelPolicy(config.provider||'',config.model);
 let attempt=0;
 const request=tuned?prompt+'\nWrite the current chapter as usable professional document content, not an outline or executive summary. Respect any requested length. Explain applicable responsibilities, steps, conditions, exceptions and acceptance criteria in concrete terms. Expand only details supported by the target requirements; mark necessary assumptions as proposals, never invent confirmed facts or numerical evidence. Avoid repetition and unrelated sections.':prompt;
 return generateDocumentContent(request,async text=>{
  const retry=attempt++>0;if(retry)onRetry?.();
  return complete(text,{onChunk,...(tuned?{maxTokens:retry?policy.retryTokens:policy.contentTokens}:{})});
 },tuned);
}
