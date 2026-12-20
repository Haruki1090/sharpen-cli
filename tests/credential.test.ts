import {test} from "node:test";
import assert from "node:assert/strict";
import {credential} from "../src/credential.ts";
import type {Provider} from "../src/provider.ts";

const cases: [Provider,string][] = [
  ["opencode-go","OPENCODE_GO_API_KEY"],["openai","OPENAI_API_KEY"],["anthropic","ANTHROPIC_API_KEY"]
];
test("the environment key belongs only to the chosen provider", async () => {
  for (const [provider, variable] of cases) {
    assert.equal(await credential("env",provider,{platform:"darwin",environment:{[variable]:" fake-env "},
      runner:async()=>assert.fail("should not use Keychain")}),"fake-env");
    const another = cases.find(([_p,v])=>v!==variable)![1];
    await assert.rejects(()=>credential("env",provider,{environment:{[another]:"fake-wrong-key"}}),
      e=>e instanceof Error && e.message.includes(variable) && !e.message.includes("fake-wrong-key"));
  }
});
test("Keychain argv and bounds are scoped to the selected provider", async () => {
  for (const [provider] of cases) {
    let reads=0;
    const key=await credential("keychain",provider,{platform:"darwin",environment:{OPENCODE_GO_API_KEY:"fake-env"},
      runner:async(file,args,opts)=>{
        reads++;
        assert.equal(file,"/usr/bin/security");
        assert.deepEqual(args,["find-generic-password","-s","sharpen-cli."+provider,"-a",provider,"-w"]);
        assert.deepEqual(opts,{encoding:"utf8",timeout:45000,maxBuffer:4096,killSignal:"SIGKILL",shell:false});
        return "fake-keychain-value\n";
      }});
    assert.equal(key,"fake-keychain-value"); assert.equal(reads,1);
  }
});
test("denied/missing fails without fallback, error material or retry", async () => {
  let reads=0;
  await assert.rejects(()=>credential("keychain","openai",{platform:"darwin",environment:{OPENAI_API_KEY:"fake-env"},
    runner:async()=>{reads++;throw new Error("fake-sensitive-keychain-error");}}),
    e=>e instanceof Error && /取得できません/.test(e.message) && !e.message.includes("fake"));
  assert.equal(reads,1);
});
test("Keychain on non-macOS fails without running helper", async () => {
  let reads=0;
  await assert.rejects(()=>credential("keychain","opencode-go",{platform:"linux",runner:async()=>{reads++;return ""}}),/macOS/);
  assert.equal(reads,0);
});
test("malformed or empty credentials are rejected", async () => {
  for (const s of ["","x\nother-value","x".repeat(2049)]) {
    await assert.rejects(()=>credential("keychain","opencode-go",{platform:"darwin",runner:async()=>s}),/取得できません/);
    await assert.rejects(()=>credential("env","anthropic",{environment:{ANTHROPIC_API_KEY:s}}),/ANTHROPIC_API_KEY/);
  }
});
