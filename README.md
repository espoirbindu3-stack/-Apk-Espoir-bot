# Chatbot VIP Viraldigboost
1. Installez Node.js 20.12 ou plus (aucune dépendance à installer).
2. Copiez `.env.example` en `.env`.
3. Mettez votre clé API (https://viraldigboost.com/account) et un code VIP long.
4. Lancez `npm start`, puis ouvrez http://localhost:3000

## Comptes clients
VIP_CODE est le code administrateur (il dépense VOTRE solde). Connecté avec lui :
`client nouveau jean`, puis `crediter jean 5` après avoir reçu son paiement, et `clients`.
MARGE = votre bénéfice en %. Le remboursement d’une commande annulée ou partielle se fait
quand on demande son statut. Les commandes notées « À VÉRIFIER » dans la console sont à
contrôler sur le panel (recréditez avec `crediter` si rien n’est parti).
Sauvegardez `data.json` (soldes) : il faut un hébergeur avec disque permanent, et une seule instance.

## IA (optionnel)
Mettez une clé API Anthropic (payante) dans AI_API_KEY pour les questions libres.

Sécurité : ne partagez jamais VIP_CODE. En ligne, utilisez HTTPS
et ne publiez jamais le fichier `.env`. Derrière un proxy, la limite de 30 messages/minute
est partagée entre tous les visiteurs.
