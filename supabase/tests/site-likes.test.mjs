import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('site likes use a private, retry-safe ledger', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls; grant usage on schema public to anon, authenticated, service_role;');
  await db.exec(readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
  await db.exec('set role service_role');
  const token = '1'.repeat(64), other = '2'.repeat(64), blocked = '3'.repeat(64);
  for (const hash of [token, other, blocked]) {
    await db.query('select public.site_register_visitor($1, $2)', [hash, 'f'.repeat(64)]);
  }
  await db.query('update public.site_visitors set blocked = true where token_hash = $1', [blocked]);
  const count = async () => (await db.query('select public.site_like_count() as n')).rows[0].n;
  const like = async (hash, ip, id = crypto.randomUUID()) =>
    (await db.query('select public.site_like($1, $2, $3) as n', [hash, ip, id])).rows[0].n;

  await t.test('one event per distinct request, retaining the original source across retries', async () => {
    const id = crypto.randomUUID();
    assert.equal(await count(), 0);
    assert.equal(await like(token, '192.0.2.1', id), 1);
    assert.equal(await like(token, '192.0.2.1', id), 1);
    assert.equal(await like(other, '192.0.2.2', id), 1);
    assert.equal(await like(token, '192.0.2.1'), 2);
    assert.equal(await like(other, '2001:db8::10'), 3);
    const {rows} = await db.query('select host(ip) as ip, created_at is not null as dated from site_private.site_likes order by ip');
    assert.deepEqual(rows, [
      {ip:'192.0.2.1', dated:true}, {ip:'192.0.2.1', dated:true}, {ip:'2001:db8::10', dated:true},
    ]);
    assert.equal(await count(), rows.length);
  });

  await t.test('invalid requests, unknown or blocked visitors leave the count unchanged', async () => {
    const before = await count();
    await assert.rejects(() => like('0'.repeat(64), '192.0.2.1'), /visitor/);
    await assert.rejects(() => like(blocked, '192.0.2.1'), /blocked/);
    await assert.rejects(() => like(token, null), /invalid/);
    await assert.rejects(() => like(token, 'not-an-ip'), /invalid/);
    await assert.rejects(() => like(token, '192.0.2.0/24'), /check constraint/);
    await assert.rejects(() => like(token, '192.0.2.1', null), /invalid/);
    assert.equal(await count(), before);
  });

  await t.test('neither client role can query the ledger or invoke service RPCs', async () => {
    for (const role of ['anon', 'authenticated']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(() => db.query('select ip from site_private.site_likes'), /permission denied/);
      await assert.rejects(() => db.query('update site_private.site_like_total set total = 10'), /permission denied/);
      await assert.rejects(count, /permission denied/);
      await assert.rejects(() => like(token, '192.0.2.1'), /permission denied/);
    }
    await db.exec('set role service_role');
  });

  await t.test('the 30-click minute limit follows the IP, not the token or retries', async () => {
    // Keep now() fixed so a test crossing a minute boundary is deterministic.
    await db.exec('begin');
    try {
      const before = await count(), ip = '198.51.100.2', id = crypto.randomUUID();
      await like(token, ip, id);
      await like(token, ip, id);
      for (let i = 1; i < 30; i++) await like(token, ip);
      assert.equal(await count(), before + 30);
      assert.equal(await like(token, ip, id), before + 30);
      assert.equal(await like(other, '198.51.100.3'), before + 31);
      assert.equal((await db.query('select count(*) as n from public.site_ai_requests')).rows[0].n, 0);
      await assert.rejects(() => like(other, ip), /rate-limit/);
    } finally {
      await db.exec('rollback');
    }
  });
});
