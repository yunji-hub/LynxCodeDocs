import { reportClientError } from './telemetry';
import { complete, type CompletionOptions } from './model';
import { renderPrompt } from './prompts';
export interface ReviewFinding {chapter_title:string;role_info:string;doc_content:string;correcting_advice:string}
type Row=Record<string,any>;
type Completion=(prompt:string,options?:CompletionOptions)=>Promise<string>;
const MAX_TOKENS=[8192,12288,16384];
const normalize=(value:unknown)=>String(value??'').replace(/&nbsp;|\u00a0/g,' ').replace(/\r\n?/g,'\n').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'').trim();
const compact=(value:unknown)=>normalize(value).replace(/\s/g,'');
export function normalizeForReview(value:unknown):string {
 let text=String(value??'').replace(/\r\n?/g,'\n');if(typeof DOMParser==='undefined')return text;
 return text.replace(/<(table|ul|ol)\b[^>]*>[\s\S]*?<\/\1>/gi,block=>{const doc=new DOMParser().parseFromString(block,'text/html');const table=doc.querySelector('table');if(table){const rows=Array.from(table.rows).map(row=>'| '+Array.from(row.cells).map(cell=>cell.textContent?.trim()||'').join(' | ')+' |');if(rows.length)rows.splice(1,0,'|'+Array.from(table.rows[0].cells).map(()=>'---').join('|')+'|');return '\n'+rows.join('\n')+'\n';}const list=doc.querySelector('ul,ol');return '\n'+Array.from(list?.children||[]).map((li,i)=>(list?.tagName==='OL'?`${i+1}. `:'- ')+(li.textContent||'').trim()).join('\n')+'\n';});
}
export function isStructuralWhitespaceFinding(rule:string,fragment:string){
 if(!/空格|空行|whitespace|spaces?|blank lines?/i.test(rule))return false;
 const lines=fragment.split('\n').filter(line=>line.trim());if(!lines.length)return false;
 const bodies=lines.map(line=>{const match=line.match(/^\s*(?:[-+*]|\d+[.)])\s+(.*)$/);return match?match[1]:null;});
 if(bodies.every(body=>body!==null))return !bodies.some(body=>/ {2,}|\t/.test(body!));
 const cells:string[]=[];for(const line of lines){if((line.match(/\|/g)||[]).length<2)return false;for(const cell of line.trim().replace(/^\||\|$/g,'').split('|')){const body=cell.trim();if(!/^:?-+:?$/.test(body))cells.push(body);}}
 return !cells.some(body=>/ {2,}|\t/.test(body));
}
function matchRule(value:unknown,rules:string[]){const normalized=compact(value);if(!normalized)return '';const exact=rules.find(rule=>compact(rule)===normalized);if(exact)return exact;const candidates=rules.filter(rule=>compact(rule).includes(normalized)||normalized.includes(compact(rule))||rule.split('\n').some(line=>compact(line)&&normalized.includes(compact(line))));return candidates.length===1?candidates[0]:'';}
function parseArray(text:string):Row[]{const raw=text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');const value=JSON.parse(raw);if(!Array.isArray(value)||value.some(item=>!item||typeof item!=='object'||Array.isArray(item)))throw new Error('Expected a JSON object array');return value;}
async function requestArray(prompt:string,call:Completion,system?:string){let last:unknown;for(const maxTokens of MAX_TOKENS){try{return parseArray(await call(prompt,{maxTokens,temperature:0,system}));}catch(error){reportClientError('model_response',error);if(error instanceof Error&&['ModelInputBudgetError','ModelProviderOutputLimitError'].includes(error.name))throw error;last=error;}}throw last;}
export async function reviewDocument(chapters:Row[],rules:Row[],call:Completion=complete):Promise<ReviewFinding[]>{
 const contents=rules.map(rule=>normalize(rule.content||rule.rule_content)).filter(Boolean);
 const rulesText=rules.map((rule,i)=>`【规则${i+1}】\n规则名称：${rule.name||rule.rule_name}\n规则内容：\n${rule.content||rule.rule_content||''}`).join('\n\n');
 const tasks=chapters.map(chapter=>({title:normalize(chapter.title),content:normalizeForReview(chapter.content)})).filter(task=>!['','-','--','—','无','无内容','暂无内容','章节内容','章节内容：','章节内容:'].includes(compact(task.content)));
 if(!contents.length||!tasks.length)return [];
 const findings:ReviewFinding[]=[];let failures=0;let failure:unknown;
 for(let i=0;i<tasks.length;i+=5){const results=await Promise.allSettled(tasks.slice(i,i+5).map(async task=>{const items=await requestArray(renderPrompt('_review_chapter',{chapter_title:task.title,chapter_content:task.content,rules_prompt_text:rulesText}),call);return items.flatMap(item=>{const rule=matchRule(item.role_info,contents);const fragment=String(item.doc_content||'').trim();if(!rule||!fragment||!compact(task.content).includes(compact(fragment))||isStructuralWhitespaceFinding(rule,fragment))return [];return [{chapter_title:task.title,role_info:rule,doc_content:fragment,correcting_advice:String(item.correcting_advice||'').trim()}];});}));for(const result of results){if(result.status==='fulfilled')findings.push(...result.value);else{failures++;failure=result.reason;}}}
 if(failures===tasks.length)throw failure;
 if(!findings.length)return [];
 const items=findings.map((finding,i)=>({...finding,result_id:`result-${i+1}`}));const batches:Row[][]=[];let batch:Row[]=[];let size=0;
 for(const item of items){const chars=JSON.stringify(item).length;if(batch.length&&(batch.length>=20||size+chars>20000)){batches.push(batch);batch=[];size=0;}batch.push(item);size+=chars;}if(batch.length)batches.push(batch);
 const canonical=new Map<string,{issue_group:string;doc_content:string;correcting_advice:string}>();const confirmed:ReviewFinding[]=[];let succeeded=0;
 async function confirm(batch:Row[]):Promise<void>{const source=new Map(batch.map(item=>[item.result_id,item]));let decisions:Row[];
 try{decisions=await requestArray(renderPrompt('_second_pass_review',{'chr(10).join(batch_rules)':Array.from(new Set(batch.map(item=>item.role_info))).join('\n'),consistency_json:JSON.stringify(Array.from(canonical.values())),results_json:JSON.stringify(batch)}),call,'你是审查结果确认程序。禁止输出思考、分析和推理过程，只能输出最终 JSON 数组。');}
 catch(error){if((error as Error)?.name==='ModelOutputLimitError'&&batch.length>1){const middle=Math.floor(batch.length/2);await confirm(batch.slice(0,middle));await confirm(batch.slice(middle));return;}failure=error;return;}
 succeeded++;const seen=new Set<string>();for(const decision of decisions){const original=source.get(decision.result_id);if(!original||seen.has(decision.result_id))continue;seen.add(decision.result_id);if(decision.decision!=='keep'||decision.reason!=='valid_issue'||!String(decision.correcting_advice||'').trim()||!String(decision.issue_group||'').trim())continue;
 const group=String(decision.issue_group).trim();const key=group+'\0'+compact(original.doc_content);const advice=canonical.get(key)?.correcting_advice||String(decision.correcting_advice).trim();canonical.set(key,{issue_group:group,doc_content:compact(original.doc_content),correcting_advice:advice});confirmed.push({chapter_title:original.chapter_title,role_info:original.role_info,doc_content:original.doc_content,correcting_advice:advice});}
 }
 for(const batch of batches)await confirm(batch);
 if(!succeeded)throw failure||new Error('审查复核失败 / Review confirmation failed');
 return confirmed;
}
