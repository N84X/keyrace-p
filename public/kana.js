const Kana = (() => {
  const jisKeys = {
    Digit1:'ぬ', Digit2:'ふ', Digit3:'あ', Digit4:'う', Digit5:'え', Digit6:'お', Digit7:'や',
    Digit8:'ゆ', Digit9:'よ', Digit0:'わ', Minus:'ほ', Equal:'へ', IntlYen:'ー',
    KeyQ:'た', KeyW:'て', KeyE:'い', KeyR:'す', KeyT:'か', KeyY:'ん', KeyU:'な', KeyI:'に',
    KeyO:'ら', KeyP:'せ', BracketLeft:'\u3099', BracketRight:'\u309a',
    KeyA:'ち', KeyS:'と', KeyD:'し', KeyF:'は', KeyG:'き', KeyH:'く', KeyJ:'ま', KeyK:'の',
    KeyL:'り', Semicolon:'れ', Quote:'け', Backslash:'む',
    KeyZ:'つ', KeyX:'さ', KeyC:'そ', KeyV:'ひ', KeyB:'こ', KeyN:'み', KeyM:'も',
    Comma:'ね', Period:'る', Slash:'め', IntlRo:'ろ'
  };
  const shiftedJisKeys = {
    Digit3:'ぁ', Digit4:'ぅ', Digit5:'ぇ', Digit6:'ぉ', Digit7:'ゃ', Digit8:'ゅ',
    Digit9:'ょ', Digit0:'を', KeyE:'ぃ', KeyZ:'っ'
  };

  function normalize(text) {
    return text.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,
      character => String.fromCharCode(character.charCodeAt(0) - 0x60));
  }

  function create(guide) {
    let position = 0;
    return {
      guide,
      get done() { return position === guide.length; },
      get typed() { return guide.slice(0, position); },
      input(key) {
        if (this.done || key !== guide[position]) return false;
        position++;
        return true;
      }
    };
  }

  function jisKey(event, expected) {
    if (/^[a-z0-9!?-]$/.test(expected)) {
      return event.key?.length === 1 ? normalize(event.key) : '';
    }
    return (event.shiftKey && shiftedJisKeys[event.code]) || jisKeys[event.code] || '';
  }

  return {normalize, create, jisKey};
})();
if (typeof module !== 'undefined') module.exports = Kana;
