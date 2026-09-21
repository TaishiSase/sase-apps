// Suggestions come from actual past lists, never invented items.
var campRecommendations = { campId: null, request: 0, todo: [], shopping: [], pending: new Set() };

function recommendationKey(value) {
  return String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('ja-JP');
}

function rankCampRecommendations(rows, field, dates) {
  var groups = new Map();
  rows.forEach(row => {
    var label=String(row[field] || '').trim(), key=recommendationKey(label);
    if(!key)return;
    var date=dates.get(row.camp_id)||'', group=groups.get(key);
    if(!group){group={key,label,category:row.category||'other',camps:new Set(),done:new Set(),lastUsed:date};groups.set(key,group);}
    group.camps.add(row.camp_id);if(row.is_done)group.done.add(row.camp_id);
    if(date>group.lastUsed){group.lastUsed=date;group.label=label;group.category=row.category||'other';}
  });
  return Array.from(groups.values()).map(g=>({...g,count:g.camps.size,doneCount:g.done.size}))
    .sort((a,b)=>b.doneCount-a.doneCount || b.count-a.count || b.lastUsed.localeCompare(a.lastUsed) || a.label.localeCompare(b.label,'ja'));
}

function mountCampRecommendations(camp) {
  campRecommendations={campId:camp.id,request:campRecommendations.request+1,todo:[],shopping:[],pending:new Set()};
  ['todo','shopping'].forEach(kind=>{
    var list=document.getElementById(kind==='todo'?'detailTodos':'detailShopping');
    list.parentElement.querySelector('.camp-inline-form').insertAdjacentHTML('afterend',
      `<div class="camp-recommendations" id="recommendations-${kind}"><h4>過去のキャンプから、もう一度</h4><p class="camp-help">${kind==='todo'?'やったこと・過去に登録したこと':'買ったもの・過去に登録したもの'}をワンタップで追加。</p><div class="recommendation-options">候補を読み込み中…</div><p class="recommendation-status" role="status"></p></div>`);
  });
  loadCampRecommendations(camp.id,campRecommendations.request);
}

async function readRecommendationRows(table, columns, ids) {
  var rows=[];
  for(var offset=0;;offset+=1000){
    var r=await db.from(table).select(columns).in('camp_id',ids).order('id').range(offset,offset+999);
    if(r.error)throw r.error;rows.push(...(r.data||[]));if(!r.data||r.data.length<1000)return rows;
  }
}

async function loadCampRecommendations(campId, request) {
  function isCurrent(){return currentCampId===campId && campRecommendations.request===request;}
  try {
    var today=new Date(),localDate=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');
    var past=await db.from('camps').select('id,start_date,end_date').neq('id',campId)
      .or('status.eq.completed,end_date.lt.'+localDate).order('start_date',{ascending:false,nullsFirst:false}).limit(60);
    if(past.error)throw past.error;if(!isCurrent())return;
    var camps=past.data||[],ids=camps.map(c=>c.id),dates=new Map(camps.map(c=>[c.id,c.start_date||c.end_date||'']));
    var rows=ids.length?await Promise.all([
      readRecommendationRows('camp_todos','id,camp_id,text,category,is_done',ids),
      readRecommendationRows('camp_shopping','id,camp_id,item,is_done',ids)
    ]):[[],[]];
    if(!isCurrent())return;
    campRecommendations.todo=rankCampRecommendations(rows[0],'text',dates);
    campRecommendations.shopping=rankCampRecommendations(rows[1],'item',dates);
    renderCampRecommendations();
  } catch(e) {
    if(!isCurrent())return;
    ['todo','shopping'].forEach(kind=>{
      var target=document.querySelector('#recommendations-'+kind+' .recommendation-options');
      if(target){target.textContent='過去のリストを読み込めませんでした。';var retry=document.createElement('button');retry.type='button';retry.className='camp-secondary';retry.textContent='再読み込み';retry.onclick=()=>loadCampRecommendations(campId,request);target.appendChild(retry);}
    });
  }
}

function currentRecommendationKeys(kind) {
  var selector=kind==='todo'?'#detailTodos .todo-text':'#detailShopping .shop-text';
  return new Set(Array.from(document.querySelectorAll(selector)).map(el=>recommendationKey(el.textContent)));
}

function renderCampRecommendations() {
  if(currentCampId!==campRecommendations.campId)return;
  ['todo','shopping'].forEach(kind=>{
    var target=document.querySelector('#recommendations-'+kind+' .recommendation-options');if(!target)return;
    var expanded=target.querySelector('details')?.open,existing=currentRecommendationKeys(kind),rows=campRecommendations[kind];
    if(!rows.length){target.innerHTML='<p class="camp-help">過去のリストが増えると、ここに候補が並びます。</p>';return;}
    function button(row,index){
      var added=existing.has(row.key),pending=campRecommendations.pending.has(kind+':'+row.key);
      var evidence=row.doneCount?(kind==='todo'?'実施済み':'購入済み')+' '+row.doneCount+'回':'過去の'+row.count+'キャンプで登録';
      return `<button type="button" class="recommendation-chip" data-index="${index}" ${added||pending?'disabled':''}><span>${esc(row.label)}</span><small>${added?'✓ 追加済み':pending?'保存中…':evidence+' · ＋追加'}</small></button>`;
    }
    target.innerHTML='<div class="recommendation-grid">'+rows.slice(0,6).map(button).join('')+'</div>'+
      (rows.length>6?`<details ${expanded?'open':''}><summary>もっと見る（${rows.length-6}件）</summary><div class="recommendation-grid">${rows.slice(6).map((row,i)=>button(row,i+6)).join('')}</div></details>`:'');
    target.querySelectorAll('[data-index]').forEach(button=>button.onclick=()=>addCampRecommendation(kind,Number(button.dataset.index)));
  });
}

async function addCampRecommendation(kind,index) {
  var state=campRecommendations,campId=state.campId,row=state[kind][index],key=kind+':'+row?.key;
  if(!row||currentCampId!==campId||state.pending.has(key)||currentRecommendationKeys(kind).has(row.key))return;
  var table=kind==='todo'?'camp_todos':'camp_shopping',field=kind==='todo'?'text':'item';
  var status=document.querySelector('#recommendations-'+kind+' .recommendation-status');
  state.pending.add(key);pendingCampWrites++;renderCampRecommendations();status.textContent='保存中…';
  try {
    // Check the current server state as well, in case someone else added it since the last sync.
    var existing=await db.from(table).select(field).eq('camp_id',campId);
    if(existing.error)throw existing.error;
    var duplicate=(existing.data||[]).some(item=>recommendationKey(item[field])===row.key);
    if(!duplicate){
      var payload={camp_id:campId,is_done:false};payload[field]=row.label;
      if(kind==='todo')payload.category=row.category;else payload.assignee=null;
      var result=await db.from(table).insert(payload).select('id').single();
      if(result.error||!result.data)throw result.error||Error('保存できませんでした');
    }
    await syncCampLists(campId);
    status.textContent=duplicate?'すでに今回のリストに追加されています。':'「'+row.label+'」を追加しました。';
  }catch(e){status.textContent='追加できませんでした。通信を確認して、もう一度タップしてください。';}
  finally{state.pending.delete(key);pendingCampWrites--;if(campRecommendations===state)renderCampRecommendations();}
}
