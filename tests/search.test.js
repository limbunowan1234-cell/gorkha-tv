import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../functions/api/search.js';

function createContext(query) {
  const calls = [];
  const url = new URL('https://gorkhatv.site/api/search');
  if (query !== null) url.searchParams.set('q', query);

  const env = {
    DB: {
      prepare(sql) {
        const call = { sql, values: [] };
        calls.push(call);
        return {
          bind(...values) {
            call.values = values;
            return { all: async () => ({ results: [] }) };
          },
        };
      },
    },
  };

  return { context: { request: new Request(url), env }, calls };
}

test('search splits normalized input into required terms across supported fields', async () => {
  const { context, calls } = createContext('  Darjeeling   food ');
  const response = await onRequestGet(context);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.query, 'Darjeeling food');
  assert.equal(calls.length, 2);
  assert.match(calls[0].sql, /\) AND \(/);
  assert.match(calls[1].sql, /\) AND \(/);
  assert.match(calls[0].sql, /content_type IS NULL OR content_type != 'short'/);
  assert.match(calls[0].sql, /ORDER BY CASE/);
  assert.deepEqual(calls[0].values.slice(0, 12), [
    ...Array(6).fill('%darjeeling%'),
    ...Array(6).fill('%food%'),
  ]);
  assert.deepEqual(calls[1].values.slice(0, 8), [
    ...Array(4).fill('%darjeeling%'),
    ...Array(4).fill('%food%'),
  ]);
});

test('search treats SQL LIKE wildcards in user input literally', async () => {
  const { context, calls } = createContext('100%_Mix!');
  const response = await onRequestGet(context);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.query, '100%_Mix!');
  assert.equal(calls[0].values[0], '%100!%!_mix!!%');
  assert.equal(calls[1].values[0], '%100!%!_mix!!%');
  assert.match(calls[0].sql, /ESCAPE '!'/);
});

test('an empty query returns empty results without querying the database', async () => {
  const { context, calls } = createContext('   ');
  const response = await onRequestGet(context);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(body, { videos: [], creators: [], query: '' });
  assert.equal(calls.length, 0);
});

test('search limits the normalized query to 120 characters', async () => {
  const { context, calls } = createContext('a'.repeat(130));
  const response = await onRequestGet(context);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.query.length, 120);
  assert.equal(calls[0].values[0].length, 122);
});

test('truncation does not leave an empty search term', async () => {
  const { context, calls } = createContext(`${'a'.repeat(119)} b`);
  const response = await onRequestGet(context);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.query, 'a'.repeat(119));
  assert.equal(calls[0].values.length, 6 + 4);
});
