const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const Kana = require('../public/kana');

const game = fs.readFileSync(path.join(__dirname, '../public/game.js'), 'utf8');

function browser(phrase, method = 'ime') {
  const elements = new Map();
  const timers = new Map();
  const keys = [];
  let socket;
  let timerId = 0;

  function element() {
    return {
      value:'', options:[{}, {}], style:{},
      replaceChildren() {}, addEventListener() {}, focus() {}, querySelector:element
    };
  }
  function getElementById(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  }
  class WebSocket {
    static OPEN = 1;
    readyState = WebSocket.OPEN;
    constructor() { socket = this; }
    send(message) { keys.push(JSON.parse(message).key); }
  }

  vm.runInNewContext(game, {
    Kana, WebSocket, performance, location:{host:'localhost'},
    document:{getElementById, createElement:element},
    setInterval() {},
    setTimeout(callback) { timers.set(++timerId, callback); return timerId; },
    clearTimeout(id) { timers.delete(id); }
  });
  getElementById('kanaMethod').value = method;
  function show(promptIndex) {
    socket.onmessage({data:JSON.stringify({
      id:0, phase:'running', mode:'kana', round:1, promptIndex, phrase, duration:30, remaining:30000,
      players:[{mode:'kana', guide:phrase, typed:''}, {mode:'kana', guide:phrase, typed:''}]
    })});
  }
  show(0);
  return {
    keys, show, entry:getElementById('entry'),
    flush() { for (const callback of timers.values()) callback(); }
  };
}

test('small kana stay distinct from their full-sized counterparts', () => {
  assert.equal(Kana.normalize('ぁァｧィｩｪｫャｭｮッｯ'), 'ぁぁぁぃぅぇぉゃゅょっっ');
  const matcher = Kana.create('ょっ');
  assert.equal(matcher.input('よ'), false);
  assert.equal(matcher.input('ょ'), true);
  assert.equal(matcher.input('つ'), false);
  assert.equal(matcher.input('っ'), true);
  assert.equal(matcher.done, true);
});

test('commit small kana from final input after an empty compositionend', () => {
  const {entry, keys, flush} = browser('ょっ');
  entry.oncompositionstart();
  entry.oncompositionend({data:''});
  entry.value = 'ｮ';
  entry.oninput({inputType:'insertFromComposition', data:'ｮ', isComposing:false});
  flush();
  entry.value = 'っ';
  entry.oninput({inputType:'insertText', data:'っ', isComposing:false});
  assert.deepEqual(keys, ['ょ','っ']);
});

test('remember final input before compositionend and submit a batch once', () => {
  const {entry, keys, flush} = browser('きょう');
  entry.oncompositionstart();
  entry.value = 'きよ';
  entry.oninput({inputType:'insertCompositionText', data:'きよ', isComposing:true});
  entry.value = 'きょう';
  entry.oninput({inputType:'insertFromComposition', data:'きょう', isComposing:false});
  assert.deepEqual(keys, []);
  entry.oncompositionend({data:''});
  flush();
  assert.deepEqual(keys, ['き','ょ','う']);
});

test('ignore cancelled preedit and commits belonging to an earlier prompt', () => {
  const {entry, keys, show, flush} = browser('ょ');
  entry.oncompositionstart();
  entry.value = 'ょ';
  entry.oninput({inputType:'insertCompositionText', data:'ょ', isComposing:true});
  entry.oncompositionend({data:''});
  flush();
  assert.deepEqual(keys, []);
  entry.oncompositionstart();
  show(1);
  entry.oncompositionend({data:'ょ'});
  entry.value = 'ょ';
  entry.oninput({inputType:'insertText', data:'ょ', isComposing:false});
  flush();
  assert.deepEqual(keys, []);
});

function press(entry, code, key, shiftKey = false) {
  let prevented = false;
  entry.onkeydown({code, key, shiftKey, preventDefault() { prevented = true; }});
  return prevented;
}

test('direct JIS input handles small kana, long vowels and ASCII in a single guide', () => {
  const {entry, keys} = browser('きょっとーa1?', 'jis');
  assert.equal(entry.readOnly, true);
  assert.equal(press(entry, 'KeyG', 'g'), true);
  assert.equal(press(entry, 'Digit9', ')', true), true);
  assert.equal(press(entry, 'KeyZ', 'Z', true), true);
  press(entry, 'KeyS', 's');
  press(entry, 'IntlYen', '¥');
  press(entry, 'KeyA', 'a');
  press(entry, 'Digit1', '1');
  press(entry, 'Slash', '?', true);
  assert.deepEqual(keys, [...'きょっとーa1?']);
});

test('direct JIS input combines voicing marks and discards a base on prompt change', () => {
  const {entry, keys, show} = browser('がぱ', 'jis');
  press(entry, 'KeyT', 't');
  assert.deepEqual(keys, []);
  assert.equal(entry.value, 'か');
  press(entry, 'Backspace', 'Backspace');
  assert.equal(entry.value, '');
  press(entry, 'KeyT', 't');
  show(1);
  assert.equal(entry.value, '');
  press(entry, 'BracketLeft', '@');
  assert.deepEqual(keys, ['\u3099']);
  press(entry, 'KeyT', 't');
  press(entry, 'BracketLeft', '@');
  press(entry, 'KeyF', 'f');
  press(entry, 'BracketRight', '[');
  assert.deepEqual(keys, ['\u3099', 'が', 'ぱ']);
});
