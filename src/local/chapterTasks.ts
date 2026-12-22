/** Bounded workers settle in-flight saves before the document status is finalized. */
export async function runChapterTasks<T>(rows:T[],concurrency:number,task:(row:T)=>Promise<void>){
 let next=0,failed=false;
 const results=await Promise.allSettled(Array.from({length:Math.min(rows.length,Math.max(1,Math.floor(concurrency)))},async()=>{
  while(!failed&&next<rows.length){const row=rows[next++];try{await task(row);}catch(error){failed=true;throw error;}}
 }));
 const failure=results.find((result):result is PromiseRejectedResult=>result.status==='rejected');if(failure)throw failure.reason;
}
