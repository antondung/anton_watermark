import test from 'node:test';
import assert from 'node:assert/strict';
import { assignmentMatches, formMass } from '../webapp/parish/forms.js';
import { roles } from '../webapp/parish/views.js';

const people = [
  { id: 'a', name: 'Hà Chi', username: 'chi.test' },
  { id: 'b', name: 'Hà My', musician: true },
  { id: 'c', name: 'Thanh', musician: true },
  { id: 'd', name: 'Đỗ Hạnh' },
];

test('assignment fields do not render the roster or suggest anyone before typing', () => {
  const html = formMass({}, '2027-01-01', people);
  assert.doesNotMatch(html, /Hà Chi|Hà My|chi\.test|<select data-link/);
  for (const [key] of roles) {
    assert.ok(html.includes('aria-controls="choices_' + key + '"'));
    for (const blank of ['', '   ', '@']) assert.deepEqual(assignmentMatches(people, blank, key), []);
  }
  const edited = formMass({ links: { service: 'b' } }, '2027-01-01', people);
  assert.match(edited, /name="link_service" value="b"/);
  assert.match(edited, /name="service" value="Hà My"/);
  assert.doesNotMatch(edited, /Hà Chi/);
});

test('name and account suggestions respect word starts, accents, ranking and the result limit', () => {
  const ids = (term, key) => assignmentMatches(people, term, key).map((p) => p.id);
  assert.deepEqual(ids(' ha ', 'service'), ['b', 'a', 'd']);
  assert.deepEqual(ids('HÀ', 'readers'), ['a', 'b', 'd']);
  assert.deepEqual(ids('ha  m', 'reader2'), ['b']);
  assert.deepEqual(ids('do h', 'psalm'), ['d']);
  assert.deepEqual(ids('@CHI.T', 'prayer'), ['a']);
  assert.deepEqual(ids('unknown', 'service'), []);
  assert.equal(assignmentMatches(Array(12).fill(people[0]), 'ha', 'readers').length, 6);
});
