'use strict';
const SCOPE='https://www.googleapis.com/auth/gmail.metadata';
// Fixed metadata-only examples. These are not generated email messages.
const examples=[
 {id:'demo-likely',labelIds:['CATEGORY_UPDATES'],payload:{headers:[{name:'From',value:'Sample team <team@inert.example>'},{name:'Subject',value:'Sample A: routine update'},{name:'Authentication-Results',value:'mx.google.com; dmarc=pass header.from=inert.example'}]}},
 {id:'demo-suspect',labelIds:[],payload:{headers:[{name:'From',value:'Sample team <team@inert.example>'},{name:'Subject',value:'Sample B: conflicting signals'},{name:'Reply-To',value:'sample@other.example'},{name:'Authentication-Results',value:'mx.google.com; dmarc=fail header.from=inert.example'}]}},
 {id:'demo-unknown',labelIds:[],payload:{headers:[{name:'From',value:'Sample team <team@inert.example>'},{name:'Subject',value:'Sample C: missing evidence'}]}}
];
const base='https://gmail.googleapis.com/gmail/v1/users/me/messages';
const headers=['From','Subject','Authentication-Results','Reply-To'];
const categories=['Job updates','Receipts & orders','Promotions','Social','Updates','Forums','Primary','Needs review'];
function classify(subject,from,labels){
 const s=subject.toLowerCase(), found=(pattern)=>pattern.test(s);
 if(!subject||!from)return ['Needs review','Sender or subject is missing.'];
 if(/^\s*(?:(?:re|fwd):\s*)?(?:interview|application status|assessment invitation|recruiter update)\b/.test(s)||found(/\b(?:your application|candidate update|interview invitation|shortlisted|job offer|internship application)\b/))return ['Job updates','Subject matches a hiring update.'];
 if(found(/\b(?:receipt|invoice|order confirmation|payment confirmation|shipping confirmation)\b/))return ['Receipts & orders','Subject matches an order or receipt.'];
 for(const [key,name] of [['CATEGORY_PROMOTIONS','Promotions'],['CATEGORY_SOCIAL','Social'],['CATEGORY_UPDATES','Updates'],['CATEGORY_FORUMS','Forums'],['CATEGORY_PERSONAL','Primary']]) if(labels.includes(key))return [name,'Gmail category label.'];
 return ['Needs review','No matching subject rule or Gmail category.'];
}
const triageLabels={likely:'Likely legit',suspect:'Suspected scam',unknown:'Don’t know'};
function addressDomain(header){
 const text=String(header??'').trim().toLowerCase();
 const m=(text.match(/<([^<>]+)>\s*$/)?.[1]??text).match(/^[^\s@<>]+@([a-z0-9.-]+)$/);
 return m?.[1]??'';
}
function triage({from,replyTo,subject,auth,labels}){
 const original=addressDomain(from), reply=addressDomain(replyTo);
 const results=new Set();
 for(const h of auth){
  const parts=String(h).slice(0,4000).split(';');
  if(parts.shift()?.trim().toLowerCase()!=='mx.google.com')continue;
  for(const part of parts){
   const verdict=part.match(/(?:^|\s)dmarc\s*=\s*(pass|fail)\b/i)?.[1]?.toLowerCase();
   const domain=part.match(/\bheader\.from\s*=\s*([a-z0-9.-]+)\b/i)?.[1]?.toLowerCase();
   if(verdict&&original&&domain===original)results.add(verdict);
  }
 }
 const verdict=results.size===1?[...results][0]:null;
 const conflict=!!(original&&reply&&original!==reply&&!original.endsWith('.'+reply)&&!reply.endsWith('.'+original));
 const evidence=[];
 if(labels.includes('SPAM'))return {risk:'suspect',evidence:['Gmail marked this message as Spam. This is not conclusive.']};
 if(verdict==='pass')evidence.push('A Gmail authentication header reports that the sender domain passed DMARC.');
 else if(verdict==='fail')evidence.push('A Gmail authentication header reports that the sender domain failed DMARC.');
 else evidence.push('No unambiguous Gmail DMARC result matched the sender domain.');
 if(conflict)evidence.push('The reply-to address is on a different domain from the sender.');
 if(!original||!subject)evidence.push('The sender address or subject is missing or unclear.');
 if(verdict==='fail'&&conflict)return {risk:'suspect',evidence};
 if(verdict==='pass'&&!conflict&&subject&&(!replyTo||reply))return {risk:'likely',evidence:[...evidence,'No sender/reply-to mismatch was found. This does not verify the sender’s intent.']};
 return {risk:'unknown',evidence:[...evidence,'The available evidence is not enough to assess the message.']};
}
function normalize(item){
 const hs=Array.isArray(item?.payload?.headers)?item.payload.headers:[];
 const get=(name,limit)=>String(hs.find(h=>String(h.name).toLowerCase()===name)?.value??'').slice(0,limit).trim();
 const from=get('from',300),subject=get('subject',350);
 const labels=Array.isArray(item.labelIds)?item.labelIds:[];
 const [category,reason]=classify(subject,from,labels);
 const assessment=triage({from,subject,labels,replyTo:get('reply-to',300),auth:hs.filter(h=>String(h.name).toLowerCase()==='authentication-results').slice(0,8).map(h=>h.value)});
 const stamp=Number(item.internalDate);
 return {id:String(item.id??''),date:Number.isFinite(stamp)&&stamp>0&&stamp<=8640000000000000?new Date(stamp).toLocaleString():'Date unavailable',from:from||'(Sender not available)',subject:subject||'(No subject)',category,reason,...assessment};
}
function listUrl(page=''){const u=new URL(base);u.searchParams.set('labelIds','INBOX');u.searchParams.set('maxResults','25');u.searchParams.set('fields','messages/id,nextPageToken');if(page)u.searchParams.set('pageToken',page);return u.href;}
function detailUrl(id){const u=new URL(base+'/'+encodeURIComponent(id));u.searchParams.set('format','metadata');u.searchParams.set('fields','id,labelIds,internalDate,payload/headers');for(const h of headers)u.searchParams.append('metadataHeaders',h);return u.href;}
if(typeof module!=='undefined')module.exports={classify,normalize,listUrl,detailUrl,SCOPE,triage};
else {
 const el=id=>document.getElementById(id), status=s=>{el('status').textContent=s;};
 let token='', expires=0, connected=false, rows=[], page='', filter='All', riskFilter='', selectedId='', scanned=false, isSample=false, epoch=0, request=null, pending=false, connecting=false;
 const make=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
 function view(name){
  const inbox=name==='inbox';el('mode-inbox').hidden=!inbox;el('mode-analyse').hidden=inbox;
  for(const [id,active] of [['nav-inbox',inbox],['nav-analyse',!inbox]]){el(id).setAttribute('aria-pressed',String(active));el(id).className=active?'on':'';}
 }
 function detail(k){
  for(const t of ['evidence','links','json']){el('detail-'+t).hidden=t!==k;}
  for(const b of (document.querySelectorAll?.('[data-detail]')??[])){const active=b.dataset.detail===k;b.className=active?'on':'';b.setAttribute('aria-pressed',String(active));}
 }
 function pick(id,showResult=false){
  const item=rows.find(x=>x.id===id);selectedId=item?.id??'';el('message-choice').value=selectedId;el('analyse').disabled=!item;el('clear-selection').disabled=!item;
  el('raw').textContent=item?['From: '+item.from,'Subject: '+item.subject,'Date: '+item.date,'Type: '+item.category].join('\n'):'No message selected. Connect Gmail in Live inbox to load emails.';
  el('result').hidden=!item||!showResult;el('empty').hidden=!!item&&showResult;
  if(!item){el('verdict').textContent='';el('narrative').textContent='';el('mail-category').textContent='';el('checks').replaceChildren();el('verdict-reasons').replaceChildren();el('verdict-json').textContent='';return;}
  if(!showResult)return;
  el('result').className={likely:'legitimate',suspect:'phishing',unknown:'suspicious'}[item.risk];
  el('verdict').textContent=triageLabels[item.risk];el('mail-category').textContent=item.category;
  el('narrative').textContent=item.risk==='likely'?'The available sender checks are consistent; that is not a safety guarantee.':item.risk==='suspect'?'Review this message through a trusted channel before acting on it.':'The available metadata doesn’t settle whether this email is legitimate.';
  const cards=[['Mail type',item.reason],['Detection scope','Sender headers and Gmail labels only.'],['Safety limit','No body, links, or attachments were inspected.']];
  el('metadata-source').textContent=isSample?'Loaded fictional sample metadata.':'Loaded metadata from Gmail.';
  el('checks').replaceChildren(...cards.map(([title,info])=>{const n=make('div','','check-tile');n.append(make('strong',title),make('small',info));return n;}));
  el('verdict-reasons').replaceChildren(...item.evidence.map(x=>make('li',x)));
  el('verdict-json').textContent=JSON.stringify({mailType:item.category,assessment:triageLabels[item.risk],reasons:item.evidence},null,2);el('why-selected').open=false;detail('evidence');
 }
 function refresh(){el('connection').textContent=connected?'Connected · read only':'Not connected';el('health').className=connected?'health ok':'health';el('connect').hidden=connected;el('connect').disabled=connecting;el('disconnect').hidden=!connected;el('scan').disabled=!connected||pending;el('try-samples').hidden=connected;el('try-samples').disabled=connecting;el('more').hidden=!connected||!page;el('more').disabled=pending;}
 function render(){
  const cards=Object.entries(triageLabels);
  el('risk-cards').replaceChildren(...cards.map(([key,label])=>{
    const b=make('button','','stat risk-card '+key);b.type='button';b.disabled=!scanned;
    b.setAttribute('aria-pressed',String(riskFilter===key));
    b.append(make('b',scanned?rows.filter(r=>r.risk===key).length:'–','sv'),make('span',label,'eyebrow'));
    b.onclick=()=>{riskFilter=riskFilter===key?'':key;render();el('risk-cards').querySelector('.'+key)?.focus();};
    return b;
  }));
  const buttons=['All',...categories.filter(c=>rows.some(r=>r.category===c))];
  if(!buttons.includes(filter))filter='All';
  el('filters').replaceChildren(...(rows.length?buttons:[]).map(c=>{const b=make('button',c,'sample');b.type='button';b.setAttribute('aria-pressed',String(c===filter));b.onclick=()=>{filter=c;render();const selected=[...el('filters').children].find(x=>x.textContent===c);selected?.focus();};return b;}));
  const selected=rows.filter(r=>(filter==='All'||r.category===filter)&&(!riskFilter||r.risk===riskFilter));
  el('summary').textContent=scanned?(isSample?'Sample mode · ':'')+selected.length+' of '+rows.length+(isSample?' fixed fictional cases.':' loaded messages.'):(connected?'Ready to scan. No messages loaded.':'No messages loaded.');
  el('feed').replaceChildren(...selected.map(r=>{
    const row=make('li','','mail-row');
    const body=make('div','','message');body.append(make('span',r.subject,'subject'),make('small',r.from+' · '+r.date));
    const open=make('button','Analyse','link-btn review-button');open.type='button';open.setAttribute('aria-label','Analyse '+r.subject);open.onclick=()=>{view('analyse');pick(r.id,true);el('verdict')?.scrollIntoView?.({block:'nearest'});};
    const details=make('details','','diagnosis');details.append(make('summary','Why this label?'));const reasons=make('ul','');reasons.append(...r.evidence.map(x=>make('li',x)),make('li','No message body, links, or attachments were inspected.'));details.append(reasons);
    row.append(make('span',triageLabels[r.risk],'label risk-label '+r.risk),make('span',r.category,'label mail-type'),body,open,details);return row;
  }));
  if(!selected.length)el('feed').append(make('li',scanned?'No messages match these filters.':'Connect Gmail and scan to load your inbox.','feed-empty'));
  const choice=el('message-choice');const placeholder=make('option','No email selected');placeholder.value='';choice.replaceChildren(placeholder,...rows.map(r=>{const o=make('option',r.subject);o.value=r.id;return o;}));choice.disabled=!rows.length;
  const keep=rows.some(r=>r.id===selectedId);if(!keep)pick('');else choice.value=selectedId;refresh();
 }
 function reset(){epoch++;request?.abort();request=null;token='';expires=0;rows=[];page='';connected=false;pending=false;connecting=false;filter='All';riskFilter='';selectedId='';scanned=false;isSample=false;el('setup').open=true;render();}
 function connect(){
  const clientId=el('client').value.trim();if(!/^[a-z0-9-]+\.apps\.googleusercontent\.com$/i.test(clientId)){status('Enter the Web application OAuth client ID, not its secret.');return;}
  const oauth=window.google?.accounts?.oauth2;if(!oauth){status('Google sign-in is unavailable. Reload the page or check if your browser blocked it.');return;}
  const current=++epoch;connecting=true;refresh();status('Complete sign-in and consent in Google’s window.');
  try{oauth.initTokenClient({client_id:clientId,scope:SCOPE,include_granted_scopes:false,callback:result=>{
    if(epoch!==current)return;connecting=false;
    if(!result?.access_token||!oauth.hasGrantedAllScopes(result,SCOPE)){refresh();status('Gmail read-only access was not granted. Nothing was read.');return;}
    if(isSample){isSample=false;rows=[];scanned=false;selectedId='';filter='All';riskFilter='';}token=result.access_token;expires=Date.now()+Math.max(0,(Number(result.expires_in)||0)-5)*1000;connected=true;el('setup').open=false;render();status('Connected. Select Scan inbox to load real messages.');
  },error_callback:()=>{if(epoch!==current)return;connecting=false;refresh();status('Google sign-in did not finish. Nothing was read.');}}).requestAccessToken({prompt:'select_account'});}
  catch{connecting=false;refresh();status('Could not start Google sign-in. Check the client ID and authorized origin.');}
 }
 async function read(url,signal){
  const res=await fetch(url,{method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store',redirect:'error',signal});
  if(!res.ok){const e=new Error('Gmail request failed');e.status=res.status;throw e;}return res.json();
 }
 async function scan(append){
  if(!connected||pending)return;
  if(Date.now()>=expires){reset();status('Google access expired. Reconnect to scan again.');return;}
  const version=epoch, controller=new AbortController();request=controller;pending=true;refresh();status('Reading Gmail metadata…');
  try{
   const listed=await read(listUrl(append?page:''),controller.signal);
   const ids=(listed.messages||[]).slice(0,25).map(x=>x.id).filter(x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x));
   const batch=[];let gone=0;
   for(let i=0;i<ids.length;i+=5){
    const parts=await Promise.all(ids.slice(i,i+5).map(id=>read(detailUrl(id),controller.signal).catch(error=>{if(error.status===404){gone++;return null;}throw error;})));
    batch.push(...parts.filter(Boolean).map(normalize));
   }
   if(version!==epoch)return;
   rows=append?[...new Map([...rows,...batch].map(r=>[r.id,r])).values()]:batch;page=listed.nextPageToken||'';scanned=true;if(!append){filter='All';riskFilter='';}render();
   status(batch.length?'Loaded '+batch.length+' messages.'+(gone?' Some messages moved during the scan.':''):'No messages to show in this batch.');
  }catch(error){
   if(version!==epoch||error.name==='AbortError')return;
   if(error.status===401){reset();status('Google access expired. Reconnect to scan again.');}
   else if(error.status===403)status('Google blocked Gmail access. Check that Gmail API is enabled and your account is a test user.');
   else if(error.status===429)status('Gmail rate-limited this request. Wait a moment before scanning again.');
   else status('Could not load the inbox. No new data was added.');
  }finally{if(version===epoch){pending=false;request=null;refresh();}}
 }
 el('origin').textContent=window.location.origin;
 el('nav-analyse').addEventListener('click',()=>view('analyse'));
 el('nav-inbox').addEventListener('click',()=>view('inbox'));
 el('open-inbox').addEventListener('click',()=>{view('inbox');if(!connected)el('setup').open=true;(connected?el('scan'):el('connect'))?.focus?.();});
 el('message-choice').addEventListener('change',()=>pick(el('message-choice').value));
 el('clear-selection').addEventListener('click',()=>pick(''));
 el('analyse').addEventListener('click',()=>pick(selectedId,true));
 for(const b of (document.querySelectorAll?.('[data-detail]')??[]))b.addEventListener('click',()=>detail(b.dataset.detail));
 document.addEventListener?.('keydown',event=>{if((event.metaKey||event.ctrlKey)&&event.key==='Enter'&&!el('mode-analyse').hidden&&selectedId){event.preventDefault();pick(selectedId,true);}});
 el('try-samples').addEventListener('click',()=>{
   if(connected||connecting)return;
   isSample=true;scanned=true;rows=examples.map(normalize);selectedId='';filter='All';riskFilter='';page='';render();
   status('Sample mode. Nothing was read from Gmail. Select a case to see its evidence.');
 });
 el('connect').addEventListener('click',connect);
 el('scan').addEventListener('click',()=>scan(false));el('more').addEventListener('click',()=>scan(true));
 el('disconnect').addEventListener('click',()=>{const old=token;reset();status('Disconnected. Loaded messages cleared.');if(old)window.google?.accounts?.oauth2?.revoke(old,()=>{});});
 render();
}
