import {test} from "node:test";
import assert from "node:assert/strict";
import {isProvider, requestRewrite, type Provider} from "../src/provider.ts";
const draft = "下書き";
const system = "指示";
const secret = "mock-credential-synthetic-only";
const openai = (parts:unknown[] = [{type:"output_text",text:"提案"}]) => ({
  status:"completed",output:[{type:"reasoning",summary:[]},{type:"message",role:"assistant",status:"completed",content:parts}],
});
const anthropic = (parts:unknown[] = [{type:"text",text:"提案"}]) => ({
  type:"message",role:"assistant",stop_reason:"end_turn",content:parts,
});
const go = {choices:[{finish_reason:"stop",message:{role:"assistant",content:"提案",tool_calls:[]}}]};
const stub = (payload:unknown, status=200) => (async()=>Response.json(payload,{status})) as typeof fetch;

test("only declared providers",()=>{
  assert.deepEqual(["openai","anthropic","opencode-go","custom",null,{}, "constructor"].map(isProvider),[true,true,true,false,false,false,false]);
});

for (const [provider,endpoint,expected,payload] of [
  ["openai","https://api.openai.com/v1/responses",{instructions:system,input:draft,max_output_tokens:1000,store:false},openai()],
  ["anthropic","https://api.anthropic.com/v1/messages",{system,max_tokens:1000,messages:[{role:"user",content:draft}]},anthropic()],
  ["opencode-go","https://opencode.ai/inference/go/openai/v1/chat/completions",{max_tokens:1000,messages:[{role:"system",content:system},{role:"user",content:draft}]},go],
] as const) {
  test(provider+" uses fixed destination, appropriate header and text-only schema",async()=>{
    let calls=0;
    const send=(async (url:string, init:RequestInit)=>{
      calls++;
      assert.equal(url,endpoint); assert.equal(init.method,"POST"); assert.equal(init.redirect,"error");
      assert.ok(init.signal instanceof AbortSignal); assert.equal(init.signal.aborted,false);
      const h=new Headers(init.headers);
      assert.equal(h.get("authorization"), provider==="anthropic" ? null : "Bearer "+secret);
      assert.equal(h.get("x-api-key"), provider==="anthropic" ? secret : null);
      assert.equal(h.get("anthropic-version"), provider==="anthropic" ? "2023-06-01" : null);
      assert.match(h.get("user-agent")!, /^sharpen-cli/);
      if(provider==="opencode-go") assert.match(h.get("x-opencode-session")!, /^[0-9a-f-]{36}$/);
      else assert.equal(h.get("x-opencode-session"),null);
      assert.ok(!String(init.body).includes(secret));
      assert.deepEqual(JSON.parse(String(init.body)), {model:"model-id",...expected});
      return Response.json(payload);
    }) as typeof fetch;
    assert.equal(await requestRewrite(provider,draft,system,"model-id",secret,send),"提案");
    assert.equal(calls,1);
  });
}
test("rejects incomplete, refusals and tool requests without echo",async()=>{
  const failed: [Provider,unknown][] = [
    ["openai",{...openai(),status:"incomplete"}],
    ["openai",openai([{type:"refusal",refusal:secret}])],
    ["openai",{status:"completed",output:[...openai().output,{type:"function_call"}]}],
    ["anthropic",{...anthropic(),stop_reason:"max_tokens"}],
    ["anthropic",{...anthropic(),stop_reason:"refusal"}],
    ["anthropic",anthropic([{type:"tool_use",input:{secret}}])],
    ["opencode-go",{choices:[{finish_reason:"length",message:{content:secret}}]}],
    ["opencode-go",{choices:[{finish_reason:"stop",message:{content:"提案",refusal:secret}}]}],
    ["opencode-go",{choices:[{finish_reason:"stop",message:{content:"提案",tool_calls:[{}]}}]}],
  ];
  for(const [p,payload] of failed) await assert.rejects(()=>requestRewrite(p,draft,system,"m",secret,stub(payload)),
    e=>e instanceof Error && !e.message.includes(secret));
});
test("reflected credentials, invalid JSON and HTTP bodies are not emitted",async()=>{
  for (const [p,payload] of [
    ["openai",openai([{type:"output_text",text:"秘密"+secret}])],
    ["anthropic",anthropic([{type:"text",text:secret}])],
    ["opencode-go",{choices:[{finish_reason:"stop",message:{content:secret}}]}],
  ] as [Provider,unknown][]) await assert.rejects(()=>requestRewrite(p,draft,system,"m",secret,stub(payload)),
    e=>e instanceof Error&&!e.message.includes(secret));
  await assert.rejects(()=>requestRewrite("openai",draft,system,"m",secret,stub({error:secret},401)),
    e=>e instanceof Error && /HTTP 401/.test(e.message) && !e.message.includes(secret));
  const invalid=(async()=>new Response(secret)) as typeof fetch;
  await assert.rejects(()=>requestRewrite("openai",draft,system,"m",secret,invalid),
    e=>e instanceof Error && !e.message.includes(secret));
});
test("never retries or falls back on failure and blocks key in body",async()=>{
  let calls=0;
  const fail=(async()=>{calls++;throw new Error(secret);}) as typeof fetch;
  await assert.rejects(()=>requestRewrite("openai",secret,system,"m",secret,fail),/送信しません/);
  assert.equal(calls,0);
  await assert.rejects(()=>requestRewrite("openai",draft,system,"m",secret,fail),
    e=>e instanceof Error && /接続できません/.test(e.message) && !e.message.includes(secret));
  assert.equal(calls,1);
});

test("DeepSeek V4 on Go rewrites without spending its output on reasoning", async () => {
  const reply = await requestRewrite("opencode-go", "draft", "system", "deepseek-v4.1-flash", "synthetic-key",
    async (_url, config) => {
      assert.deepEqual(JSON.parse(String(config?.body)).thinking, {type:"disabled"});
      return Response.json({choices:[{finish_reason:"stop",message:{content:"rewrite"}}]});
    });
  assert.equal(reply,"rewrite");
});
test("Go access, quota and truncated responses are classified without disclosing payloads", async () => {
  for (const [status,outcome] of [[401,"auth"],[403,"access"],[429,"limit"]] as const) {
    await assert.rejects(requestRewrite("opencode-go","draft","system","model","synthetic-key",
      async () => new Response("not for output", {status})), {outcome});
  }
  await assert.rejects(requestRewrite("opencode-go","draft","system","model","synthetic-key",
    async () => Response.json({choices:[{finish_reason:"length",message:{content:"partial"}}]})),
    {outcome:"truncated"});
});
