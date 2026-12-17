process.on('uncaughtException',error=>{console.error(error.stack?.replace(/data:text\/javascript;base64,[^\s)]+/g,'[bundled test]')||error.message);process.exit(1)});
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as CFB from 'cfb';
import {JSDOM} from 'jsdom';
const require=createRequire(import.meta.url);const artifacts=[];
async function load(entry,name){const file=path.resolve('node_modules/.cache/sync-'+name+'.cjs');await fs.mkdir(path.dirname(file),{recursive:true});await build({entryPoints:[entry],bundle:true,format:'cjs',platform:'node',packages:'external',outfile:file});artifacts.push(file);return require(file);}
const {extractLegacyDoc,parseDocumentBytes}=await load('src/local/parse.ts','parse');
function legacy(text,{compressed=false,encrypted=false}={}){const raw=Buffer.from(text,compressed?'latin1':'utf16le');const word=Buffer.alloc(0x400+raw.length);word.writeUInt16LE(0xa5ec,0);word.writeUInt16LE(0xc1,2);word.writeUInt16LE(0x200|(encrypted?0x100:0),10);word.writeUInt32LE(text.length,0x4c);word.writeUInt32LE(21,0x1a6);raw.copy(word,0x400);const table=Buffer.alloc(21);table[0]=2;table.writeUInt32LE(16,1);table.writeUInt32LE(text.length,9);table.writeUInt32LE(compressed?0x40000800:0x400,15);const cfb=CFB.utils.cfb_new();CFB.utils.cfb_add(cfb,'WordDocument',word);CFB.utils.cfb_add(cfb,'1Table',table);return CFB.write(cfb,{type:'buffer'});}
assert.equal(extractLegacyDoc(legacy('\u6587\u6863\u89e3\u6790\rHello')),'\u6587\u6863\u89e3\u6790\nHello');assert.equal(extractLegacyDoc(legacy('Caf\u00e9',{compressed:true})),'Caf\u00e9');assert.throws(()=>extractLegacyDoc(legacy('Hidden',{encrypted:true})),/DOCX/);await assert.rejects(parseDocumentBytes(new Uint8Array(1024*1024),'test.md'),/1 MB/);assert.equal(await parseDocumentBytes(new TextEncoder().encode('Markdown'),'FILE.MARKDOWN'),'Markdown');
const {reviewDocument,isStructuralWhitespaceFinding}=await load('src/local/review.ts','review');
assert.equal(isStructuralWhitespaceFinding('No extra spaces','  - Item A\n\n  - Item B'),true);assert.equal(isStructuralWhitespaceFinding('No extra spaces','  - Item  A'),false);assert.equal(isStructuralWhitespaceFinding('No extra spaces','| A | B |\n| --- | --- |\n| Value | Other |'),true);
const chapters=[{title:'A',content:'Bad phrase.'},{title:'B',content:'Bad phrase.'},{title:'C',content:'Wrong term.'},{title:'Parent',content:''}];const rules=[{name:'Wording',content:'Use precise wording'}];
const first=prompt=>JSON.stringify([{role_info:'Use precise wording',doc_content:prompt.includes('Wrong term.')?'Wrong term.':'Bad phrase.',correcting_advice:'Initial advice'},{role_info:'Invented rule',doc_content:'Bad phrase.',correcting_advice:'Do something'},{role_info:'Use precise wording',doc_content:'Not in the chapter',correcting_advice:'Do something'}]);
let confirmations=0;const results=await reviewDocument(chapters,rules,async(prompt)=>{if(!prompt.includes('<review_results>'))return first(prompt);confirmations++;const items=JSON.parse(prompt.match(/<review_results>\s*([\s\S]*?)\s*<\/review_results>/)[1]);return JSON.stringify(items.map(item=>({result_id:item.result_id,decision:'keep',reason:'valid_issue',issue_group:'specific-object-and-correction',correcting_advice:'Confirmed '+item.result_id})).concat([{result_id:'invented-id',decision:'keep',reason:'valid_issue',issue_group:'fake',correcting_advice:'Fake'}]));});
assert.equal(results.length,3);assert.equal(results[0].correcting_advice,results[1].correcting_advice);assert.notEqual(results[0].correcting_advice,results[2].correcting_advice);assert.equal(confirmations,1);
await assert.rejects(reviewDocument(chapters.slice(0,1),rules,async prompt=>{if(prompt.includes('<review_results>'))throw new Error('Confirmation unavailable');return first(prompt);}),/Confirmation unavailable/);
let attempts=0;const retried=await reviewDocument(chapters.slice(0,1),rules,async prompt=>{if(prompt.includes('<review_results>'))return '[{"result_id":"result-1","decision":"drop","reason":"content_correct"}]';if(++attempts===1)return 'invalid json';return first(prompt);});assert.deepEqual(retried,[]);assert.equal(attempts,2);
const {sanitizeDocumentContent,generateDocumentContent,prompts}=await load('src/local/prompts.ts','prompts');assert.equal(sanitizeDocumentContent('<analysis>private</analysis><think>private</think>Final'),'Final');assert.equal(sanitizeDocumentContent('Final<reasoning>private'),'Final');let calls=0;assert.equal(await generateDocumentContent('test',async()=>++calls===1?'Thinking Process: hidden':'Final'),'Final');await assert.rejects(generateDocumentContent('test',async()=> 'Thinking Process: hidden'),/not saved/);assert.match(prompts.assistant_translation_rules,/中文/);
const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'http://localhost:8082'});for(const key of ['window','document','DOMParser','Node','HTMLElement','localStorage','sessionStorage'])globalThis[key]=dom.window[key];
const {buildDocumentExport,fillWordTemplate}=await load('src/local/export.ts','export');const {Packer}=require('docx');const mammoth=require('mammoth');
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const exported=await buildDocumentExport('Export test',[{id:'1',title:'First chapter',content:'Original markdown',children:[{id:'2',title:'Nested chapter',content:'Nested content'}]},{id:'3',title:'Last chapter',content:'Last content'}],{'1':`<p><strong>Bold</strong> and <em>italic</em></p><ol start="3"><li>Third</li><li>Fourth</li></ol><p>Break</p><ol><li>Restart</li></ol><table><tr><th>Header</th><th>Other</th></tr><tr><td>Cell</td><td>Value</td></tr></table><p><img src="data:image/png;base64,${png}"/></p>`});
const buffer=await Packer.toBuffer(exported.document);const html=(await mammoth.convertToHtml({buffer})).value;const text=(await mammoth.extractRawText({buffer})).value;assert.match(html,/<strong>Bold<\/strong>/);assert.match(html,/<em>italic<\/em>/);assert.match(html,/<table>/);assert.match(html,/<img /);assert.match(html,/<ol/);assert.ok(text.indexOf('First chapter')<text.indexOf('Nested chapter'));assert.ok(text.indexOf('Nested chapter')<text.indexOf('Last chapter'));assert.ok(!text.includes('Original markdown'),'HTML overrides saved chapter content');assert.ok(!exported.html.includes('<script'));
const templateBytes=await fs.readFile('public/templates/document.docx');
const templateBlob=await fillWordTemplate(templateBytes,'Template export test',exported);
const templateBuffer=Buffer.from(await templateBlob.arrayBuffer());
const templateText=(await mammoth.extractRawText({buffer:templateBuffer})).value;
assert.match(templateText,/Template export test/);assert.match(templateText,/Nested content/);assert.ok(!templateText.includes('{content}'));assert.ok(!templateText.includes('{name}'));
const {unzipSync,strFromU8}=require('fflate');const parts=unzipSync(templateBuffer);const xml=strFromU8(parts['word/document.xml']);const styles=strFromU8(parts['word/styles.xml']);
assert.match(xml,/w:pStyle w:val="Heading1"/);assert.match(styles,/w:styleId="Heading1"/);assert.match(xml,/w:pgMar/);assert.match(xml,/w:footerReference/);assert.match(xml,/TOC/);assert.match(xml,/w:drawing/);assert.match(xml,/w:tbl/);assert.match(strFromU8(parts['word/settings.xml']),/updateFields/);
// Cell and image paragraphs must override character-based indentation inherited from the template.
const exportedXml=new dom.window.DOMParser().parseFromString(xml,'application/xml');
const wordNs='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const specialParagraphs=[...exportedXml.getElementsByTagNameNS(wordNs,'p')].filter(p=>p.parentElement?.localName==='tc'||p.getElementsByTagNameNS(wordNs,'drawing').length);
assert.ok(specialParagraphs.length>=5);
for(const p of specialParagraphs){
 const indent=p.getElementsByTagNameNS(wordNs,'ind')[0];
 assert.equal(indent?.getAttributeNS(wordNs,'firstLine'),'0','cell/image first-line twips must be zero');
 assert.equal(indent?.getAttributeNS(wordNs,'firstLineChars'),'0','cell/image character indentation must be zero');
}
const regularParagraph=[...exportedXml.getElementsByTagNameNS(wordNs,'p')].find(p=>p.textContent==='Bold and italic');
assert.ok(regularParagraph);
assert.equal(regularParagraph.getElementsByTagNameNS(wordNs,'ind').length,0,'regular body retains template indentation');
// Template heading styles carry automatic chapter numbering; exported titles already include it.
const numbered=await buildDocumentExport('Numbering regression',[{id:'n1',title:'Chapter 3 Design',children:[{id:'n2',title:'3.1 Login flow',children:[{id:'n3',title:'3.1.1 Details',content:'<ol><li>First</li><li>Second</li></ol>'}]}]}]);
const numberedBlob=await fillWordTemplate(templateBytes,'Numbering regression',numbered);
const numberedParts=unzipSync(new Uint8Array(await numberedBlob.arrayBuffer()));
const numberedDoc=new dom.window.DOMParser().parseFromString(strFromU8(numberedParts['word/document.xml']),'application/xml');
const w='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const paragraphs=[...numberedDoc.getElementsByTagNameNS(w,'p')];
const headings=paragraphs.filter(p=>[...p.getElementsByTagNameNS(w,'pStyle')].some(s=>/^Heading[1-9]$/.test(s.getAttributeNS(w,'val'))));
const exportedHeadings=headings.filter(p=>/Chapter 3 Design|3\.1 Login flow|3\.1\.1 Details/.test(p.textContent));
assert.equal(exportedHeadings.length,3);
for(const heading of exportedHeadings){assert.equal(heading.getElementsByTagNameNS(w,'numId')[0]?.getAttributeNS(w,'val'),'0','explicitly suppress inherited template numbering');}
assert.ok(paragraphs.some(p=>[...p.getElementsByTagNameNS(w,'numId')].some(n=>Number(n.getAttributeNS(w,'val'))>0)),'body list numbering must remain enabled');
// Exercise the editor's actual merged-table rule through save, parse and DOCX export.
const editorSource=await fs.readFile('src/pages/document/edit.tsx','utf8');
const tableRule=editorSource.match(/td\.addRule\('merged-table', \{[\s\S]*?\n\s*\}\);/)[0];
const {transformSync}=require('esbuild');
const td=new (require('turndown'))();td.use(require('turndown-plugin-gfm').gfm);
new Function('td',transformSync(tableRule,{loader:'ts'}).code)(td);
const merged=td.turndown('<table><tr><td rowspan="2">Across rows</td><td colspan="2">Across columns</td></tr><tr><td>B</td><td>C</td></tr></table>');
assert.match(merged,/rowspan="2"/);assert.match(merged,/colspan="2"/);
const mergedExport=await buildDocumentExport('Merged cells',[{id:'merged',title:'Table',content:merged}]);
const mergedParts=unzipSync(await Packer.toBuffer(mergedExport.document));
const mergedXml=strFromU8(mergedParts['word/document.xml']);
assert.match(mergedXml,/w:gridSpan w:val="2"/);assert.match(mergedXml,/w:vMerge w:val="restart"/);assert.match(mergedXml,/w:vMerge w:val="continue"/);
for(const artifact of artifacts)await fs.unlink(artifact);dom.window.close();console.log('Passed: local DOC/Markdown parsing, review confirmation/filtering/retry, reasoning suppression and rich DOCX export with nested chapter order and merged cells.');
