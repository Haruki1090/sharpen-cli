import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {EXAMPLE, PROPOSAL, validate, generate, endpoint} from '../src/core.ts';
const bun = !!process.versions.bun;
const run = (args: string[], input?: string) => spawnSync(process.execPath, [...(bun?['--no-env-file','run']:[]), 'src/cli.ts',...args], {encoding:'utf8', input, env: {PATH: process.env.PATH, LANG:'C.UTF-8'}});
test('demo offline: Japanese labels, scope and literals', () => {
  const r=run(['--demo']); assert.equal(r.status,0);
  for(const s of ['【原文】','【提案】','修正しない','@src/estimate.ts','https://example.com/issue/17','Estimate missing','未送信']) assert.ok(r.stdout.includes(s));
});
test('prompt-only and help', ()=>{assert.equal(run(['--demo','--output','prompt']).stdout,PROPOSAL+'\n');assert.match(run(['--help']).stdout,/使い方/);});
test('no implicit backend', ()=>{ const r=run([], '架空入力'); assert.match(r.stdout,/使い方/); });
test('missing key fails with no partial output', ()=>{ const r=run(['--provider','opencode-go','--model','mock'],'架空入力');assert.equal(r.status,1);assert.equal(r.stdout,''); assert.match(r.stderr,/OPENCODE_GO_API_KEY/); });
test('rejects control chars, lost references and credentials without echo', ()=>{
  for(const out of [PROPOSAL.replace('Estimate missing','別エラー'), PROPOSAL.replace('@src/estimate.ts','@src/other.ts'),PROPOSAL.replace('修正しない','修正する'), PROPOSAL+'\x1b[0m']) assert.throws(()=>validate(EXAMPLE,out));
  const secret='api_key=hypothetical_fake_test_only'; const r=run(['--provider','opencode-go','--model','mock'],secret);assert.equal(r.status,1);assert.equal(r.stdout,'');assert.ok(!r.stderr.includes(secret));
});
test('provider uses explicit text, stable route, non-redirecting request; mocked',async()=>{
  const send=(async (url: string, init: RequestInit)=>{
    assert.equal(url,endpoint);assert.equal(init.redirect,'error');assert.ok(init.signal);
    const h=new Headers(init.headers); assert.match(h.get('user-agent')!,/^sharpen-cli/); assert.ok(h.get('x-opencode-session'));
    const body=JSON.parse(String(init.body));assert.equal(body.model,'mock'); assert.equal(body.messages.length,2);assert.equal(body.messages[1].content,EXAMPLE); assert.equal(body.tools,undefined);
    return Response.json({choices:[{finish_reason:'stop',message:{content:PROPOSAL}}]});
  }) as typeof fetch;
  assert.equal(await generate(EXAMPLE,'mock','mock-key',send),PROPOSAL);
});
test('bad provider responses stay fail-closed',async()=>{
  const send=(async ()=>Response.json({choices:[{finish_reason:'length',message:{content:PROPOSAL}}]})) as typeof fetch;
  await assert.rejects(()=>generate(EXAMPLE,'mock','mock-key',send),/完了/);
});

