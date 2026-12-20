import {test} from "node:test";
import assert from "node:assert/strict";
import {credential} from "../src/credential.ts";
test("env is backward compatible and never invokes Keychain", async () => {
  assert.equal(await credential("env","darwin",{OPENCODE_GO_API_KEY:" fake-env "},async()=>{throw new Error("unexpected");}),"fake-env");
});
test("Keychain fixed argv, output/authorization bounds and no key in argv", async () => {
  let reads=0;
  const key=await credential("keychain","darwin",{OPENCODE_GO_API_KEY:"fake-env"},async(file,args,opts)=>{
    reads++;
    assert.equal(file,"/usr/bin/security");
    assert.deepEqual(args,["find-generic-password","-s","sharpen-cli.opencode-go","-a","opencode-go","-w"]);
    assert.deepEqual(opts,{encoding:"utf8",timeout:45000,maxBuffer:4096,killSignal:"SIGKILL",shell:false});
    return "fake-keychain-value\n";
  });
  assert.equal(key,"fake-keychain-value"); assert.equal(reads,1);
});
test("denied/missing fails without fallback, error material or retry", async () => {
  let reads=0;
  await assert.rejects(()=>credential("keychain","darwin",{OPENCODE_GO_API_KEY:"fake-env"},async()=>{
    reads++; throw new Error("fake-sensitive-keychain-error");
  }),e=>e instanceof Error && /取得できません/.test(e.message) && !e.message.includes("fake"));
  assert.equal(reads,1);
});
test("Keychain on non-macOS fails without running helper", async () => {
  let reads=0;
  await assert.rejects(()=>credential("keychain","linux",{OPENCODE_GO_API_KEY:"fake-env"},async()=>{reads++;return ""; }),/macOS/);
  assert.equal(reads,0);
});
test("malformed or empty Keychain output is rejected", async () => {
  for (const s of ["","x\nother-value","x".repeat(2049)]) {
    await assert.rejects(()=>credential("keychain","darwin",{},async()=>s),/取得できません/);
  }
});
