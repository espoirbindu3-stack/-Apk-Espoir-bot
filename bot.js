const URL_API = 'https://viraldigboost.com/api/v2';
let cache = { at: 0, list: [] };
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const FILE = path.join(__dirname, 'data.json');
// Fichier illisible = arrêt au démarrage, pour ne jamais écraser les soldes.
const db = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE)) : { clients: {}, orders: {} };
const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db, null, 1)); fs.renameSync(FILE + '.tmp', FILE); };
const round = n => Math.round(n * 1e5) / 1e5;
const price = (rate, user) => round(rate * (user === 'admin' ? 1 : 1 + (Number(process.env.MARGE) || 0) / 100));

async function api(params) {
  const r = await fetch(URL_API, { method: 'POST', body: new URLSearchParams({ key: process.env.SMM_API_KEY, ...params }), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function services() {
  if (Date.now() - cache.at > 300000) {
    const list = await api({ action: 'services' });
    if (!Array.isArray(list)) throw new Error(list.error || 'Réponse inattendue');
    cache = { at: Date.now(), list };
  }
  return cache.list;
}
const HELP = 'Que puis-je faire pour vous ?\n• services tiktok followers\n• commander\n• solde\n• statut 12345\n• refill 12345\n• recharger\n• support\nÉcrivez « annuler » pour arrêter une commande.';

async function ai(question) {
  if (!process.env.AI_API_KEY) return null;
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', signal: AbortSignal.timeout(20000),
      headers: { 'x-api-key': process.env.AI_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 400, messages: [{ role: 'user', content: question }],
        system: 'Tu es l’assistant de Viraldigboost, un panel SMM. Réponds brièvement, dans la langue du client. Tu ne peux rien exécuter et tu n’inventes ni prix, ni délai, ni garantie. Commandes à proposer : services <mots>, commander, solde, statut <n°>, refill <n°>, recharger, support.' }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error?.message);
    return d.content.filter(c => c.type === 'text').map(c => c.text).join('') || null;
  } catch (e) { console.error('IA :', e.message); return null; }
}

function admin(cmd, rest) {
  if (cmd === 'clients') return Object.entries(db.clients).map(([n, c]) => `${n} : ${c.balance} $`).join('\n') || 'Aucun client.';
  if (cmd === 'client') {
    const name = rest[1];
    if (rest[0] !== 'nouveau' || !/^[a-z0-9_-]{2,20}$/.test(name || '') || name === 'admin' || Object.hasOwn(db.clients, name)) return 'Usage : client nouveau jean (nom libre, sans espace)';
    const code = crypto.randomBytes(9).toString('base64url');
    db.clients[name] = { hash: crypto.createHash('sha256').update(code).digest('hex'), balance: 0 }; save();
    return `Client ${name} créé.\nCode : ${code}\nNotez-le, il ne sera plus affiché.`;
  }
  const [name, sum] = rest, n = Number(String(sum).replace(',', '.'));
  if (!Object.hasOwn(db.clients, name) || !n) return 'Usage : crediter jean 5 (montant négatif pour retirer)';
  const c = db.clients[name];
  if (c.balance + n < 0) return `Solde insuffisant : ${c.balance} $`;
  c.balance = round(c.balance + n); save();
  return `Nouveau solde de ${name} : ${c.balance} $`;
}

module.exports = async function reply(text, s, user) {
  const t = text.toLowerCase(), [cmd, ...rest] = t.split(/\s+/);
  if (cmd === 'annuler' || cmd === 'non') { delete s.order; return 'Commande annulée. Rien n’a été débité.'; }
  if (s.order) return step(text, s, user);
  if (user === 'admin' && ['clients', 'client', 'crediter', 'créditer'].includes(cmd)) return admin(cmd, rest);
  if (cmd === 'commander') { s.order = {}; return rest[0] ? step(rest[0], s, user) : 'Quel est le numéro (ID) du service ? Cherchez-le avec « annuler » puis « services instagram ».'; }
  if (cmd === 'services') {
    if (!rest.length) return 'Précisez votre recherche, par exemple : services instagram likes';
    const found = (await services()).filter(x => rest.every(w => `${x.category} ${x.name}`.toLowerCase().includes(w))).sort((a, b) => a.rate - b.rate);
    if (!found.length) return 'Aucun service trouvé. Essayez un seul mot.';
    return found.slice(0, 8).map(x => `#${x.service} ${x.name}\n${price(x.rate, user)} $ / 1000 (min ${x.min}, max ${x.max})`).join('\n\n') + (found.length > 8 ? `\n\n8 moins chers sur ${found.length}. Ajoutez un mot pour affiner.` : '');
  }
  if (cmd === 'solde') {
    if (user !== 'admin') return `Votre solde : ${db.clients[user].balance} $`; const b = await api({ action: 'balance' }); return b.error || `Solde : ${b.balance} ${b.currency}`; }
  if (cmd === 'statut' || cmd === 'refill') {
    if (!/^\d+$/.test(rest[0] || '')) return `Indiquez le numéro de commande : ${cmd} 12345`;
    const own = db.orders[rest[0]];
    if (user !== 'admin' && own?.user !== user) return 'Commande introuvable sur votre compte.';
    const r = await api({ action: cmd === 'statut' ? 'status' : 'refill', order: rest[0] });
    if (r.error || r.refill?.error) return r.error || r.refill.error;
    let back = '';
    if (cmd === 'statut' && own && own.user !== 'admin' && !own.refunded && ['Canceled', 'Partial'].includes(r.status)) {
      const part = r.status === 'Canceled' ? 1 : Math.min(1, Math.max(0, Number(r.remains) / own.qty || 0));
      const sum = round(own.cost * part);
      own.refunded = true; db.clients[own.user].balance = round(db.clients[own.user].balance + sum); save();
      back = `\nRemboursé : ${sum} $`;
    }
    if (user !== 'admin' && cmd === 'statut') return `Commande ${rest[0]} : ${r.status}\nRestant : ${r.remains}${back}`;
    return cmd === 'refill' ? `Refill demandé (n° ${r.refill}).` : `Commande ${rest[0]} : ${r.status}\nRestant : ${r.remains}\nDépart : ${r.start_count}\nCoût : ${r.charge} ${r.currency}${back}`;
  }
  if (user !== 'admin' && /^(recharger|ajouter des fonds)$/.test(t)) return 'Contactez le support pour créditer votre compte : +243824387288';
  if (/^(recharger|ajouter des fonds)$/.test(t)) return 'Rechargez depuis votre compte sur https://viraldigboost.com (Mobile Money, carte, crypto).';
  if (/^(support|assistance|contact)$/.test(t)) return 'Support : +243824387288\ninfoviraldigboost@gmail.com';
  const menu = user === 'admin' ? HELP + '\n\nAdmin : clients, client nouveau jean, crediter jean 5' : HELP;
  if (t === 'aide') return menu;
  return (await ai(text)) || menu;
};
module.exports.find = h => Object.keys(db.clients).find(n => db.clients[n].hash === h);

async function step(text, s, user) {
  const o = s.order, v = text.trim();
  if (!o.service) {
    const found = (await services()).find(x => String(x.service) === v.replace('#', ''));
    if (!found) return 'ID introuvable. Entrez un autre ID ou « annuler ».';
    if (found.type !== 'Default') return 'Ce type de service se commande sur le site. Entrez un autre ID ou « annuler ».';
    o.service = found; return `${found.name}\nCollez le lien public (https://…).`;
  }
  if (!o.link) {
    if (!/^https?:\/\/\S+$/.test(v)) return 'Ce lien n’est pas valide. Il doit commencer par https://';
    o.link = v; return `Quelle quantité ? (${o.service.min} à ${o.service.max})`;
  }
  if (!o.qty) {
    const q = Number(v);
    if (!Number.isInteger(q) || q < +o.service.min || q > +o.service.max) return `Entrez un nombre entre ${o.service.min} et ${o.service.max}.`;
    o.qty = q; o.cost = round(q * price(o.service.rate, user) / 1000);
    return `À confirmer :\n${o.service.name}\n${o.link}\nQuantité : ${q}\nPrix : ${round(q * price(o.service.rate, user) / 1000)} $\n\nRépondez « oui » ou « non ».`;
  }
  if (v.toLowerCase() !== 'oui') return 'Répondez « oui » pour commander ou « non » pour annuler.';
  delete s.order; // évite un double débit
  const c = user === 'admin' ? null : db.clients[user];
  if (c) {
    if (c.balance < o.cost) return `Solde insuffisant : ${c.balance} $, il faut ${o.cost} $.`;
    c.balance = round(c.balance - o.cost); save(); // débit avant l'appel
  }
  const refund = () => { if (c) { c.balance = round(c.balance + o.cost); save(); } };
  try {
    const r = await api({ action: 'add', service: o.service.service, link: o.link, quantity: o.qty });
    if (r.order) { db.orders[r.order] = { user, qty: o.qty, cost: o.cost }; save(); return `Commande envoyée. Numéro : ${r.order}`; }
    refund(); console.error('Commande refusée :', r.error);
    return user === 'admin' ? `Refusée : ${r.error}` : 'Commande refusée, rien n’a été débité. Contactez le support.';
  } catch (e) {
    console.error('À VÉRIFIER :', user, o.service.service, o.link, o.qty, o.cost, e.message);
    return 'Réponse non reçue. Ne recommandez pas : contactez le support pour vérifier.';
  }
}
