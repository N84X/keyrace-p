const el = id => document.getElementById(id);
const ws = new WebSocket('ws://' + location.host + '/race');
let state, matcher, wrong = false, deadline;
let audioContext;
function enableSounds() {
  if (!window.AudioContext) return;
  if (!audioContext) audioContext = new AudioContext({latencyHint:'interactive'});
  audioContext.resume().catch(() => {});
}

function playSound(name) {
  if (audioContext?.state !== 'running') return;
  const finish = name === 'finish';
  const notes = finish ? [523.25, 659.25, 783.99] : [640];
  const start = audioContext.currentTime;
  for (const [index, frequency] of notes.entries()) {
    const time = start + index * 0.1;
    const duration = finish ? 0.16 : 0.05;
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(finish ? 0.18 : 0.10, time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    oscillator.connect(gain).connect(audioContext.destination);
    oscillator.start(time);
    oscillator.stop(time + duration);
  }
}

function invite(urls) {
  const list = ['localhost','127.0.0.1'].includes(location.hostname) ? urls : [location.origin];
  el('links').replaceChildren();
  if (!list.length) el('links').textContent = 'LANに接続してから再読み込みしてください。';
  for (const url of list) {
    const row = document.createElement('div'), label = document.createElement('span'), button = document.createElement('button');
    label.className = 'url'; label.textContent = url;
    button.className = 'copy'; button.textContent = 'コピー';
    button.onclick = async () => {
      try { await navigator.clipboard.writeText(url); button.textContent = 'コピー済み'; }
      catch { const range = document.createRange(); range.selectNodeContents(label); getSelection().removeAllRanges(); getSelection().addRange(range); button.textContent = '選択済み'; }
    };
    row.append(label,button); el('links').append(row);
  }
}
function showPhrase(target, s, position, missed) {
  const parts = [s.slice(0,position),s.slice(position,position+1),s.slice(position+1)];
  target.replaceChildren(...parts.map((part,i) => {
    const span = document.createElement('span');
    span.className = ['done',missed ? 'next wrong':'next',''][i]; span.textContent = part; return span;
  }));
}
function countdown() {
  if (state?.phase === 'running') el('clock').textContent = '残り ' + Math.max(0,Math.ceil((deadline-performance.now())/1000)) + ' 秒';
  if (state?.phase === 'countdown') el('title').textContent = 'スタートまで ' + Math.max(1,Math.ceil((deadline-performance.now())/1000));
}
const isDirectKana = () => state?.mode === 'kana' && el('kanaMethod').value === 'jis';
let pendingKana = '';

function inputHint() {
  if (pendingKana) return '続けて濁点か半濁点を入力してください。';
  if (wrong) return 'ミス！ 下線の位置から続けてください。';
  if (isDirectKana()) return '半角英数のままJIS配列で入力してください。Enterでの確定は不要です。';
  return state.mode === 'kana'
    ? '日本語IMEをかな入力に切り替え、表示どおりに入力・確定してください。'
    : 'ローマ字で入力してください（つ：tu / tsu、ん：nn / xn）。';
}
const inputModeLabel = mode => mode === 'kana' ? 'かな入力' : 'ローマ字入力';
setInterval(countdown,100);
ws.onmessage = ({data}) => {
  const next = JSON.parse(data);
  if (next.urls) return invite(next.urls);
  const previous = state;
  state = next;
  const {id,phase,players,round,phrase} = state;
  const self = players[id], opponent = players[1-id];
  const racing = phase === 'running', finished = phase === 'finished';
  const canConfigure = phase === 'lobby' || finished;
  const mixed = phase === 'lobby' ? opponent && self.mode !== opponent.mode : state.mixed;
  if (!racing || previous?.phase !== phase || previous.promptIndex !== state.promptIndex) {
    matcher = racing ? (state.mode === 'kana' ? Kana : Romaji).create(phrase) : null;
    wrong = false;
    pendingKana = '';
    if (isDirectKana()) el('entry').value = '';
  }
  el('connection').textContent = '●  接続中  ' + players.filter(Boolean).length + ' / 2';
  el('round').textContent = 'ROUND ' + (round ? String(round).padStart(2,'0') : '—');
  el('title').textContent = racing ? state.japanese : finished ? (state.winner === null ? '引き分け！' : state.winner === id ? 'あなたの勝ち！':'相手の勝ち！') : opponent ? '対戦の準備' : '対戦相手を待っています';
  el('hint').textContent = racing ? inputHint() : finished ? '2人が再戦を選ぶと次のお題に進みます。' : phase === 'countdown' ? (state.mode === 'kana' && !isDirectKana() ? '日本語IMEをかな入力に切り替えてください。' : 'キーボードを半角英数に切り替えてください。') : state.notice || (opponent ? '2人が準備完了するとスタートします。':'参加用URLからもう1人入室すると対戦できます。');
  el('speed').hidden = !finished;
  if (finished && previous?.phase === 'running') playSound('finish');
  if (finished) {
    const kana = state.speed.mode === 'kana';
    const unit = kana ? ' 字/秒' : ' 打/秒';
    el('speed').textContent = (kana ? 'あなたの入力速度 ' : 'あなたの打鍵速度 ') +
      state.speed.total.toFixed(2) + unit + '（正しい入力 ' + state.speed.correct.toFixed(2) + unit + '）';
  }
  el('clock').hidden = !racing;
  if (phase === 'countdown' || racing) {deadline = performance.now()+state.remaining; countdown();}
  el('mode').textContent = state.duration + '秒スコア対戦';
  el('rules').textContent = (mixed ? '1問100点。入力の進み具合に応じて得点します。' : '正しい入力1文字につき1点。') +
    '先に打ち終えたら、2人とも次のお題へ進みます。';
  el('settings').hidden = id !== state.hostId || !canConfigure;
  el('seconds').max = state.maxDuration;
  if (previous?.duration !== state.duration || previous?.phase !== phase) el('seconds').value = state.duration;
  el('inputSettings').hidden = !canConfigure;
  el('inputMode').options[1].disabled = !state.kanaAvailable;
  el('inputMode').value = state.mode;
  el('kanaSettings').hidden = !canConfigure || state.mode !== 'kana';
  el('kanaMethod').disabled = self.ready;
  el('ready').hidden = racing || phase === 'countdown';
  el('ready').disabled = !opponent || self.ready;
  el('ready').textContent = self.ready ? '相手の準備を待っています' : finished ? 'もう一度対戦':'準備完了';
  el('entry').hidden = !racing; el('phrase').hidden = !phrase;
  el('entry').readOnly = racing && isDirectKana();
  el('opponent').hidden = !racing;
  if (racing) {
    showPhrase(el('phrase'), matcher.guide, matcher.typed.length, wrong);
    showPhrase(el('opponentPhrase'), opponent.guide, opponent.typed.length, opponent.missed);
  }
  if (racing && previous?.phase !== phase) el('entry').focus();
  el('tracks').replaceChildren(...[id,1-id].map(i => {
    const track = document.createElement('div'); track.className = 'track';
    track.innerHTML = '<div class="label"><b></b><span></span></div><div class="bar"><div class="fill"></div></div>';
    const p = players[i];
    const playerLabel = i === id ? 'あなた' : '対戦相手';
    track.querySelector('b').textContent = p ? playerLabel + '（' + inputModeLabel(p.resultMode ?? p.mode) + '）' : playerLabel;
    const highest = Math.max(1, ...players.map(player => player?.score || 0));
    const percent = p ? 100 * p.score / highest : 0;
    track.querySelector('span').textContent = (racing || finished) ? p.score+' 点' : !p ? '未参加':p.ready ? '準備完了':'入室中';
    track.querySelector('.fill').style.width = percent+'%';
    return track;
  }));
};
el('settings').onsubmit = event => {
  event.preventDefault();
  ws.send(JSON.stringify({type:'duration',round:state.round,seconds:el('seconds').valueAsNumber}));
};
el('inputMode').onchange = event => {
  ws.send(JSON.stringify({type:'inputMode',round:state.round,mode:event.target.value}));
};
el('ready').onclick = () => {
  ws.send(JSON.stringify({type:'ready',round:state.round,duration:state.duration,mode:el('inputMode').value}));
  enableSounds();
};
const entry = el('entry');
entry.addEventListener('paste',e => e.preventDefault());
entry.addEventListener('drop',e => e.preventDefault());
entry.onkeydown = event => {
  if (state?.phase !== 'running' || !isDirectKana() || matcher.done ||
      event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.isComposing || event.key === 'Process') {
    el('hint').textContent = '直接入力を使うにはOSの入力を半角英数に切り替えてください。';
    return;
  }
  if (event.key === 'Backspace' && pendingKana) {
    event.preventDefault();
    pendingKana = entry.value = '';
    el('hint').textContent = inputHint();
    return;
  }
  const expected = matcher.guide[matcher.typed.length];
  const key = Kana.jisKey(event, expected);
  if (!key) return;
  event.preventDefault();
  const base = pendingKana;
  pendingKana = entry.value = '';
  if (base && (key === '\u3099' || key === '\u309a')) {
    submitInput((base + key).normalize('NFC'));
  } else if (key !== expected && expected.normalize('NFD')[0] === key) {
    pendingKana = entry.value = key;
    el('hint').textContent = inputHint();
  } else {
    submitInput(key);
  }
};
function submitInput(value) {
  if (state?.phase !== 'running' || ws.readyState !== WebSocket.OPEN) return;
  const keys = state.mode === 'kana' ? Kana.normalize(value) : value.length === 1 ? value : '';
  for (const key of keys) {
    if (matcher.done) break;
    playSound('key');
    wrong = !matcher.input(key);
    ws.send(JSON.stringify({type:'key',round:state.round,promptIndex:state.promptIndex,key}));
    if (state.mode === 'kana' && wrong) break;
  }
  el('hint').textContent = inputHint();
  showPhrase(el('phrase'), matcher.guide, matcher.typed.length, wrong);
}

let composition;
function commitComposition(current) {
  if (composition !== current) return;
  clearTimeout(current.timer);
  composition = undefined;
  entry.value = '';
  if (current.matcher === matcher && state?.mode === 'kana') {
    submitInput(current.finalInput || current.endData);
  }
}
entry.oncompositionstart = () => {
  if (isDirectKana()) return;
  if (composition?.ended) commitComposition(composition);
  composition = {matcher, finalInput:'', endData:'', ended:false};
};
entry.oncompositionend = event => {
  if (!composition) return;
  // The final input event may be sent before or after compositionend.
  const current = composition;
  current.endData = event.data || '';
  current.ended = true;
  current.timer = setTimeout(() => commitComposition(current), 0);
};
entry.oninput = event => {
  if (isDirectKana()) return;
  const compositionInput = event.inputType === 'insertCompositionText' ||
    event.inputType === 'insertFromComposition';
  const value = entry.value || event.data || '';
  if (composition) {
    if (!composition.ended) {
      // While editing preedit text, only remember a final insertion.
      if (event.inputType === 'insertFromComposition' ||
          (!event.isComposing && event.inputType === 'insertText')) composition.finalInput = value;
      return;
    }
    const followsComposition = compositionInput || event.isComposing ||
      (event.inputType === 'insertText' &&
        (!composition.endData || Kana.normalize(value) === Kana.normalize(composition.endData)));
    if (followsComposition) composition.finalInput = value || composition.finalInput;
    commitComposition(composition);
    if (followsComposition) return;
  }
  if (event.isComposing) return;
  entry.value = '';
  submitInput(value);
};
ws.onclose = e => {
  state = null;
  el('connection').textContent = '未接続';
  el('title').textContent = e.code === 4001 ? '満室です':'接続が切れました';
  el('hint').textContent = e.code === 4001 ? '空きができたら再読み込みしてください。':'サーバの起動を確認し、再読み込みしてください。';
  for (const id of ['entry','phrase','ready','tracks','clock','opponent','settings','inputSettings','kanaSettings','speed']) el(id).hidden = true;
};
