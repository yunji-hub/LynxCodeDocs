import { observeClientOperation } from './telemetry';
import service from './service';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { Document, patchDocument, PatchType, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun, ExternalHyperlink, HeadingLevel, WidthType, LevelFormat, AlignmentType, type IParagraphOptions, type IRunOptions } from 'docx';
type Block=Paragraph|Table;
type Inline=TextRun|ImageRun|ExternalHyperlink;
type MutableRun={-readonly [K in keyof IRunOptions]:IRunOptions[K]};
const headingLevels=[HeadingLevel.HEADING_1,HeadingLevel.HEADING_2,HeadingLevel.HEADING_3,HeadingLevel.HEADING_4,HeadingLevel.HEADING_5,HeadingLevel.HEADING_6];
function color(value:string){const hex=value.match(/^#([a-f\d]{3}|[a-f\d]{6})$/i);if(hex)return hex[1].length===3?hex[1].split('').map(c=>c+c).join(''):hex[1];const rgb=value.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/i);return rgb?rgb.slice(1).map(n=>Math.min(255,Number(n)).toString(16).padStart(2,'0')).join(''):undefined;}
export async function buildDocumentExport(name:string,chapters:any[],htmlMap:Record<string,string>={},word=true){
 const numbering:any[]=[];let listId=0;
 function inline(node:Node,style:IRunOptions={}):Inline[]{
  if(node.nodeType===3)return [new TextRun({...style,text:node.textContent||''})];if(node.nodeType!==1)return [];
  const el=node as HTMLElement;const tag=el.tagName.toLowerCase();if(tag==='br')return [new TextRun({...style,break:1})];
  const next:MutableRun={...style};if(['b','strong'].includes(tag))next.bold=true;if(['i','em'].includes(tag))next.italics=true;if(tag==='u')next.underline={};if(['s','del','strike'].includes(tag))next.strike=true;if(tag==='code')next.font='Consolas';if(tag==='sub')next.subScript=true;if(tag==='sup')next.superScript=true;if(el.style.fontFamily)next.font=el.style.fontFamily.split(',')[0].replace(/[\"']/g,'');if(el.style.fontSize){const size=parseFloat(el.style.fontSize);if(Number.isFinite(size))next.size=Math.round(size*(el.style.fontSize.endsWith('px')?1.5:2));}if(el.style.color)next.color=color(el.style.color);if(el.style.backgroundColor)next.shading={fill:color(el.style.backgroundColor)};
  if(tag==='img'){
   const src=el.getAttribute('data-export-src')||el.getAttribute('src')||'';const match=src.match(/^data:image\/(png|jpe?g|gif|bmp);base64,([\s\S]+)$/i);if(!match)return [new TextRun({text:el.getAttribute('alt')||''})];
   const bytes=Uint8Array.from(atob(match[2]),c=>c.charCodeAt(0));let width=Number(el.getAttribute('width'))||480,height=Number(el.getAttribute('height'))||280;
   if(match[1].toLowerCase()==='png'&&bytes.length>=24){const view=new DataView(bytes.buffer);const w=view.getUint32(16),h=view.getUint32(20);if(w&&h){width=Math.min(w,553);height=width*h/w;}}
   const scale=Math.min(1,553/width,930/height);width*=scale;height*=scale;
   return [new ImageRun({type:match[1].toLowerCase().startsWith('jp')?'jpg':match[1].toLowerCase() as 'png'|'gif'|'bmp',data:bytes,transformation:{width:Math.max(1,width),height:Math.max(1,height)}})];
  }
  const children=Array.from(el.childNodes).flatMap(child=>inline(child,next));
  if(tag==='a'&&/^(https?:|mailto:)/i.test(el.getAttribute('href')||''))return [new ExternalHyperlink({link:el.getAttribute('href')!,children})];
  return children;
 }
 function paragraph(nodes:Node[],options:IParagraphOptions={}):Paragraph{
  const hasImage=nodes.some(n=>n.nodeType===1&&((n as Element).tagName==='IMG'||(n as Element).querySelector('img')));
  const imageOnly=hasImage&&nodes.every(n=>!n.textContent?.trim());
  const inCell=nodes.some(n=>n.parentElement?.closest('td,th'));
  // Word templates can indent in character units; zero both units to override inheritance.
  return new Paragraph({...imageOnly?{alignment:AlignmentType.CENTER,spacing:{before:0,after:0,line:240},keepLines:true,snapToGrid:false}:{},...options,...(inCell||hasImage?{indent:{...options.indent,firstLine:0,firstLineChars:0}}:{}),children:nodes.flatMap(node=>inline(node))});
 }

 function blocks(parent:Element,depth=0):Block[]{
  const result:Block[]=[];let pending:Node[]=[];const flush=()=>{if(pending.some(n=>n.nodeType===1||n.textContent?.trim()))result.push(paragraph(pending));pending=[];};
  for(const node of Array.from(parent.childNodes)){
   if(node.nodeType!==1){pending.push(node);continue;}const el=node as HTMLElement;const tag=el.tagName.toLowerCase();
   if(['p','div','section','article','blockquote','pre','ul','ol','table'].includes(tag)||/^h[1-6]$/.test(tag))flush();else{pending.push(node);continue;}
   if(tag==='table'){
    const rows=Array.from(el.querySelectorAll('tr')).filter(row=>row.closest('table')===el).map(row=>new TableRow({children:Array.from(row.children).filter(cell=>['TD','TH'].includes(cell.tagName)).map(cell=>{const children=blocks(cell,depth);return new TableCell({columnSpan:Math.max(1,Number(cell.getAttribute('colspan'))||1),rowSpan:Math.max(1,Number(cell.getAttribute('rowspan'))||1),...(cell.tagName==='TH'?{shading:{fill:'F3F4F6'}}:{}),children:children.length?children:[new Paragraph({indent:{firstLine:0,firstLineChars:0}})]});})}));
    if(rows.length)result.push(new Table({rows,width:{size:100,type:WidthType.PERCENTAGE}}));continue;
   }
   if(tag==='ul'||tag==='ol'){
    const level=Math.min(depth,8);const reference=`list-${++listId}`;const start=Math.max(1,Number(el.getAttribute('start'))||1);
    if(tag==='ol')numbering.push({reference,levels:Array.from({length:9},(_,level)=>({level,format:LevelFormat.DECIMAL,text:`%${level+1}.`,alignment:AlignmentType.START,start:level===Math.min(depth,8)?start:1,style:{paragraph:{indent:{left:360*(level+1),hanging:260}}}}))});
    for(const li of Array.from(el.children).filter(c=>c.tagName==='LI')){const body=Array.from(li.childNodes).filter(n=>!(n.nodeType===1&&['UL','OL'].includes((n as Element).tagName)));result.push(paragraph(body,tag==='ol'?{numbering:{reference,level}}:{bullet:{level},indent:{left:360*(level+1),hanging:260}}));for(const child of Array.from(li.children).filter(c=>['UL','OL'].includes(c.tagName))){const wrapper=child.ownerDocument.createElement('div');wrapper.append(child.cloneNode(true));result.push(...blocks(wrapper,depth+1));}}
    continue;
   }
   if(tag==='pre'){for(const line of (el.textContent||'').split('\n'))result.push(new Paragraph({children:[new TextRun({text:line,font:'Consolas',size:20})],...(el.closest('td,th')?{indent:{firstLine:0,firstLineChars:0}}:{}),spacing:{after:0}}));continue;}
   if(['div','section','article'].includes(tag)&&el.querySelector('p,div,table,ul,ol,pre'))result.push(...blocks(el,depth));else result.push(paragraph(Array.from(el.childNodes),{...(tag==='blockquote'?{indent:{left:360}}:{}),...(el.style.textAlign?{alignment:el.style.textAlign==='center'?AlignmentType.CENTER:el.style.textAlign==='right'?AlignmentType.RIGHT:AlignmentType.LEFT}:{})}));
  }
  flush();return result;
 }
 const body:Block[]=[];const printDoc=new DOMParser().parseFromString('<article></article>','text/html');const article=printDoc.querySelector('article')!;const title=printDoc.createElement('h1');title.textContent=name;title.setAttribute('data-document-title','true');article.append(title);
 async function visit(nodes:any[],depth=1){for(const node of nodes){const title=String(node.title||'');if(word)body.push(new Paragraph({text:title,style:'Heading'+Math.min(depth,9),numbering:false,...(body.length===0?{pageBreakBefore:false}:{})}));const heading=printDoc.createElement('h'+Math.min(depth,6));heading.textContent=title;heading.setAttribute('data-chapter-level',String(Math.min(depth,9)));article.append(heading);
 const raw=htmlMap[String(node.id)]??await marked.parse(node.content||'',{gfm:true});const content=new DOMParser().parseFromString(DOMPurify.sanitize(raw,{ADD_ATTR:['data-export-src']}),'text/html');if(word)body.push(...blocks(content.body));for(const child of Array.from(content.body.childNodes))article.append(printDoc.importNode(child,true));await visit(node.children||[],depth+1);}}
 await visit(chapters);
 const standaloneDocument=()=>new Document({
  numbering:{config:numbering},
  sections:[{children:body}],
  styles:{default:{document:{run:{font:'Arial',size:24}}},paragraphStyles:[7,8,9].map(level=>({id:'Heading'+level,name:'heading '+level,basedOn:'Normal',next:'Normal',quickFormat:true,paragraph:{outlineLevel:level-1,spacing:{before:180,after:90}},run:{bold:true,size:24}}))}
 });
 return {get document(){return standaloneDocument();},body,numbering,html:article.outerHTML};
}
export function exportLocalDocument(id:string,format:'word'|'pdf',htmlMap?:Record<string,string>){return observeClientOperation('export',()=>exportLocalDocumentUnsafe(id,format,htmlMap));}
async function exportLocalDocumentUnsafe(id:string,format:'word'|'pdf',htmlMap?:Record<string,string>){
 const [doc,chapters]:any[]=await Promise.all([service.get('document/detail',{params:{id}}),service.get('chapter/tree',{params:{doc_id:id}})]);
 const result=await buildDocumentExport(doc.data.name,chapters.data,htmlMap,format==='word');
 if(format==='pdf'){
  const {buildPdfBlob}=await import('./pdf');
  return {blob:await buildPdfBlob(doc.data.name,result.html),fileName:doc.data.name+'.pdf'};
 }

 const template=await fetch(new URL('templates/document.docx',document.baseURI));
 if(!template.ok)throw new Error('Word template could not be loaded');
 const blob=await fillWordTemplate(await template.arrayBuffer(),doc.data.name,result);
 return {blob,fileName:doc.data.name+'.docx'};
}

export async function fillWordTemplate(template:ArrayBuffer|Uint8Array,name:string,result:Awaited<ReturnType<typeof buildDocumentExport>>){
 return patchDocument({outputType:'blob',data:template,placeholderDelimiters:{start:'{',end:'}'},keepOriginalStyles:true,numbering:{config:result.numbering},patches:{name:{type:PatchType.PARAGRAPH,children:[new TextRun(name)]},content:{type:PatchType.DOCUMENT,children:result.body}}});
}
