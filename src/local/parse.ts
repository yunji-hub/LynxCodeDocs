import { observeClientOperation } from './telemetry';
import * as CFB from 'cfb';
// MS-DOC (Word 97–2003): decode the main-story piece table inside an MS-CFB container.
export function extractLegacyDoc(bytes:Uint8Array):string {
 const fail=()=>new Error('无法解析此 DOC 文件，请另存为 DOCX 后重试 / Cannot parse this DOC; save it as DOCX and retry');
 try {
 const container=CFB.read(bytes,{type:'array'});
 const get=(name:string)=>{const entry=CFB.find(container,name);if(!entry?.content)throw fail();return new Uint8Array(entry.content as Uint8Array);};
 const word=get('WordDocument');const fib=new DataView(word.buffer,word.byteOffset,word.byteLength);
 if(fib.getUint16(0,true)!==0xa5ec||fib.getUint16(2,true)<0x00c1)throw fail();
 const flags=fib.getUint16(10,true);if(flags&0x8100)throw fail();
 const table=get(flags&0x200?'1Table':'0Table');const view=new DataView(table.buffer,table.byteOffset,table.byteLength);
 let offset=fib.getUint32(0x1a2,true);const limit=offset+fib.getUint32(0x1a6,true);if(limit>table.length)throw fail();
 while(offset<limit&&table[offset]===1){offset+=3+view.getUint16(offset+1,true);}
 if(table[offset++]!==2)throw fail();const length=view.getUint32(offset,true);offset+=4;
 const count=(length-4)/12;if(!Number.isInteger(count)||count<1||offset+length>table.length)throw fail();
 const bodyLength=fib.getUint32(0x4c,true);const result:string[]=[];
 for(let i=0;i<count;i++){
 const start=view.getUint32(offset+i*4,true);const end=Math.min(view.getUint32(offset+(i+1)*4,true),bodyLength);if(start>=bodyLength)break;if(end<start)throw fail();
 const address=view.getUint32(offset+(count+1)*4+i*8+2,true);const compressed=!!(address&0x40000000);const position=(address&0x3fffffff)/(compressed?2:1);const size=(end-start)*(compressed?1:2);
 if(!Number.isInteger(position)||position+size>word.length)throw fail();result.push(new TextDecoder(compressed?'windows-1252':'utf-16le').decode(word.subarray(position,position+size)));
 }
 return result.join('').replace(/\x13[^\x14\x15]*\x14/g,'').replace(/\x13[^\x15]*\x15/g,'').replace(/[\x13-\x15]/g,'').replace(/\r\n?/g,'\n').replace(/\x07/g,'\t').replace(/[\x0b\x0c]/g,'\n').replace(/[\x00-\x08\x0e-\x1f]/g,'').trim();
 }catch{throw fail();}
}
async function parseDocumentBytesUnsafe(bytes:Uint8Array,name:string):Promise<string>{
 if(bytes.length>=1024*1024)throw new Error('文件大小必须小于1MB / File must be smaller than 1 MB');
 if(!bytes.length)return '';
 if(/\.doc$/i.test(name))return extractLegacyDoc(bytes);
 if(/\.docx$/i.test(name)){const mammoth=await import('mammoth');const copy=Uint8Array.from(bytes);return (await mammoth.extractRawText({arrayBuffer:copy.buffer})).value;}
 if(/\.(md|markdown|txt|csv|json|html)$/i.test(name))return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 throw new Error('不支持的文件格式 / Unsupported file format');
}
export function parseDocumentBytes(bytes:Uint8Array,name:string):Promise<string>{return observeClientOperation('import',()=>parseDocumentBytesUnsafe(bytes,name));}
export async function parseLocalDocumentFile(file:File){return observeClientOperation('import',async()=>parseDocumentBytes(new Uint8Array(await file.arrayBuffer()),file.name));}
