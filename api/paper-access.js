const crypto = require('node:crypto');
const {supabaseUrl, supabaseKey} = require('../config.json');
const library = require('../papers/library.json');

module.exports = async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  const token = req.headers.authorization || '';
  if(req.method !== 'POST' || !/^Bearer [\w.-]+$/.test(token)) return res.status(401).end();
  const id = req.query.id;
  if(!library.some(p=>p.id===id&&!p.abstract)) return res.status(404).end();
  const headers = {apikey:supabaseKey,Authorization:token};
  try {
    const auth = await fetch(supabaseUrl+'/auth/v1/user',{headers});
    if(!auth.ok) return res.status(401).end();
    const user = await auth.json();
    if(!user.id) return res.status(403).end();
    const role = await fetch(supabaseUrl+'/rest/v1/sase_accounts?select=member&user_id=eq.'+encodeURIComponent(user.id),{headers});
    if(!role.ok || (await role.json())[0]?.member!=='papa') return res.status(403).end();
    const key = crypto.createHmac('sha256',process.env.PAPERS_READER_SECRET).update(id).digest('base64');
    return res.status(200).json({key});
  } catch {return res.status(503).end()}
};
