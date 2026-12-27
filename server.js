const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch {}
const { SMM_API_KEY, VIP_CODE = '', PORT = 3000 } = process.env;
if (!SMM_API_KEY || VIP_CODE.length < 8) {
  console.error('Remplissez .env : SMM_API_KEY et VIP_CODE (8 caractères minimum).'); process.exit(1);
}
const reply = require('./bot');
const files = { '/': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'], '/app.js': ['app.js', 'text/javascript'] };
const hits = new Map(), sessions = new Map();
const hash = s => crypto.createHash('sha256').update(String(s)).digest();
setInterval(() => hits.clear(), 60000);

http.createServer((req, res) => {
  const send = (code, data) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(data)); };
  if (req.method === 'GET' && files[req.url]) {
    const [name, type] = files[req.url];
    res.writeHead(200, { 'Content-Type': type + '; charset=utf-8' });
    return fs.createReadStream(path.join(__dirname, 'public', name)).pipe(res);
  }
  if (req.method !== 'POST' || req.url !== '/chat') return send(404, { error: 'Introuvable' });
  const ip = req.socket.remoteAddress, n = (hits.get(ip) || 0) + 1;
  hits.set(ip, n);
  if (n > 30) return send(429, { error: 'Trop de messages. Patientez une minute.' });
  let body = '';
  req.on('data', d => { body += d; if (body.length > 4000) req.destroy(); });
  req.on('end', async () => {
    try {
      const { message = '', code = '', id = '' } = JSON.parse(body);
      const user = crypto.timingSafeEqual(hash(code), hash(VIP_CODE)) ? 'admin' : reply.find(hash(code).toString('hex'));
      if (!user) return send(401, { error: 'Code VIP incorrect.' });
      const key = user + ':' + String(id).slice(0, 64);
      if (!sessions.has(key)) sessions.set(key, {});
      send(200, { reply: await reply(String(message).trim(), sessions.get(key), user) });
    } catch (e) { console.error(e.message); send(500, { error: 'Le panel ne répond pas. Réessayez.' }); }
  });
}).listen(PORT, () => console.log('Chatbot VIP : http://localhost:' + PORT));
