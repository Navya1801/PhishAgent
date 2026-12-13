const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const g=require('./app.js');
test('job updates get an explainable category',( )=>assert.deepEqual(g.classify('Interview invitation','Recruiting',['CATEGORY_UPDATES']),['Job updates','Subject matches a hiring update.']));
test('Gmail labels classify mail without reading the body',()=>assert.equal(g.classify('A thoughtful note','Publisher',['CATEGORY_PROMOTIONS'])[0],'Promotions'));
test('unknown or incomplete signals require human review',()=>{assert.equal(g.classify('Hi','Publisher',[])[0],'Needs review');assert.equal(g.classify('','Publisher',['CATEGORY_UPDATES'])[0],'Needs review');});
test('exported metadata is narrow and excludes message bodies',()=>{const row=g.normalize({id:'m1',raw:'unreachable',payload:{body:{data:'ignore me'},headers:[{name:'subject',value:'Order confirmation'},{name:'from',value:'Vendor'}]}});assert.equal(row.category,'Receipts & orders');assert(!JSON.stringify(row).includes('ignore me'));});
test('list is scoped to Inbox and 25 entries; detail only metadata',()=>{const u=new URL(g.listUrl('next'));assert.equal(u.hostname,'gmail.googleapis.com');assert.equal(u.searchParams.get('labelIds'),'INBOX');assert.equal(u.searchParams.get('maxResults'),'25');assert.equal(u.searchParams.get('pageToken'),'next');assert.equal(u.searchParams.get('q'),null);const d=new URL(g.detailUrl('m1'));assert.equal(d.searchParams.get('format'),'metadata');assert.deepEqual(d.searchParams.getAll('metadataHeaders'),['From','Subject','Authentication-Results','Reply-To']);assert.equal(g.SCOPE,'https://www.googleapis.com/auth/gmail.metadata');});
test('no storage, raw rendering, or mutating Gmail requests',()=>{const js=fs.readFileSync(__dirname+'/app.js','utf8');assert.doesNotMatch(js,/localStorage|sessionStorage|indexedDB|innerHTML|method:\s*['"](POST|PUT|DELETE|PATCH)/);assert.match(js,/method:'GET'/);});

const mail={from:'Team <team@valid.example>',replyTo:'',subject:'Status update',labels:[],auth:[]};
test('risk defaults to unknown; alignment pass supports likely legit, nothing stronger',()=>{assert.equal(g.triage(mail).risk,'unknown');assert.equal(g.triage({...mail,auth:['mx.google.com; dmarc=pass header.from=valid.example']}).risk,'likely');assert.equal(g.triage({...mail,auth:['mail.example; dmarc=pass header.from=valid.example']}).risk,'unknown');});
test('one signal alone is not treated as a scam; corroborated signals explain suspicion',()=>{const a={...mail,auth:['mx.google.com; dmarc=fail header.from=valid.example']};assert.equal(g.triage(a).risk,'unknown');const b=g.triage({...a,replyTo:'reply@different.example'});assert.equal(b.risk,'suspect');assert.equal(b.evidence.length,2);assert.equal(g.triage({...mail,labels:['SPAM']}).risk,'suspect');});
test('mismatched and conflicting auth results do not earn a green label',()=>{assert.equal(g.triage({...mail,auth:['mx.google.com; dmarc=pass header.from=other.example']}).risk,'unknown');assert.equal(g.triage({...mail,auth:['mx.google.com; dmarc=pass header.from=valid.example; dmarc=fail header.from=valid.example']}).risk,'unknown');});
test('consented scan renders all three totals and individual reasons',async()=>{
 const vm=require('node:vm');
 class Element{
  constructor(){this.children=[];this.events={};this.value='';}
  addEventListener(key,fn){this.events[key]=fn;}
  setAttribute(k,v){this[k]=v;}
  append(...x){this.children.push(...x);}
  replaceChildren(...x){this.children=x;}
  querySelector(){return null;}
 }
 const nodes=new Map(); const doc={getElementById:id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);},createElement:()=>new Element()};
 const get=doc.getElementById;
 const records=[{id:'m1',auth:'pass'},{id:'m2',auth:'fail',reply:'reply@different.example'},{id:'m3'}];
 const from=record=>({id:record.id,payload:{headers:[
  {name:'From',value:'team@valid.example'},{name:'Subject',value:'Weekly update'},
  ...(record.auth?[{name:'Authentication-Results',value:'mx.google.com; dmarc='+record.auth+' header.from=valid.example'}]:[]),
  ...(record.reply?[{name:'Reply-To',value:record.reply}]:[])
 ]}});
 let calls=0;const runtime={document:doc,URL,AbortController,fetch:async resource=>{calls++;const id=new URL(resource).pathname.split('/').at(-1);return {ok:true,json:async()=>id==='messages'?{messages:records.map(x=>({id:x.id}))}:from(records.find(x=>x.id===id))};},window:{location:{origin:'https://test.example'},google:{accounts:{oauth2:{hasGrantedAllScopes:()=>true,initTokenClient:({callback})=>({requestAccessToken:()=>callback({access_token:'test-only',expires_in:3600})})}}}}};
 vm.runInNewContext(fs.readFileSync(__dirname+'/app.js','utf8'),runtime);
 assert.equal(get('scan').disabled,true);get('try-samples').events.click();assert.equal(calls,0);assert.match(get('summary').textContent,/Sample mode/);assert.deepEqual(get('risk-cards').children.map(x=>x.children[0].textContent),[1,1,1]);assert.equal(get('scan').disabled,true);
 get('client').value='test.apps.googleusercontent.com';get('connect').events.click();
 assert.equal(calls,0);assert.equal(get('scan').disabled,false);assert.equal(get('risk-cards').children[0].children[0].textContent,'–');
 await get('scan').events.click();
 assert.equal(calls,4);assert.deepEqual(get('risk-cards').children.map(x=>x.children[0].textContent),[1,1,1]);
 assert.equal(get('feed').children.length,3);
 for(const e of get('feed').children)assert.equal(e.children.at(-1).children[0].textContent,'Why this label?');
 get('risk-cards').children[1].onclick();assert.equal(get('feed').children.length,1); const row=get('feed').children[0];row.children[3].onclick();assert.equal(get('mode-analyse').hidden,false);assert.equal(get('result').hidden,false);assert.equal(get('verdict').textContent,'Suspected scam');
 assert.match(get('feed').children[0].children.at(-1).children[1].children[0].textContent,/failed DMARC/);
});
test('Connect Gmail is next to the OAuth field, while Scan inbox remains separate',()=>{const html=fs.readFileSync(__dirname+'/index.html','utf8');assert.match(html,/<div class="oauth-client-row"><input id="client"[^>]*><button[^>]*id="connect"[^>]*>Connect Gmail<\/button><\/div>/);assert.match(html,/<div class="inbox-ctl">[^\n]*id="scan"/);assert.equal((html.match(/id="connect"/g)||[]).length,1);});
