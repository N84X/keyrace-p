const http = require('node:http');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const WebSocket = require('./vendor/ws');
const Romaji = require('./public/romaji');
const Kana = require('./public/kana');
const port = Number(process.env.PORT || 3000);
const types = {
  'index.html':'text/html; charset=utf-8', 'game.js':'text/javascript', 'romaji.js':'text/javascript', 'kana.js':'text/javascript',
  'style.css':'text/css'
};
const pages = new Map(Object.keys(types).map(name => [
  name, fs.readFileSync(path.join(__dirname, 'public', name))
]));
const server = http.createServer((req, res) => {
  const name = req.url === '/' ? 'index.html' : req.url.slice(1);
  if (!pages.has(name)) { res.writeHead(404).end(); return; }
  res.writeHead(200, {'Content-Type':types[name], 'Cache-Control':'no-store'}).end(pages.get(name));
});
const sockets = new WebSocket.Server({noServer:true, maxPayload:512});
server.on('upgrade', (req, socket, head) => {
  if (req.url !== '/race' || req.headers.origin !== 'http://' + req.headers.host) return socket.destroy();
  sockets.handleUpgrade(req, socket, head, ws => sockets.emit('connection', ws, req));
});
function loadPrompts() {
  try {
    const entries = JSON.parse(fs.readFileSync(path.join(__dirname, 'prompts.json'), 'utf8').replace(/^\uFEFF/, ''));
    if (!Array.isArray(entries) || !entries.length) throw Error('お題を1件以上登録してください。');
    entries.forEach((entry, index) => {
      if (typeof entry?.text !== 'string' || !entry.text.trim() ||
          typeof entry.romaji !== 'string' || !/^(?:n'|[a-z0-9!?-])+$/.test(entry.romaji)) {
        throw Error((index + 1) + '件目の text と romaji（半角英小文字、数字、!、?、-、んの区切り n\'）を確認してください。');
      }
      if (entry.kana !== undefined) {
        if (typeof entry.kana !== 'string' || !/^[ぁ-ゖーa-z0-9!?-]+$/.test(Kana.normalize(entry.kana))) {
          throw Error((index + 1) + '件目の kana（かな、英数字、!、?、-）を確認してください。');
        }
        entry.kana = Kana.normalize(entry.kana);
      }
    });
    return entries;
  } catch (error) {
    console.error('prompts.json を読み込めません:', error.message);
    process.exit(1);
  }
}
const prompts = loadPrompts();
const kanaPrompts = prompts.filter(entry => entry.kana);
const players = [null, null];
let phase = 'lobby', round = 0, deadline = 0, winner = null, timer, notice = '';
let duration = 30;
let mixed = false;
const maxDuration = Math.floor(0x7fffffff / 1000); // Maximum delay of a Node timer, in seconds.
const hostId = () => players.findIndex(p => p?.local);
let promptIndex = 0;
let deck = [];
let prompt;
function drawPrompt() {
  if (!deck.length) {
    deck = [...(players.some(p => p.mode === 'kana') ? kanaPrompts : prompts)];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    const last = deck.length - 1;
    if (last > 0 && deck[last] === prompt) {
      const j = Math.floor(Math.random() * last);
      [deck[last], deck[j]] = [deck[j], deck[last]];
    }
  }
  prompt = deck.pop();
}
function startPrompt() {
  drawPrompt();
  for (const p of players) {
    p.matcher = p.mode === 'kana' ? Kana.create(prompt.kana) : Romaji.create(prompt.romaji);
    p.promptScore = 0;
    p.missed = false;
  }
}
function resetPlayer(p) {
  Object.assign(p, {ready:false, matcher:null, score:0, correct:0, strokes:0, speed:null, missed:false});
}
function scoreCorrectInput(player) {
  player.correct++;
  if (!mixed) {
    player.score++;
    return;
  }
  const {matcher} = player;
  const points = matcher.done ? 100 : Math.floor(100 * matcher.typed.length / matcher.guide.length);
  // An alternative romaji spelling can change the length of the guide.
  const earned = Math.max(0, points - player.promptScore);
  player.score += earned;
  player.promptScore += earned;
}
function finish() {
  clearTimeout(timer);
  phase = 'finished';
  for (const p of players) {
    p.speed = {total:p.strokes / duration, correct:p.correct / duration, mode:p.mode};
  }
  const [a,b] = players;
  winner = a.score === b.score ? null : Number(b.score > a.score);
  broadcast();
}
function urls() {
  return Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => 'http://' + i.address + ':' + server.address().port);
}
function broadcast() {
  const activePrompt = phase === 'running' ? prompt : null;
  const state = {phase, round, promptIndex, duration, maxDuration, mixed, kanaAvailable:kanaPrompts.length > 0, hostId:hostId(), winner, notice, japanese:activePrompt?.text || '', remaining: Math.max(0,deadline-performance.now()),
    players:players.map(p => p && ({ready:p.ready, score:p.score, mode:p.mode, resultMode:p.speed?.mode,
      typed:p.matcher?.typed || '', guide:p.matcher?.guide || '', missed:p.missed}))};
  players.forEach((p, id) => {
    if (p?.ws.readyState !== WebSocket.OPEN) return;
    p.ws.send(JSON.stringify({...state,id,mode:p.mode,phrase:activePrompt?.[p.mode] || '',speed:p.speed}));
  });
}
sockets.on('connection', (ws, req) => {
  const id = players.indexOf(null);
  if (id < 0) return ws.close(4001,'Room full');
  const player = players[id] = {ws, local:req.socket.remoteAddress === '127.0.0.1', mode:'romaji'};
  resetPlayer(player);
  ws.send(JSON.stringify({urls:urls()}));
  notice = '';
  broadcast();
  ws.on('error', () => ws.terminate());
  ws.on('close', () => {
    players[id] = null;
    clearTimeout(timer);
    phase = 'lobby'; winner = null; notice = '相手が退出しました。次の参加を待っています。';
    players.filter(Boolean).forEach(resetPlayer);
    broadcast();
  });
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || m.round !== round) return;
    if (m.type === 'duration') {
      if (id !== hostId() || !['lobby','finished'].includes(phase)) return;
      if (!Number.isInteger(m.seconds) || m.seconds < 1 || m.seconds > maxDuration || m.seconds === duration) return;
      duration = m.seconds;
      for (const p of players.filter(Boolean)) p.ready = false;
    } else if (m.type === 'inputMode' && ['lobby','finished'].includes(phase)) {
      if (m.mode !== 'romaji' && (m.mode !== 'kana' || !kanaPrompts.length)) return;
      if (m.mode === player.mode) return;
      player.mode = m.mode;
      player.ready = false;
    } else if (m.type === 'ready' && m.duration === duration && (m.mode ?? 'romaji') === player.mode &&
        ['lobby','finished'].includes(phase) && players.every(Boolean)) {
      player.ready = true;
      if (players.every(p => p.ready)) {
        phase = 'countdown'; round++; promptIndex = 0; winner = null; notice = ''; deadline = performance.now() + 3000;
        mixed = players[0].mode !== players[1].mode;
        players.forEach(resetPlayer);
        timer = setTimeout(() => {
          phase = 'running';
          deck = [];
          startPrompt();
          deadline = performance.now() + duration * 1000;
          timer = setTimeout(finish, duration * 1000);
          broadcast();
        }, 3000);
      }
    } else if (m.type === 'key' && phase === 'running') {
      if (performance.now() >= deadline) return finish();
      if (m.promptIndex !== promptIndex) return;
      const kana = player.mode === 'kana';
      if (typeof m.key !== 'string' || (kana ? [...m.key].length : m.key.length) !== 1) return;
      player.strokes++;
      player.missed = !player.matcher.input(kana ? Kana.normalize(m.key) : m.key);
      if (!player.missed) {
        scoreCorrectInput(player);
        if (player.matcher.done) {
          promptIndex++;
          startPrompt();
        }
      }
    } else return;
    broadcast();
  });
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
});
setInterval(() => {
  for (const p of players.filter(Boolean)) {
    if (!p.ws.alive) p.ws.terminate();
    else { p.ws.alive = false; p.ws.ping(); }
  }
}, 15000).unref();
server.on('error', e => { console.error('起動できませんでした:',e.message); process.exit(1); });
server.listen(port,'0.0.0.0', () => console.log('ホスト: http://localhost:'+server.address().port+'\n参加用: '+urls().join(' / ')));
