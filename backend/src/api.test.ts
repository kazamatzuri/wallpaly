// Needs a migrated database in DATABASE_URL. Touches only the rows it creates.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { AddressInfo } from 'net';
import jwt from 'jsonwebtoken';
import sharp from 'sharp';

const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallpaly-test-'));
Object.assign(process.env, {
  JWT_SECRET: 'test',
  GITHUB_CLIENT_ID: 'test',
  GITHUB_CLIENT_SECRET: 'test',
  FRONTEND_URL: 'http://frontend.test/wallpaly',
  UPLOAD_DIR: uploadDir,
  PORT: '0'
});

// Import after the env is set
import { server } from './index';
import prisma from './lib/prisma';
import { upsertGithubUser } from './middleware/passport';

const githubId = 1_900_000_000 + Math.floor(Math.random() * 1_000_000) * 2;
const name = `test-${githubId}`;
const params = {
  version: 1, lineNumber: 60, width: 20, height: 10, seed: 1, anchorpoints: 29,
  jitterX: 5, jitterY: 11, colorspread: 5, initialAmplitude: 30,
  randomColor: false, color: { r: 1, g: 2, b: 3 }
};
let base: string;
let userId: string;
let headers: Record<string, string>;
let imageDataUrl: string;

const upload = (generationParams: object) => fetch(`${base}/api/wallpapers`, {
  method: 'POST', headers, body: JSON.stringify({ imageDataUrl, generationParams })
});

before(async () => {
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  userId = (await upsertGithubUser({ id: String(githubId), username: name })).id;
  headers = { cookie: `token=${jwt.sign({ userId }, 'test')}`, 'content-type': 'application/json' };
  const png = await sharp({ create: { width: 20, height: 10, channels: 3, background: 'red' } }).png().toBuffer();
  imageDataUrl = `data:image/png;base64,${png.toString('base64')}`;
});

after(async () => {
  await prisma.wallpaper.deleteMany({ where: { creatorId: userId } });
  await prisma.user.deleteMany({ where: { githubId: { in: [githubId, githubId + 1] } } });
  await prisma.$disconnect();
  server.close();
  server.closeAllConnections();
  fs.rmSync(uploadDir, { recursive: true });
});

test('login finds the same user again and hands over a reused GitHub name', async () => {
  const again = await upsertGithubUser({ id: String(githubId), username: name, displayName: 'New' });
  assert.equal(again.id, userId);
  assert.equal(again.displayName, 'New');

  const other = await upsertGithubUser({ id: String(githubId + 1), username: name });
  assert.equal(other.username, name);
  const old = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  assert.equal(old.username, `renamed_${userId}`);
});

test('login callback needs the state of the browser that started it', async () => {
  const start = await fetch(`${base}/api/auth/github`, { redirect: 'manual', headers: { 'x-forwarded-proto': 'https' } });
  const target = new URL(start.headers.get('location')!);
  const state = target.searchParams.get('state')!;
  const cookie = start.headers.get('set-cookie')!.split(';')[0];
  assert.equal(cookie, `oauth_state=${state}`);
  assert.match(target.searchParams.get('redirect_uri')!, /^https:/);

  const callback = (query: string, cookies = '') =>
    fetch(`${base}/api/auth/github/callback?${query}`, { redirect: 'manual', headers: { cookie: cookies } });
  assert.equal((await callback('code=x')).status, 403);
  assert.equal((await callback('code=x&state=wrong', cookie)).status, 403);

  // Right state, but the user said no on GitHub
  const denied = await callback(`error=access_denied&state=${state}`, cookie);
  assert.equal(denied.headers.get('location'), 'http://frontend.test/wallpaly');
});

test('upload stores only known settings and serves the image', async () => {
  // Over 100 KB, so this also proves the larger body limit applies
  const res = await upload({ ...params, junk: 'z'.repeat(500_000) });
  assert.equal(res.status, 201);
  const wallpaper: any = await res.json();
  assert.deepEqual(wallpaper.generationParams, params);
  assert.equal((await fetch(base + wallpaper.imageUrl)).status, 200);

  const removed = await fetch(`${base}/api/wallpapers/${wallpaper.id}`, { method: 'DELETE', headers });
  assert.equal(removed.status, 200);
  assert.deepEqual(fs.readdirSync(uploadDir), []);
});

test('rejected uploads leave no file', async () => {
  assert.equal((await upload({ ...params, width: 99 })).status, 400);
  assert.equal((await upload({ ...params, seed: 'abc' })).status, 400);
  assert.deepEqual(fs.readdirSync(uploadDir), []);
});

test('parallel votes keep the score right', async () => {
  const { id }: any = await (await upload(params)).json();
  const vote = (voteType: number) => fetch(`${base}/api/wallpapers/${id}/vote`, {
    method: 'POST', headers, body: JSON.stringify({ voteType })
  });
  const totals = () => prisma.wallpaper.findUniqueOrThrow({ where: { id }, select: { voteScore: true, voteCount: true } });

  await vote(1);
  const statuses = (await Promise.all([-1, -1, -1, -1].map(vote))).map(r => r.status);
  assert.deepEqual(statuses, [200, 200, 200, 200]);
  assert.deepEqual(await totals(), { voteScore: -1, voteCount: 1 });

  await Promise.all([0, 0, 0].map(vote));
  assert.deepEqual(await totals(), { voteScore: 0, voteCount: 0 });
});

test('odd page numbers do not crash', async () => {
  for (const page of ['1.5', 'Infinity', '-3', 'abc']) {
    for (const url of ['wallpapers', `users/${name}`]) {
      assert.equal((await fetch(`${base}/api/${url}?page=${page}&limit=2.5`)).status, 200, `${url} page=${page}`);
    }
  }
});
