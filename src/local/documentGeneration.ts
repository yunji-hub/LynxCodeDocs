import { complete, readConfig } from './model';
import { generateDocumentContent, prompts } from './prompts';
import { modelPolicy } from './modelPolicy';

export async function generateChapterContent(prompt:string,onChunk?:(text:string)=>void,onRetry?:()=>void,onModel?:(model:string,label?:string)=>void){
 const config=readConfig();
 const tuned=['Kimi','Qwen'].includes(config.provider||'');
 const policy=modelPolicy(config.provider||'',config.model);
 let attempt=0;
 const kimi26=config.provider==='Kimi'&&/^kimi-k2\.6(?:$|-)/i.test(config.model);
 // The shared rules remain in the system message; do not repeat them in K2.6's user input.
 const input=(kimi26||policy.legacy)&&prompt.startsWith(prompts.generation_rules+'\n\n')?prompt.slice(prompts.generation_rules.length+2):prompt;
 const detailInstruction=kimi26?'\n【本章节交付标准】\n遵循目标文档的语言、格式及用户明确要求的篇幅。没有篇幅要求时：功能设计、实施方案、业务流程、测试方案等综合章节应充分展开，中文通常以约1500—2500字作为参考尺度，英文以约800—1400词作为参考尺度；术语、标识、编写目的等简单章节按实际需要简写。不把参考尺度当作硬性字数，不为凑数重复、编造事实或扩写其他章节。\n针对本章节适用的内容说明目标与边界、对象与职责、输入与前提、执行步骤、规则和异常处理、输出与验收方式；不适用的维度直接省略。每个要点给出可执行的说明，而不是只列名称或一句口号。必要的示例须明确为示例，未经确认的方案须明确为建议。表格和图示只辅助说明，不代替必要的正文，也不要为已有图表再次重复整段说明。直接交付完整正文，不输出提纲、写作计划、思考过程或“后续补充”等占位内容。': '';
 const request=kimi26?input+detailInstruction:policy.legacy?input+'\n围绕当前章节直接输出完整、可执行的正文。优先覆盖需求明确要求的规则、处理步骤和验收条件；用简洁自然段或列表展开，不重复背景和标题，不编造业务事实，不输出思考过程。用户规定的篇幅和范围优先，在可用输出预算内完成本章节。':tuned?input+'\nWrite the current chapter as usable professional document content, not an outline or executive summary. Respect any requested length. Explain applicable responsibilities, steps, conditions, exceptions and acceptance criteria in concrete terms. Expand only details supported by the target requirements; mark necessary assumptions as proposals, never invent confirmed facts or numerical evidence. Avoid repetition and unrelated sections.':prompt;
 return generateDocumentContent(request,async text=>{
  const retry=attempt++>0;if(retry)onRetry?.();
  return complete(text,{onChunk,onModel,...(tuned?{maxTokens:retry?policy.retryTokens:policy.contentTokens}:{})});
 },tuned,policy.legacy&&policy.legacy.output===policy.legacy.retry?0:undefined);
}

export async function generateCatalogContent(prompt:string,onModel?:(model:string,label?:string)=>void){
 const config=readConfig();
 const legacy=modelPolicy(config.provider||'',config.model).legacy;
 if(legacy){const input=prompt.startsWith(prompts.generation_rules+'\n\n')?prompt.slice(prompts.generation_rules.length+2):prompt;return generateDocumentContent(input+'\n仅输出最多三级 Markdown 标题，按需求覆盖范围细分可独立撰写的主题。用户的章节数量和排除项优先，不添加无关功能，不输出正文或解释。',text=>complete(text,{onModel,maxTokens:legacy.output,system:'只输出符合目标文档需求的 Markdown 目录标题。\n'+prompts.generation_rules}),true,0);}
 if(config.provider!=='Kimi'||!/^kimi-k2\.6(?:$|-)/i.test(config.model))return generateDocumentContent(prompt,text=>complete(text,{onModel}));
 const input=prompt.startsWith(prompts.generation_rules+'\n\n')?prompt.slice(prompts.generation_rules.length+2):prompt;
 const instruction='\n【目录完整性与粒度】\n用户指定的章节数量、标题层级和业务范围优先，不得为增加数量突破排除项。用户未限定规模时，完整的设计方案、需求文档、实施方案、测试方案等综合文档通常以8—12个一级章节作为参考，根据实际范围增减；有独立内容可写的主要章节通常拆分3—5个二级章节，复杂功能或流程必要时展开三级。范围明确的单点专题通常参考6—8个一级章节，将核心功能需求细分为可独立撰写和验收的二三级章节，通常参考20—35个末级主题；实际按需求范围调整，不能把参考数量当作硬性下限。简单说明和标准规定结构的文档按实际需要组织，不机械套用数量。\n按需求逐项检查覆盖情况，避免仅输出几个笼统标题。以可独立撰写和验收的主题作为末级章节，不把同一内容换名称反复拆分，不添加未经需求确认的业务功能。层级最多三级，不输出正文、写作说明、总结或编号。\n以登录需求为例，应按需区分登录输入与校验、身份认证结果、登录状态与会话、退出及失效、异常提示和验收条件；核心章节不要仅用一个笼统标题概括所有处理细节。对于仅有文档名称的简略需求，按通用写作维度细化，不把短信、扫码、第三方登录、多因素认证等未确认机制写成既定功能。不重复编写功能要求和业务流程章节的相同要点。';
 const topicStart=instruction.indexOf('\n以登录需求为例');
 const scopedInstruction=/文档名称：《[^》]*登录/.test(input)?instruction:instruction.slice(0,topicStart);
 let attempt=0;
 return generateDocumentContent(input+scopedInstruction,text=>complete(text,{onModel,maxTokens:attempt++?16384:8192,system:'你是专业文档目录架构师。只输出符合用户目标、文档类型和需求范围的 Markdown 目录标题，不输出正文或思考过程。\n'+prompts.generation_rules}),true);
}
