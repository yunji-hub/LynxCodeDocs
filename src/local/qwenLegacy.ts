/** Conservative application budgets, not a claim that every old deployment has identical limits. */
export function qwenLegacyProfile(provider:string,model:string){
 if(provider!=='Qwen')return undefined;
 const id=model.toLowerCase().replace(/^qwen\//,'');
 if(/^qwen-(?:turbo|plus|max)-(?:2024-06-24|0624|2024-04-28|0428)$/.test(id)&&!id.startsWith('qwen-plus-'))return {context:8000,input:6000,output:2000,retry:2000};
 if(/^qwen1\.5-[\w.-]+-chat$/.test(id))return {context:32768,input:28000,output:2000,retry:2000};
 if(/^qwen2(?:\.5)?-[\w.-]+-(?:instruct|chat)(?:-1m)?$/.test(id))return {context:32768,input:24576,output:4096,retry:8192};
 if(/^qwen-plus-(?:2024-\d\d-\d\d|2025-0[1-3]-\d\d|0723|0806|0919|1125|1127|1220|0112|0125)$/.test(id))return {context:32768,input:24576,output:4096,retry:8192};
 return undefined;
}

export function legacyOutputBudget(profile:NonNullable<ReturnType<typeof qwenLegacyProfile>>,messages:{content:string}[],requested:number){
 // UTF-8 bytes are a deliberately conservative proxy, not a tokenizer result.
 // Never silently drop requirements, review rules or exclusions to make a request fit.
 const input=messages.reduce((total,message)=>total+new TextEncoder().encode(message.content).length+32,0)+128;
 // A byte estimate cannot prove that real tokens overflow. Keep the full input and
 // let the server validate it instead of rejecting valid multilingual requests.
 if(input>profile.input||profile.context-input<512)return Math.min(requested,profile.output);
 return Math.max(1,Math.min(requested,profile.retry,profile.context-input));
}

/** Only accept an explicit numeric max_tokens range, never unrelated numbers in an error. */
export function reportedOutputLimit(message:string){
 const match=message.match(/max_tokens[^\n]{0,100}?(?:\[\s*1\s*,\s*(\d+)\s*\]|between\s+1\s+and\s+(\d+)|(?:less than or equal to|at most|maximum(?:\s+value)?(?:\s+is)?)\s*[:=]?\s*(\d+))/i);
 const limit=Number(match?.[1]||match?.[2]||match?.[3]);return Number.isInteger(limit)&&limit>=128&&limit<=131072?limit:undefined;
}
