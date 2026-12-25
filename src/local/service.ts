import { reportGeneratedDocument, reportGeneratedTitle, reportClientError, observeClientOperation, inheritClientError } from './telemetry';
import { generateChapterContent, generateCatalogContent } from './documentGeneration';
import { complete, readConfig } from './model';
import { runChapterTasks } from './chapterTasks';
// Business content stays in IndexedDB; optional anonymous diagnostics use the desktop bridge.
import { beginGeneration } from './generationGuard';
import { parseDocumentBytes } from './parse';
import { reviewDocument } from './review';
import { renderPrompt, prompts, generateDocumentContent, chapterContext } from './prompts';
type Row = Record<string, any>;
const open = () => new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open('genrev-open-source', 1); r.onupgradeneeded = () => r.result.createObjectStore('data'); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
async function readUnsafe(): Promise<Row> { const db = await open(); return new Promise((resolve, reject) => { const tx = db.transaction('data'); const r = tx.objectStore('data').get('workspace'); r.onsuccess = () => resolve(r.result || { documents: [], chapters: [], templates: [], references: [], uploads: [], rules: [], records: [] }); r.onerror = () => reject(r.error); tx.oncomplete = () => db.close(); }); }
async function writeUnsafe(data: Row) { const db = await open(); await new Promise<void>((resolve, reject) => { const tx = db.transaction('data', 'readwrite'); tx.objectStore('data').put(data, 'workspace'); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); }); db.close(); }
const read=()=>observeClientOperation('storage',readUnsafe,'read_failed');
const write=(data:Row)=>observeClientOperation('storage',()=>writeUnsafe(data),'write_failed');
let queue = Promise.resolve();
let lastId=0;
const id=()=>String(lastId=Math.max(Date.now()*1000,lastId+1));
const ok = (data: any) => ({ code: 200, msg: 'OK', data });
const same = (a: any, b: any) => String(a) === String(b);
function tree(rows: Row[], parent = '0'): Row[] { return rows.filter(r => same(r.parent_id, parent)).map(r => ({ ...r, key: String(r.id), children: tree(rows, String(r.id)) })); }
function newestFirst(rows: Row[]): Row[] {
 return rows.map((row, index) => ({ row, index })).sort((a, b) => {
  const time = (row: Row) => Date.parse(row.created_at || row.review_time || '') || 0;
  return time(b.row) - time(a.row) || b.index - a.index;
 }).map(({ row }) => row);
}
function list(rows: Row[], p: Row) { const filtered = newestFirst(rows).filter(r => (!p.name || String(r.name).includes(p.name)) && (!p.document_name || String(r.document_name).includes(p.document_name)) && (!p.rule_name || String(r.rule_name).includes(p.rule_name)) && (!p.start_time || Date.parse(r.review_time) >= Date.parse(p.start_time)) && (!p.end_time || Date.parse(r.review_time) <= Date.parse(p.end_time)) && (p.status === undefined || same(r.status, p.status)) && (!p.created_at_start || Date.parse(r.created_at) >= Date.parse(p.created_at_start)) && (!p.created_at_end || Date.parse(r.created_at) <= Date.parse(p.created_at_end))); const start = ((p.page || 1) - 1) * (p.pageSize || 10); return { list: filtered.slice(start, start + (p.pageSize || 10)), total_count: filtered.length }; }
async function context(db: Row, docId: any, chapterId?: any) { const doc = db.documents.find((r: Row) => same(r.id, docId)) || {}; const chapters = db.chapters.filter((r: Row) => same(r.doc_id, docId)); return JSON.stringify({ document: doc, chapters: chapters.map((r: Row) => ({ title: r.title, content: r.content })), references: db.references.filter((r: Row) => same(r.doc_id, docId) && (!chapterId || r.reference_scope === '0' || String(r.reference_scope).split(',').some(v => same(v, chapterId)))).map((r: Row) => db.uploads.find((u: Row) => same(u.unique_id, r.reference_doc_id))?.text || db.chapters.filter((c: Row) => same(c.doc_id, r.reference_doc_id)).map((c: Row) => c.content).join('\n')), template: db.templates.find((r: Row) => same(r.id, doc.template_id))?.text }); }
function editableDocument(db:Row,docId:any){const doc=db.documents.find((r:Row)=>same(r.id,docId));if(!doc)throw new Error('文档不存在 / Document not found');if(Number(doc.status)!==0)throw new Error('文档状态不允许编辑 / Document is not editable');return doc;}
function validateTree(nodes:any,depth=1,seen=new Set<any>(),keys=new Set<string>()){
 if(!Array.isArray(nodes))throw new Error('Invalid chapter tree');if(nodes.length&&depth>9)throw new Error('目录层级最多支持9级 / Maximum chapter depth is 9');
 for(const node of nodes){if(!node||typeof node!=='object'||seen.has(node))throw new Error('Invalid chapter tree');seen.add(node);const title=String(node.originalTitle||node.title||'').trim();if(title.length>100)throw new Error('章节名称长度不能超过100个字符 / Chapter title exceeds 100 characters');const key=String(node.key||node.id||'');if(key&&keys.has(key))throw new Error('Duplicate chapter key');if(key)keys.add(key);validateTree(node.children||[],depth+1,seen,keys);}
}
function generationPrompt(db:Row,docId:any,chapterId:any,instruction:string){const doc=db.documents.find((r:Row)=>same(r.id,docId));const chapter=db.chapters.find((r:Row)=>same(r.id,chapterId)&&same(r.doc_id,docId));if(!doc||!chapter)throw new Error('Document or chapter not found');if(db.chapters.some((r:Row)=>same(r.parent_id,chapterId)))throw new Error('仅支持生成末级章节 / Only leaf chapters can be generated');
 const location=chapterContext(db.chapters.filter((r:Row)=>same(r.doc_id,docId)),chapterId);
 const config=readConfig();
 const siblings=config.provider==='Kimi'&&/^kimi-k2\.6(?:$|-)/i.test(config.model)?db.chapters.filter((r:Row)=>same(r.doc_id,docId)&&same(r.parent_id,chapter.parent_id)&&!same(r.id,chapterId)).map((r:Row)=>String(r.title)):[];
 const scope=siblings.length?'\n【其他同级章节，仅用于划分写作边界，不在当前章节展开】\n'+siblings.join('\n'):'';
 return context(db,docId,chapterId).then(ref=>renderPrompt('generate_content',{'doc.name':doc.name,req_desc:doc.req_desc||'',template_info:db.templates.find((r:Row)=>same(r.id,doc.template_id))?.text||'',ref_info:ref,parents:location?.parents||'无',current_title_display:location?.title||chapter.title,gen_requirement_tip:instruction})+scope+'\nUse the language of the document requirements and existing content, regardless of the language of these instructions.');
}
function reportDocumentGeneration(documentId:string|number,title?:string,models?:string[],labels?:Record<string,string>){
 reportGeneratedDocument(documentId,title,models,labels);
 try{void read().then(data=>reportGeneratedTitle(documentId,data.documents.find((doc:Row)=>same(doc.id,documentId))?.name)).catch(()=>{});}catch{}
}
async function persistGeneratedChapter(docId:any,chapterId:any,content:string){return serialized(async()=>{const data=await read();const doc=data.documents.find((r:Row)=>same(r.id,docId));const chapter=data.chapters.find((r:Row)=>same(r.id,chapterId)&&same(r.doc_id,docId));if(!doc||!chapter||![0,1].includes(Number(doc.status)))throw new Error('Generation target changed');chapter.content=content;await write(data);});}
async function run(name: string, p: Row = {}): Promise<any> {
    const db = await read();
    const [group, ...parts] = name.split('/');
    const action = parts.join('/');
    let result: any = null;
    const collection = group === 'document' ? (action.startsWith('template/') ? 'templates' : 'documents') : group === 'review' ? (action.startsWith('rule/') ? 'rules' : 'records') : 'chapters';
    const rows: Row[] = db[collection];
    const op = action.split('/').pop();
    if (name === 'chapter/tree')
        return ok(tree(rows.filter(r => same(r.doc_id, p.doc_id))));
    if (name === 'chapter/save') {
        editableDocument(db,p.doc_id);validateTree(p.tree_data);
        const previous = rows.filter(r => same(r.doc_id, p.doc_id));
        db.chapters = rows.filter(r => !same(r.doc_id, p.doc_id));
        const visit = (nodes: Row[], parent = '0') => nodes.forEach(n => { const requested=String(n.key||n.id);const key=previous.some(r=>same(r.id,requested))?requested:id(); const old = previous.find(r => same(r.id, key)); db.chapters.push({ ...old, ...n, id: key, key, doc_id: p.doc_id, parent_id: parent, children: undefined, content: old?.content || n.content || '' }); visit(n.children || [], key); });
        visit(p.tree_data || []);
        result = tree(db.chapters.filter((r: Row) => same(r.doc_id, p.doc_id)));
    }
    else if (name === 'chapter/content/save') {
        const r = rows.find(r => same(r.id, p.chapter_id));
        if (!r)
            throw new Error('Chapter not found');
        editableDocument(db,r.doc_id);
        r.content = p.content;
        result = r;
    }
    else if (name === 'document/get_reference') {
        return ok(db.references.filter((r: Row) => same(r.doc_id, p.id) && (!p.reference_type || same(r.reference_type, p.reference_type))));
    }
    else if (name === 'document/save_reference') {
        editableDocument(db,p.doc_id);
        db.references = db.references.filter((r: Row) => !(same(r.doc_id, p.doc_id) && same(r.reference_type, p.reference_type)));
        for (const ref of p.references || [])
            db.references.push({ id: id(), doc_id: p.doc_id, reference_type: p.reference_type, reference_doc_id: ref.uniqueId || ref.documentId, reference_doc_name: ref.name, source: ref.type === 'local' ? 1 : 0, reference_scope: ref.scope === 'global' ? '0' : (ref.chapters || []).join(','), rag_result: 1 });
        result = db.references;
    }
    else if (name === 'document/upload_reference' || name === 'document/template/add' || name === 'document/template/edit') {
        if(name==='document/upload_reference')editableDocument(db,p.doc_id);
        if(name.startsWith('document/template/')){p.name=String(p.name||'').trim();if(!p.name)throw new Error('文档模板名称不能为空 / Template name is required');if(db.templates.some((r:Row)=>r.name===p.name&&!same(r.id,p.id)))throw new Error('模板名称已存在 / Template name already exists');}
        const old = db.templates.find((r:Row)=>same(r.id,p.id));
        if(name==='document/template/edit'&&!old)throw new Error('Template not found');
        const originalName=String(p.file_name||old?.file_name||'').split(/[\\/]/).pop()||'';
        const bytes=Uint8Array.from(atob((p.file_content||'').split(',').pop()||''),c=>c.charCodeAt(0));
        const text=p.file_content?await parseDocumentBytes(bytes,originalName):old?.text||'';
        const r={...old,...p,id:p.id||id(),unique_id:old?.unique_id||id(),text,created_at:old?.created_at||new Date().toISOString(),file_name:originalName,file_content:p.file_content||old?.file_content,file_path:p.file_content||old?.file_path};
        if (name === 'document/upload_reference')
            db.uploads.push(r);
        else {
            const i = db.templates.findIndex((x: Row) => same(x.id, r.id));
            if (i >= 0)
                db.templates[i] = { ...db.templates[i], ...r };
            else
                db.templates.push(r);
        }
        result = r;
    }
    else if (name === 'document/delete_reference') {
        db.references = db.references.filter((r: Row) => !same(r.id, p.id));
    }
    else if (name === 'document/download_reference' || name === 'document/template/download') {
        const r = (name.includes('template') ? db.templates : db.uploads).find((r: Row) => same(r.id, p.id) || same(r.unique_id, p.id));
        if (!r)
            throw new Error('File not found');
        return ok({ url: r.file_content, file_name: r.file_name });
    }
    else if (name === 'review/record/docs') {
        return ok(newestFirst(db.documents).map((r: Row) => ({ ...r, doc_id: r.id, doc_name: r.name })));
    }
    else if (name === 'review/record/rules') {
        return ok(newestFirst(db.rules).map((r: Row) => ({ ...r, rule_id: r.id, rule_name: r.name })));
    }
    else if (name === 'review/record/add') {
        const doc = db.documents.find((r: Row) => same(r.id, p.doc_id));
        const rules = db.rules.filter((r: Row) => (p.rule_ids || []).some((v: any) => same(v, r.id)));
        if (!doc || !rules.length)
            throw new Error('Select a document and rules');
        const r:Row = { ...p, id: id(), document_name: doc.name, doc_name: doc.name, rule_names: rules.map((r: Row) => r.name), rule_name: rules.map((r: Row) => r.name).join(', '), review_time: new Date().toISOString(), status: 1, result: [] };
        db.records.push(r);
        await write(db);
        const finish=beginGeneration();
        void executeReview(r.id,db.chapters.filter((chapter:Row)=>same(chapter.doc_id,p.doc_id)),rules).catch(error=>console.error('Review persistence failed',error)).finally(finish);
        return ok(r);
    }
    else if (op === 'list' || name === 'document/reference_list')
        return ok(list(rows.map(r => collection === 'documents' ? { ...r, template_name: db.templates.find((template: Row) => same(template.id, r.template_id))?.name || '', reference_doc_id: r.id, has_catalog: db.chapters.some((c: Row) => same(c.doc_id, r.id)) } : r), p));
    else if (op === 'detail') {
        const r = rows.find(r => same(r.id, p.id || p.chapter_id));
        if (!r)
            throw new Error('Not found');
        return ok(r);
    }
    else if (op === 'add') {
        const r = { ...p, user_id: 0, id: id(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), status: p.status || 0 };
        rows.push(r);
        result = r;
    }
    else if (op === 'edit') {
        const r = rows.find(r => same(r.id, p.id));
        if (!r)
            throw new Error('Not found');
        Object.assign(r, p, { updated_at: new Date().toISOString() });
        result = r;
    }
    else if (op === 'delete') {
        if(collection==='templates'&&db.documents.some((doc:Row)=>same(doc.template_id,p.id)))throw new Error('该模板已被文档使用，不可删除 / Template is in use');
        db[collection] = rows.filter(r => !same(r.id, p.id));
        if (collection === 'documents') {
            db.chapters = db.chapters.filter((r: Row) => !same(r.doc_id, p.id));
            db.references = db.references.filter((r: Row) => !same(r.doc_id, p.id));
        }
    }
    else if (op === 'copy') {
        const original = rows.find(r => same(r.id, p.id));
        if (!original)
            throw new Error('Not found');
        const copy = { ...original, id: id(), name: original.name + ' (copy)', created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        rows.push(copy);
        const source = db.chapters.filter((r: Row) => same(r.doc_id, p.id));
        const mapping = new Map(source.map((r: Row) => [String(r.id), id()]));
        source.forEach((r: Row) => db.chapters.push({ ...r, id: mapping.get(String(r.id)), key: mapping.get(String(r.id)), parent_id: mapping.get(String(r.parent_id)) || '0', doc_id: copy.id }));
        result = copy;
    }
    else
        throw new Error(`Unsupported local operation: ${name}`);
    await write(db);
    if(name==='document/edit'&&typeof p.name==='string')reportGeneratedTitle(p.id,result?.name);
    return ok(result);
}
async function executeReview(recordId:string,chapters:Row[],rules:Row[]){
    let result:unknown[]=[];let reason:string|undefined;
    try{result=await reviewDocument(chapters,rules);}catch(error){reportClientError('generation',error);reason=String(error);}
    await serialized(async()=>{
        const data=await read();const record=data.records.find((row:Row)=>same(row.id,recordId));
        if(!record||Number(record.status)!==1)return;
        record.status=reason?3:2;record.result=result;if(reason)record.reason=reason;
        await write(data);
    });
    if(typeof window!=='undefined')window.dispatchEvent(new Event('genrev-review-change'));
}
function serialized<T>(fn: () => Promise<T>): Promise<T> { const result = queue.then(fn); queue = result.then(() => { }, () => { }); return result; }
function hasChapterContent(value:unknown){return typeof value==='string' && (/<(?:img|svg|video|audio|iframe)\b/i.test(value)||Boolean(value.replace(/<[^>]*>/g,'').replace(/&(?:nbsp|#160|#x0*a0);/gi,' ').replace(/[\s\u200b-\u200d\ufeff]/g,'')));}
async function stream({ url, data: p }: any): Promise<Response> {
    const db = await read();
    const doc = db.documents.find((r: Row) => same(r.id, p.doc_id || p.id)) || {};
    const usedModels=new Set<string>();
    const usedLabels:Record<string,string>={};
    const onModel=(model:string,label?:string)=>{if(usedModels.size<20){usedModels.add(model);if(label)usedLabels[model]=label;}};
    if (url === 'document/generate_all') {
        await serialized(async () => { const current = await read(); const d=current.documents.find((row:Row)=>same(row.id,p.doc_id));if(!d||![0,1].includes(Number(d.status)))throw new Error('Document is not editable'); d.status = 1; await write(current); });
        try {
            const config=readConfig();
            const concurrency=config.provider==='Kimi'&&/^kimi-k2\.6(?:$|-)/i.test(config.model)?2:1;
            const pending=db.chapters.filter((r: Row) => same(r.doc_id, p.doc_id) && !db.chapters.some((child:Row)=>same(child.parent_id,r.id)) && (!p.chapter_ids?.length || p.chapter_ids.some((v: any) => same(v, r.id))) && (p.mode !== 'skip' || !hasChapterContent(r.content)));
            await runChapterTasks(pending,concurrency,async(chapter:Row)=>{
                const prompt=await generationPrompt(db,p.doc_id,chapter.id,p.instruction||'');
                let text:string;
                try{text=await generateChapterContent(prompt,undefined,undefined,onModel);}catch(error){throw inheritClientError(error,new Error(`章节「${chapter.title}」生成失败 / Chapter failed: ${String(error)}`));}
                if(!hasChapterContent(text))throw new Error('模型返回空章节内容，请重试 / Model returned empty chapter content');
                reportDocumentGeneration(p.doc_id,doc.name,[...usedModels],{...usedLabels});
                await persistGeneratedChapter(p.doc_id,chapter.id,text);chapter.content=text;
            });
            await serialized(async () => {
                const current=await read();
                const leaves=current.chapters.filter((r:Row)=>same(r.doc_id,p.doc_id)&&!current.chapters.some((child:Row)=>same(child.doc_id,p.doc_id)&&same(child.parent_id,r.id))&&(!p.chapter_ids?.length||p.chapter_ids.some((v:any)=>same(v,r.id))));
                if(!leaves.length||leaves.some((r:Row)=>!hasChapterContent(r.content)))throw new Error('仍有章节内容为空，请重新生成 / Some chapters are still empty');
                return run('document/edit', { id: p.doc_id, status: 0, fail_reason: null });
            });
        }
        catch (e) {
            reportClientError('generation', e);
            await serialized(() => run('document/edit', { id: p.doc_id, status: 4, fail_reason: String(e) }));
            throw e;
        }
        return new Response('');
    }
    let prompt='';
    if(url.includes('generate_catalog')){const ref=await context(db,p.id);const referenced=db.uploads.find((r:Row)=>same(r.unique_id,p.reference_id))?.text||await context(db,p.reference_id);prompt=renderPrompt(url.endsWith('_steps')?'generate_catalog_steps':'generate_catalog',{name:p.name,req_desc:p.req_desc||doc.req_desc||'',template_info:db.templates.find((r:Row)=>same(r.id,p.template_id||doc.template_id))?.text||'',ref_info:ref+'\n'+referenced,gen_requirement:p.requirement||p.req_info||''})+'\nUse the language of the document requirements.';}
    else if(url==='document/generate_content'){editableDocument(db,p.doc_id);prompt=await generationPrompt(db,p.doc_id,p.chapter_id,p.instruction||'');}
    else if(url==='document/ai_assistant'){const chapter=db.chapters.find((r:Row)=>same(r.id,p.chapter_id)&&same(r.doc_id,p.doc_id));const action=['处理','重写','扩写','缩写','翻译','解释'][p.requirement_type]||'处理';prompt=renderPrompt('ai_assistant',{doc_name:doc.name,chapter_name:chapter?.title||'',chapter_content:chapter?.content||'',doc_req_desc:doc.req_desc||'',selected_content:p.selected_content,instruction_tip:p.instruction||'',action_name:action,extra_rules:p.requirement_type===4?prompts.assistant_translation_rules:prompts.assistant_edit_rules});}
    else throw new Error('Unknown model operation');
    if(url==='document/generate_content')return new Response(new ReadableStream({async start(controller){try{let counted=false;const text=await generateChapterContent(prompt,chunk=>{controller.enqueue(new TextEncoder().encode(chunk));if(!counted&&hasChapterContent(chunk)){counted=true;reportDocumentGeneration(p.doc_id,doc.name,[...usedModels],{...usedLabels});}},()=>controller.enqueue(new TextEncoder().encode('\u001eGENREV_RESET\u001e')),onModel);if(!hasChapterContent(text))throw new Error('Empty model content');reportDocumentGeneration(p.doc_id,doc.name,[...usedModels],{...usedLabels});controller.close();}catch(error){reportClientError('generation',error);controller.error(error);}}}));
    if(url.includes('generate_catalog')){const text=await generateCatalogContent(prompt,onModel);if(p.id&&hasChapterContent(text))reportDocumentGeneration(p.id,doc.name||p.name,[...usedModels],{...usedLabels});return new Response(text);}
    const text=await generateDocumentContent(prompt,text=>complete(text,{onModel}));if(p.doc_id&&hasChapterContent(text))reportDocumentGeneration(p.doc_id,doc.name,[...usedModels],{...usedLabels});return new Response(text);
}
export default { get: <T>(url: string, options: any = {}): Promise<T> => serialized(() => run(url, options.params)) as Promise<T>, post: <T>(url: string, data: any = {}, _options?: any): Promise<T> => serialized(() => run(url, data)) as Promise<T>, stream };
export async function recoverInterruptedTasks() { await serialized(async () => { const data=await read();for(const doc of data.documents)if(Number(doc.status)===1){doc.status=4;doc.fail_reason='生成被页面关闭或刷新中断，请重试 / Generation interrupted; please retry';}for(const record of data.records)if(record.status===1||record.status===0){record.status=3;record.reason='Review was interrupted';}await write(data);
// Reconcile today's already-saved generated catalogs after upgrading from disabled statistics.
// This is read-only with respect to documents, ignores status, and sends no document content.
try {
 const today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 for(const doc of newestFirst(data.documents).slice(0,100))reportGeneratedTitle(doc.id,doc.name);
 for(const doc of data.documents){
  const created=Date.parse(doc.created_at);
  if(Number(doc.chapter)===1 && Number.isFinite(created) && new Date(created+8*3600000).toISOString().slice(0,10)===today && data.chapters.some((chapter:Row)=>same(chapter.doc_id,doc.id)))reportGeneratedDocument(doc.id,doc.name);
 }
} catch {}
}); }
