// Compile each syllable separately so mixed spellings do not require a word list.
const Romaji = (() => {
  const groups = [
    ['tsu','tu'], ['shi','si'], ['chi','ti'], ['fu','hu'], ['ji','zi'],
    ['sha','sya'], ['shu','syu'], ['sho','syo'],
    ['cha','tya','cya'], ['chu','tyu','cyu'], ['cho','tyo','cyo'],
    ['ja','jya','zya'], ['ju','jyu','zyu'], ['jo','jyo','zyo']
  ];
  const aliases = new Map();
  for (const group of groups) {
    for (const spelling of group) {
      const variants = [spelling, ...group.filter(s => s !== spelling)];
      aliases.set(spelling, variants);
      aliases.set(spelling[0] + spelling, variants.map(s => s[0] + s));
    }
  }
  const patterns = [...aliases.keys()].sort((a,b) => b.length - a.length);
  const nasal = (short, preferred) => {
    const choices = short ? ['n','nn','xn'] : ['nn','xn'];
    return [preferred, ...choices.filter(s => s !== preferred)];
  };

  function compile(word) {
    const tokens = [];
    let i = 0;
    while (i < word.length) {
      // n' explicitly separates ん from a following vowel, y, or n-row.
      const explicit = word.startsWith("n'", i) || word.startsWith('xn', i);
      if (explicit || word[i] === 'n' && !/[aiueoy]/.test(word[i+1] || ' ')) {
        let length = explicit ? 2 : 1;
        if (!explicit && word[i+1] === 'n' && !/[aiueoy]/.test(word[i+2] || ' ')) length = 2;
        const next = word[i+length];
        const short = !!next && !/[aiueoy]/.test(next);
        const preferred = word.startsWith('xn', i) ? 'xn' : length === 1 && short ? 'n' : 'nn';
        tokens.push(nasal(short, preferred));
        i += length;
        continue;
      }
      const match = patterns.find(s => word.startsWith(s, i));
      tokens.push(match ? aliases.get(match) : [word[i]]);
      i += match?.length || 1;
    }
    return tokens;
  }

  function create(word) {
    const tokens = compile(word);
    let paths = [{index:0, tail:''}], typed = '';
    return {
      get done() { return paths.some(p => p.index === tokens.length && !p.tail); },
      get typed() { return typed; },
      get guide() {
        const {index,tail} = paths[0];
        return typed + tail + tokens.slice(index).map(t => t[0]).join('');
      },
      input(key) {
        if (key.length !== 1 || this.done) return false;
        const next = new Map();
        for (const {index,tail} of paths) {
          const choices = tail ? [tail] : tokens[index];
          for (const choice of choices) {
            if (choice[0] !== key) continue;
            const path = {index:tail ? index : index+1, tail:choice.slice(1)};
            next.set(path.index + ':' + path.tail,path);
          }
        }
        if (!next.size) return false;
        paths = [...next.values()];
        typed += key;
        return true;
      }
    };
  }
  return {create};
})();
if (typeof module !== 'undefined') module.exports = Romaji;
