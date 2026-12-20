import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {EXAMPLE, PROPOSAL, validate, generate} from '../src/core.ts';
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
    assert.equal(url,"https://opencode.ai/inference/go/openai/v1/chat/completions");assert.equal(init.redirect,'error');assert.ok(init.signal);
    const h=new Headers(init.headers); assert.match(h.get('user-agent')!,/^sharpen-cli/); assert.ok(h.get('x-opencode-session'));
    const body=JSON.parse(String(init.body));assert.equal(body.model,'mock'); assert.equal(body.messages.length,2);assert.equal(body.messages[1].content,EXAMPLE); assert.equal(body.tools,undefined);
    return Response.json({choices:[{finish_reason:'stop',message:{content:PROPOSAL}}]});
  }) as typeof fetch;
  assert.equal(await generate(EXAMPLE,{provider:'opencode-go',model:'mock',key:'mock-key'},send),PROPOSAL);
});
test('bad provider responses stay fail-closed',async()=>{
  const send=(async ()=>Response.json({choices:[{finish_reason:'length',message:{content:PROPOSAL}}]})) as typeof fetch;
  await assert.rejects(()=>generate(EXAMPLE,{provider:'opencode-go',model:'mock',key:'mock-key'},send));
});


test('one-file boundary is retained; widening fails', ()=>{
  const source = "対象は @src/estimate.ts だけ変更する。";
  assert.equal(validate(source, source+"変更後は動作を確認する。"),source+"変更後は動作を確認する。");
  assert.throws(()=>validate(source,"対象は @src/estimate.ts と他ファイルを変更する。"));
});
test('conditional fix is retained; removing its condition fails', ()=>{
  const source = "ログで原因が確認できた場合だけ修正する。";
  assert.equal(validate(source,"ログを調べる。"+source),"ログを調べる。"+source);
  assert.throws(()=>validate(source,"ログを調べ、それから修正する。"));
});
test('bad draft precedes any Keychain access', ()=>{
  const r=run(['--provider','opencode-go','--model','mock','--credential','keychain'], "api_key=hypothetical_fake_test_only");
  assert.equal(r.status,1); assert.match(r.stderr,/認証情報らしい値/); assert.equal(r.stdout,'');
});
test('offline demo refuses credential flag before access', ()=>{
  const r=run(['--demo','--credential','keychain']);
  assert.equal(r.status,1); assert.match(r.stderr,/デモと実API/); assert.equal(r.stdout,'');
});

test('CLI supports direct providers without cross-key fallback or implicit provider', ()=>{
  for (const [provider,variable] of [['openai','OPENAI_API_KEY'],['anthropic','ANTHROPIC_API_KEY']]) {
    const r=run(['--provider',provider,'--model','synthetic-model'],'架空入力');
    assert.equal(r.status,1);
    assert.equal(r.stdout,'');
    assert.ok(r.stderr.includes(variable));
  }
  const invalid=run(['--provider','unknown-service','--model','model-test'],'架空入力');
  assert.match(invalid.stderr,/接続先とモデル/);
});


test("the model sees exact constraints as literal data, and cannot drop them", async () => {
  const source = "一覧の並び順が戻る。再現できたときだけ @src/example.ts を修正して。再現しなかったら変更しない。";
  const preferred = "一覧の保存後に並び順が戻るか確認する。再現できたときだけ @src/example.ts を修正して。再現しなかったら変更しない。";
  for (const candidate of [preferred, preferred.replace("変更しない","そのままにする")]) {
    const send: typeof fetch = async (_url, options) => {
      const messages = JSON.parse(String(options?.body)).messages;
      assert.equal(messages[1].content,source);
      const required = JSON.parse(messages[0].content.split("\n").at(-1));
      assert.deepEqual(required,["@src/example.ts","変更しない","再現できたときだけ @src/example.ts を修正して"]);
      return Response.json({choices:[{finish_reason:"stop",message:{content:candidate}}]});
    };
    const run = generate(source,{provider:"opencode-go",model:"mock",key:"mock-key"},send);
    if (candidate === preferred) assert.equal(await run,preferred);
    else await assert.rejects(run);
  }
});


test("status requests remain a draft even if the model asks about scope", async () => {
  const source = "状況を教えてください。";
  const assistantReply = "状況の説明には、対象や範囲の情報が必要です。何についての状況を知りたいのか教えてください。";
  const expected = "現在の状況を簡潔に教えてください。分かっていることと、まだ分からないことを分けてください。";
  const send: typeof fetch = async (_url, options) => {
    const messages = JSON.parse(String(options?.body)).messages;
    assert.equal(messages[1].content,source);
    assert.match(messages[0].content,/入力の質問には回答せず、ユーザーへの確認質問も出さない/);
    return Response.json({choices:[{finish_reason:"stop",message:{content:assistantReply}}]});
  };
  assert.equal(await generate(source,{provider:"opencode-go",model:"mock",key:"mock-key"},send),expected);
  assert.equal(validate(source,expected),expected);
});


test("the rewrite asks for evidence and a falsifier without granting actions", async () => {
  const source = "保存後に値が消える原因だけ調べて。@src/save.ts を見て。修正しない。";
  const result = "保存後に値が消える原因を、@src/save.ts と実際の保存前後の値を照らして特定してください。原因と考えた処理を通らなくても同じ症状が出るか確認し、事実と推測を分けて報告してください。修正しない。";
  const send: typeof fetch = async (_url, options) => {
    const messages = JSON.parse(String(options?.body)).messages;
    assert.equal(messages.length,2);
    assert.equal(messages[1].content,source);
    for (const phrase of ["良い結果","証拠","どう確かめるか","結論を見直す","小さく元に戻せる検証","成果物、関係者","単純な依頼には4項目を無理に入れない","診断や思考過程は出力せず"]) {
      assert.ok(messages[0].content.includes(phrase),phrase);
    }
    return Response.json({choices:[{finish_reason:"stop",message:{content:result}}]});
  };
  assert.equal(await generate(source,{provider:"opencode-go",model:"mock",key:"mock-key"},send),result);
  assert.throws(()=>validate(source,result.replace("修正しない。","修正してください。")));
});
