const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const ctx=vm.createContext({console,Set,Map});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../camp-recommendations.js'),'utf8'),ctx);
const ranked=ctx.rankCampRecommendations([
 {camp_id:'a',text:'ＢＢＱ',category:'food',is_done:true},
 {camp_id:'a',text:'BBQ',category:'food',is_done:true},
 {camp_id:'b',text:' bbq ',category:'food',is_done:true},
 {camp_id:'c',text:'花火',category:'activity',is_done:false},
 {camp_id:'d',text:'焚き火',category:'activity',is_done:true},
 {camp_id:'a',text:'   ',is_done:true}
],'text',new Map([['a','2025-01-01'],['b','2026-01-01'],['c','2026-02-01'],['d','2026-03-01']]));
assert.equal(ranked.length,3);assert.equal(ranked[0].key,'bbq');assert.equal(ranked[0].count,2);assert.equal(ranked[0].doneCount,2);assert.equal(ranked[0].category,'food');
assert.equal(ranked[1].label,'焚き火');assert.equal(ranked[2].doneCount,0);
assert.equal(ctx.recommendationKey('  氷　 ２袋 '),'氷 2袋');
const shop=ctx.rankCampRecommendations([{camp_id:'a',item:'牛乳',is_done:true},{camp_id:'b',item:'牛乳',is_done:false}],'item',new Map());
assert.equal(shop[0].count,2);assert.equal(shop[0].doneCount,1);
console.log('PASS: normalized grouping, distinct camp frequency, completed priority, recency, categories, shopping, empty inputs');
ctx.esc=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
vm.runInContext(fs.readFileSync(path.join(__dirname,'../camp-upgrade.js'),'utf8'),ctx);
const linked=ctx.formatCampEntryText('<script>bad()</script>\nhttps://youtu.be/RI0Xmn5icuw\njavascript:alert(1)');
assert(!linked.includes('<script>'));assert(linked.includes('href="https://youtu.be/RI0Xmn5icuw"'));assert(!linked.includes('href="javascript:'));
console.log('PASS: escaped email text and safe video link');
