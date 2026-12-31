import test from 'node:test';
import assert from 'node:assert/strict';
import { displayDate, displayTimestamp, parseDate } from '../webapp/parish/dates.js';
import { formTask, formMass } from '../webapp/parish/forms.js';
import { filterItem, shortDate, taskList, today } from '../webapp/parish/views.js';
import { storyForm } from '../webapp/parish/wall.js';
import { groupLabel } from '../webapp/portfolio/catalog.js';

test('day-first dates round trip without swapping ambiguous days and months', () => {
  for (const [iso, text] of [
    ['2027-12-02', '02/12/2027'],
    ['2027-02-12', '12/02/2027'],
    ['2028-02-29', '29/02/2028'],
    ['2027-01-31', '31/01/2027'],
  ]) {
    assert.equal(displayDate(iso), text);
    assert.equal(parseDate(text), iso);
  }
  assert.equal(parseDate('9/3/2027'), '2027-03-09');
  assert.equal(displayDate(''), '');
  assert.equal(shortDate(''), 'Chưa hẹn');
});

test('invalid dates cannot roll over into the next month or be parsed as US dates', () => {
  for (const text of ['', '12/31/2027', '31/04/2027', '29/02/2027', '00/01/2027', '10/00/2027',
    '31/01/27', '29/02/1900', '2027-12-02', '01/01/0000']) assert.equal(parseDate(text), '');
  assert.equal(parseDate('29/02/2000'), '2000-02-29');
  assert.equal(parseDate('01/01/1899', '1900-01-01'), '');
  assert.equal(parseDate('01/01/2201', '1900-01-01', '2200-12-31'), '');
});

test('task deadlines show the full year even today and remain searchable', () => {
  const task = { date: today(), title: 'Test', status: 'todo', teams: ['charity'] };
  const expected = displayDate(task.date);
  assert.equal(shortDate(task.date), expected);
  assert.ok(taskList([task]).includes('Hôm nay</b>' + expected));
  assert.ok(filterItem(task, expected));
  assert.ok(taskList([{ ...task, date: '2027-12-02' }]).includes('02/12/2027'));
});

test('tasks, masses and public events display day first with a single ISO form value', () => {
  const item = { date: '2027-12-02' };
  for (const [html, name] of [
    [formTask(item, '', 'todo', { team: 'board' }), 'date'],
    [formMass(item), 'date'],
    [storyForm({}, 'public', { event: item }), 'eventDate'],
  ]) {
    assert.match(html, /class="vn-text"[^>]*value="02\/12\/2027"/);
    const submitted = html.match(new RegExp('<input[^>]+name="' + name + '"[^>]*>', 'g'));
    assert.equal(submitted?.length, 1);
    assert.match(submitted[0], /value="2027-12-02"/);
  }
  assert.equal(groupLabel({ ...item, name: 'Album' }), 'Album · 02/12/2027');
});

test('parish timestamps use Vietnam time at the year boundary', () => {
  assert.equal(displayTimestamp('2026-12-31T16:59:59Z'), '23:59 31/12/2026');
  assert.equal(displayTimestamp('2026-12-31T17:00:01Z', { seconds: true }), '00:00:01 01/01/2027');
  assert.equal(displayTimestamp(undefined), '');
});
