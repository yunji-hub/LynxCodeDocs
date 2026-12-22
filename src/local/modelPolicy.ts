/** Official chat-completion families only; unknown model IDs retain API defaults. */
export function modelPolicy(provider:string,model:string){
 const id=model.toLowerCase().replace(/^qwen\//,'');
 const kimiHybrid=provider==='Kimi'&&/^kimi-k2\.[56](?:$|-)/.test(id);
 const kimiReasoning=provider==='Kimi'&&/^kimi-(?:k3(?:[.-]|$)|k2\.7-code(?:$|-)|k2-thinking(?:$|-))/.test(id);
 const qwenReasoning=provider==='Qwen'&&(/^(qwq|qvq)(?:$|-)|thinking/.test(id)||/^qwen3\.8-2\.4t-a95b(?:$|-)|^qwen3\.7-max-(?:preview|2026-05-17)$/.test(id));
 const qwenHybrid=provider==='Qwen'&&!qwenReasoning&&!/(instruct|coder|math|omni)/.test(id)&&/^(qwen[34](?:[.-]|$)|qwen-(?:plus|flash)(?:$|-))/.test(id);
 const longContent=kimiHybrid||kimiReasoning||qwenHybrid||qwenReasoning;
 return {kimiHybrid,kimiReasoning,qwenHybrid,qwenReasoning,contentTokens:longContent?16384:8192,retryTokens:longContent?32768:8192,stream:provider==='Kimi'||provider==='Qwen'};
}
