// Shared planning, day-of packing and memories. Each addition is a separate row.
var campConfig, campGearRows = [], originalTodos = [], originalShopping = [], sharedCampId = null;
var campSyncTimer, campSyncBusy = false, pendingCampWrites = 0;
var entryClient, entryClientCamp, gearReturnCamp = null;
var notePreviewObserver, notePreviewNodes = new Set(), notePreviewId = 0;

function installNotePreviews() {
  function measure(text) {
    if(!text.clientHeight || text.classList.contains('is-expanded'))return;
    text.nextElementSibling.hidden=text.scrollHeight<=text.clientHeight+1;
  }
  if(!notePreviewObserver)notePreviewObserver=new ResizeObserver(entries=>entries.forEach(entry=>measure(entry.target)));
  notePreviewNodes.forEach(text=>{if(!text.isConnected){notePreviewObserver.unobserve(text);notePreviewNodes.delete(text);}});
  document.querySelectorAll('#detailContent .notes-text,#entries-memo .camp-entry-body').forEach(text=>{
    if(notePreviewNodes.has(text))return;
    text.classList.add('camp-note-preview');text.id='camp-note-preview-'+(++notePreviewId);
    var button=document.createElement('button');button.type='button';button.className='camp-note-more';button.textContent='more';button.hidden=true;
    button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls',text.id);
    button.onclick=()=>{
      var expanded=text.classList.toggle('is-expanded');
      button.textContent=expanded?'閉じる':'more';button.setAttribute('aria-expanded',String(expanded));
    };
    text.after(button);notePreviewNodes.add(text);notePreviewObserver.observe(text);
    requestAnimationFrame(()=>measure(text));
  });
}

function campNotice(message) {
  document.getElementById('familyStatus').textContent = message;
}

function formatCampEntryText(value) {
  return String(value).split(/(https?:\/\/[^\s<>"']+)/g).map(part=>
    /^https?:\/\//.test(part)?'<a href="'+esc(part)+'" target="_blank" rel="noopener noreferrer">'+esc(part)+'</a>':esc(part)
  ).join('');
}

function entryDb(campId) {
  if (entryClientCamp !== campId) {
    entryClient = window.supabase.createClient(campConfig.supabaseUrl, campConfig.supabaseKey, {
      global: { headers: { 'x-camp-id': campId } },
      accessToken: async () => (await db.auth.getSession()).data.session?.access_token || null
    });
    entryClientCamp = campId;
  }
  return entryClient;
}

function entrySection(kind, title, help, placeholder, stages) {
  return `<section class="detail-section shared-section" data-stages="${stages}">
    <h3 class="detail-section-title">${title}</h3>
    <div id="entries-${kind}" class="camp-entries" aria-live="polite">読み込み中…</div>
    <details class="camp-entry-compose"><summary>＋ ${kind==='email'?'メールを追加':kind==='feedback'?'振り返りを追加':'メモを追加'}</summary><form class="camp-entry-form" onsubmit="addCampEntry(event,'${kind}')">
      <label for="entry-${kind}">${kind==='email'?'メール本文':kind==='feedback'?'振り返り・次回に向けて':'みんなへのメモ'}</label>
      <textarea id="entry-${kind}" name="body" rows="${kind==='email'?3:2}" maxlength="20000" placeholder="${placeholder}" required></textarea>
      <div class="camp-entry-footer"><input name="author" aria-label="投稿する人の名前（任意）" maxlength="80" placeholder="名前（任意）"><button class="camp-primary" type="submit">${kind==='email'?'メールを保存':'追加する'}</button></div>
      <p class="camp-form-status" role="status"></p>
    </form></details></section>`;
}

function renderCollaboration(camp) {
  document.getElementById('btnEdit').hidden=!!sharedCampId;
  document.getElementById('btnDelete').hidden=!!sharedCampId;
  if(sharedCampId){
    var back=document.querySelector('#viewDetail .btn-back');back.textContent='← 概要';
    back.onclick=()=>document.querySelector('.camp-tabs [data-stage=overview]').click();
  }
  var body = document.querySelector('#detailContent .detail-body');
  var cover = window.CAMP_COVERS && window.CAMP_COVERS[camp.id];
  if (cover) {
    var figure = document.createElement('figure');
    figure.className = 'detail-section camp-cover';
    figure.dataset.stages = 'overview';
    var coverImage = document.createElement('img');
    coverImage.src = cover.src; coverImage.alt = cover.alt || 'キャンプのイメージ';
    coverImage.width = 1672; coverImage.height = 941;
    coverImage.fetchPriority = 'high';
    coverImage.onerror = () => figure.remove();
    figure.append(coverImage);
    if (cover.generated) {
      var caption = document.createElement('figcaption');
      caption.textContent = 'AIイメージ'; figure.append(caption);
    }
    body.prepend(figure);
  }
  document.getElementById('detailTodos').insertAdjacentHTML('beforebegin','<p id="campProgress" class="camp-help" role="status"></p>');
  document.getElementById('detailTodos').insertAdjacentHTML('afterend', `
    <form class="camp-inline-form" onsubmit="addSharedItem(event,'todo')"><label class="sr-only" for="quickTodo">やりたいこと</label><input id="quickTodo" name="text" placeholder="例：焚き火でマシュマロ" maxlength="500" required><select name="category" aria-label="やりたいことの種類"><option value="activity">遊び</option><option value="food">料理</option><option value="other">その他</option></select><button class="camp-primary" type="submit">追加</button><p class="camp-form-status" role="status"></p></form>`);
  document.getElementById('detailShopping').insertAdjacentHTML('afterend', `
    <form class="camp-inline-form" onsubmit="addSharedItem(event,'shopping')"><label class="sr-only" for="quickShopping">買うもの</label><input id="quickShopping" name="text" placeholder="例：お肉、氷、飲み物" maxlength="500" required><select name="assignee" aria-label="買い出し担当"><option value="">担当未定</option>${currentCampMembers.map(m=>`<option value="${esc(m.name)}">${esc(m.name)}</option>`).join('')}</select><button class="camp-primary" type="submit">追加</button><p class="camp-form-status" role="status"></p></form>`);
  var gear = document.getElementById('campGearList');
  gear.insertAdjacentHTML('beforebegin', '<button class="camp-secondary camp-gear-link" onclick="openCampGear()">器具リストを開く・追加する →</button>');
  var actions = body.querySelector('.detail-actions');
  actions.insertAdjacentHTML('beforebegin',
    entrySection('memo','共有メモ','連絡事項や持ち寄りの相談を、ひとつずつ残せます。','例：集合前にスーパーへ寄ります。','prepare day')+
    entrySection('email','キャンプ場からのメール','予約案内やチェックイン情報を貼り付けて共有。リンクを開く人に見せたい内容だけ保存してください。','メールの本文をここに貼り付けてください。','prepare day')+
    entrySection('feedback','みんなの振り返り','よかったこと・困ったこと・次回やりたいことを残しましょう。','例：夜は冷えたので、次は厚めの上着を。','memories'));
  document.querySelectorAll('.camp-entry-form [name=author]').forEach(input=>{
    try { input.value=localStorage.getItem('camp-author')||''; } catch(e) {}
  });
  document.getElementById('expDescInput').setAttribute('aria-label','支払い内容');
  document.getElementById('expAmountInput').setAttribute('aria-label','支払った金額（円）');
  document.getElementById('expPaidByInput').setAttribute('aria-label','支払った人');
  document.getElementById('expAmountInput').min='1';
  mountCampRecommendations(camp);
  installNotePreviews();
}

async function addSharedItem(event, kind) {
  event.preventDefault();
  var form=event.currentTarget, input=form.elements.text, value=input.value.trim(), campId=currentCampId;
  if (!value || form.dataset.saving) return;
  var payload=kind==='todo'?{text:value, category:form.elements.category.value}:{item:value, assignee:form.elements.assignee.value||null};
  payload.camp_id=campId; payload.is_done=false;
  await runCampForm(form, async()=>{
    var result=await db.from(kind==='todo'?'camp_todos':'camp_shopping').insert(payload).select('id').single();
    if(result.error||!result.data)throw result.error||Error('追加できませんでした');
    input.value='';
    await syncCampLists(campId);
  });
}

async function runCampForm(form, save) {
  var button=form.querySelector('button[type=submit]'), status=form.querySelector('.camp-form-status');
  form.dataset.saving='true'; button.disabled=true; pendingCampWrites++;
  status.textContent='保存中…';
  try { await save(); status.textContent='保存しました。みんなに共有されます。'; }
  catch(e) { console.error(e); status.textContent='保存できませんでした。入力内容は残っています。通信を確認してもう一度お試しください。'; }
  finally { delete form.dataset.saving; button.disabled=false; pendingCampWrites--; }
}

async function addCampEntry(event, kind) {
  event.preventDefault();
  var form=event.currentTarget, body=form.elements.body.value.trim(), author=form.elements.author.value.trim(), campId=currentCampId;
  if(!body||form.dataset.saving)return;
  await runCampForm(form,async()=>{
    var result=await entryDb(campId).from('camp_entries').insert({camp_id:campId,kind,body,author}).select('id').single();
    if(result.error||!result.data)throw result.error||Error('追加できませんでした');
    form.elements.body.value='';
    try {localStorage.setItem('camp-author',author);}catch(e){}
    await refreshCampEntries(campId);
  });
}

async function refreshCampEntries(campId) {
  var result=await entryDb(campId).from('camp_entries').select('*').eq('camp_id',campId).order('created_at');
  if(currentCampId!==campId)return;
  ['memo','email','feedback'].forEach(kind=>{
    var el=document.getElementById('entries-'+kind); if(!el)return;
    if(result.error){ if(!el.dataset.loaded)el.textContent='読み込めませんでした。通信を確認して、更新してください。'; return; }
    el.dataset.loaded='true';
    var rows=(result.data||[]).filter(e=>e.kind===kind);
    var html=rows.map(e=>`<article class="camp-entry"><div class="camp-entry-meta"><span>${esc(e.author||'メンバー')} · ${esc(new Date(e.created_at).toLocaleString('ja-JP',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}))}</span><button class="camp-entry-delete" aria-label="投稿を削除" onclick="deleteCampEntry('${e.id}',this)">削除</button></div>${kind==='email'?'<details><summary>'+esc(e.body.split('\n')[0].slice(0,70))+'</summary>':''}<p class="camp-entry-body">${formatCampEntryText(e.body)}</p>${kind==='email'?'</details>':''}</article>`).join('')||'';
    // Preserve an opened email and selection when there are no remote changes.
    if(el.dataset.content!==html){el.innerHTML=html;el.dataset.content=html;}
  });
  installNotePreviews();
  return !result.error;
}

async function deleteCampEntry(id, button) {
  if(!confirm('この投稿を削除しますか？'))return;
  var campId=currentCampId;button.disabled=true;pendingCampWrites++;
  try {
    var r=await entryDb(campId).from('camp_entries').delete().eq('camp_id',campId).eq('id',id).select('id').single();
    if(r.error||!r.data)throw r.error||Error('削除できませんでした');
    await refreshCampEntries(campId);
  }catch(e){campNotice('削除できませんでした。通信を確認してください。');}
  finally{button.disabled=false;pendingCampWrites--;}
}

async function copyCampLink() {
  var url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('camp',currentCampId);
  try {await navigator.clipboard.writeText(url.toString());campNotice('共有リンクをコピーしました。LINEなどに貼り付けて送れます。');}
  catch(e){window.prompt('このリンクをコピーして送ってください',url.toString());}
}

function openCampGear(){gearReturnCamp=currentCampId;showGearView();}
async function returnFromGear(){if(gearReturnCamp){var id=gearReturnCamp;gearReturnCamp=null;await loadGearItems();await showCampDetail(id);}else showListView();}

function buildGearSectionHtml(selectedIds) {
  if(!gearItems.length)return '<p class="camp-empty">器具リストにテントやチェアを登録すると、ここで持参するものを選べます。</p>';
  var selected=new Set(selectedIds), packed=new Set(campGearRows.filter(g=>g.is_packed).map(g=>g.gear_item_id));
  return `<p class="camp-gear-count">持参 ${selected.size}点 · 積み込み済み ${packed.size}点</p>`+GEAR_CATS.map(cat=>{
    var items=gearItems.filter(g=>g.category===cat.key);if(!items.length)return '';
    var chosen=items.filter(g=>selected.has(g.id)).length;
    return `<details class="gear-check-category" data-category="${cat.key}"><summary class="gear-check-cat-label">${cat.icon} ${cat.label}<span> ${chosen} / ${items.length}点</span></summary>`+items.map(g=>`<div class="camp-gear-row ${selected.has(g.id)?'selected':''}"><label class="gear-check-label"><input type="checkbox" ${selected.has(g.id)?'checked':''} onchange="toggleCampGear('${g.id}',this.checked,this)"><span>${esc(g.name)}</span><small>持参する</small></label>${selected.has(g.id)?`<label class="camp-packed"><input type="checkbox" ${packed.has(g.id)?'checked':''} onchange="togglePackedGear('${g.id}',this.checked,this)">積み込み済み</label>`:''}</div>`).join('')+'</details>';
  }).join('');
}

async function toggleCampGear(id, checked, input) {
  var campId=currentCampId;input.disabled=true;pendingCampWrites++;
  try{
    var r=checked?await entryDb(campId).from('camp_gear').insert({camp_id:campId,gear_item_id:id}).select('*').single():await entryDb(campId).from('camp_gear').delete().eq('camp_id',campId).eq('gear_item_id',id).select('id');
    if(r.error)throw r.error;
    await syncCampLists(campId);
  }catch(e){input.checked=!checked;campNotice('持ち物を保存できませんでした。もう一度お試しください。');}
  finally{input.disabled=false;pendingCampWrites--;}
}

async function togglePackedGear(id, checked, input) {
  var campId=currentCampId;input.disabled=true;pendingCampWrites++;
  try{
    var r=await entryDb(campId).from('camp_gear').update({is_packed:checked}).eq('camp_id',campId).eq('gear_item_id',id).select('id').single();
    if(r.error||!r.data)throw r.error||Error('保存できませんでした');
    await syncCampLists(campId);
  }catch(e){input.checked=!checked;campNotice('積み込みチェックを保存できませんでした。もう一度お試しください。');}
  finally{input.disabled=false;pendingCampWrites--;}
}

async function syncCampLists(campId) {
  var results=await Promise.all([
    db.from('camp_todos').select('*').eq('camp_id',campId).order('created_at'),
    db.from('camp_shopping').select('*').eq('camp_id',campId).order('created_at'),
    entryDb(campId).from('camp_gear').select('*').eq('camp_id',campId),
    db.from('gear_items').select('*').order('created_at')
  ]);
  if(currentCampId!==campId||!document.getElementById('viewDetail').classList.contains('active'))return;
  if(results.some(r=>r.error))return false;
  var [todos,shopping,gear,master]=results.map(r=>r.data||[]);
  if(pendingChecks.size)return;
  document.getElementById('detailTodos').innerHTML=todos.length?['food','activity','other'].map(cat=>{
    var rows=todos.filter(t=>(t.category||'other')===cat);return rows.length?`<div class="todo-category-label">${{food:'🍳 料理',activity:'🎯 遊び',other:'✨ その他'}[cat]}</div>`+rows.map(todoRow).join(''):'';
  }).join(''):'<p class="camp-empty">やってみたいことを追加しましょう。</p>';
  document.getElementById('detailShopping').innerHTML=shopping.length?shopping.map(shopRow).join(''):'<p class="camp-empty">必要なものを追加しましょう。</p>';
  campGearRows=gear;gearItems=master;
  var gearEl=document.getElementById('campGearList'), openCategories=Array.from(gearEl.querySelectorAll('details[open]')).map(d=>d.dataset.category);
  gearEl.innerHTML=buildGearSectionHtml(gear.map(g=>g.gear_item_id));
  openCategories.forEach(cat=>{var d=gearEl.querySelector('[data-category="'+cat+'"]');if(d)d.open=true;});
  updatePreparationCount();renderCampRecommendations();return true;
}

function startCampSync(campId) {
  clearInterval(campSyncTimer);
  campSyncTimer=setInterval(async()=>{
    if(document.hidden||currentCampId!==campId||campSyncBusy||pendingCampWrites||pendingChecks.size||!document.getElementById('viewDetail').classList.contains('active'))return;
    campSyncBusy=true;
    try{await syncCampLists(campId);await refreshCampEntries(campId);}catch(e){console.error(e);}finally{campSyncBusy=false;}
  },20000);
}

// Only change rows the editor actually touched; preserve another participant's additions/checks.
async function saveListChanges(table,campId,rows,original,fields) {
  var keep=new Set(rows.map(r=>r.id).filter(Boolean));
  for(var old of original.filter(r=>!keep.has(r.id))){
    var deleted=await db.from(table).delete().eq('id',old.id).eq('camp_id',campId);
    if(deleted.error)throw deleted.error;
  }
  for(var row of rows){
    var old=original.find(r=>r.id===row.id), patch={};
    fields.forEach(field=>{var value=row[field]??null;if(!old||value!==(old[field]??null))patch[field]=value;});
    if(!Object.keys(patch).length)continue;
    var result;
    if(old) result=await db.from(table).update(patch).eq('id',row.id).eq('camp_id',campId).select('id').single();
    else {result=await db.from(table).insert({...patch,camp_id:campId}).select('id').single();if(result.data){row.id=result.data.id;original.push({...row});}}
    if(result.error)throw result.error;
  }
}
