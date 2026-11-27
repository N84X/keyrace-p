const test = require('node:test');
const assert = require('node:assert/strict');
const Romaji = require('../public/romaji');

function checkWord(word, input) {
  const matcher = Romaji.create(word);
  for (const key of input) {
    assert.ok(matcher.input(key), word + ' / ' + input + ' / ' + matcher.typed);
    assert.ok(matcher.guide.startsWith(matcher.typed));
  }
  assert.ok(matcher.done);
  assert.equal(matcher.guide, input);
}

test('independent spelling choices, including doubled consonants', () => {
  checkWord('tsushichifujichashu', 'tusitihuzicyasyu');
  checkWord('macchi', 'matti');
  checkWord('tyotto', 'chotto');
  checkWord('tusichihu', 'tsushitifu');
});

test('nasal before consonants, vowels, y, n-row and at the word end', () => {
  for (const form of ['sanpo','sannpo','saxnpo']) checkWord('sanpo', form);
  for (const form of ['fuurinnone','fuurinnnone','fuurixnnone']) checkWord('fuurinnone', form);
  for (const form of ['shinnya','shixnya']) checkWord("shin'ya", form);
  for (const form of ['kanni','kaxni']) checkWord("kan'i", form);
  for (const form of ['asagohann','asagohaxn']) checkWord('asagohan', form);
  checkWord('nyanko', 'nyaxnko');
  const matcher = Romaji.create('pan');
  for (const key of 'pan') assert.ok(matcher.input(key));
  assert.equal(matcher.done, false);
});

test('invalid key preserves the available paths and guide', () => {
  const matcher = Romaji.create('tsuki');
  matcher.input('t');
  assert.equal(matcher.input('z'), false);
  assert.equal(matcher.guide, 'tsuki');
  matcher.input('u');
  assert.equal(matcher.guide, 'tuki');
});

test('default guides finish every shipped prompt', () => {
  for (const {romaji} of require('../prompts.json')) checkWord(romaji, Romaji.create(romaji).guide);
});
