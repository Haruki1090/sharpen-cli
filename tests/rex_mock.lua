local configure = dofile("rex/init.lua")
local actions, opened = {}, nil
rex = {
  action = function(spec) actions[spec.name] = spec end,
  layout = { block = function(opts) return opts end },
  session = {new_window = function(opts) opened = opts.layout.options; return {id="preview"} end},
}
configure{root="/tmp/sharpen test", runtime="/opt/bin/node"}
assert(actions.sharpen_demo and not actions.sharpen_review)
actions.sharpen_demo.run({})
assert(opened.shell == "none" and opened.exit.on_completion == false)
assert(opened.command[1] == "/opt/bin/node" and opened.command[2] == "/tmp/sharpen test/src/cli.ts")
assert(opened.command[3] == "--demo" and not opened.initial_input)
local ok = pcall(actions.sharpen_demo.run, {server="remote"})
assert(not ok)
configure{root="/tmp/sharpen", runtime="/opt/bin/bun", bun=true, model="test-model"}
actions.sharpen_review.run({})
assert(table.concat(opened.command, " ") == "/opt/bin/bun --no-env-file run /tmp/sharpen/src/cli.ts --interactive --provider opencode-go --model test-model")
print("Rex action contract OK (mocked API)")


configure{root="/tmp/sharpen", runtime="/opt/bin/node", model="test-model", credential="keychain"}
actions.sharpen_review.run({})
assert(table.concat(opened.command, " ") == "/opt/bin/node /tmp/sharpen/src/cli.ts --interactive --provider opencode-go --model test-model --credential keychain")
assert(not pcall(configure, {root="/tmp/sharpen", runtime="/opt/bin/node", credential="keychain"}))
local child
rex.exec = function(argv, opts)
  child = {argv=argv,opts=opts}
  return {ok=true}
end
assert(not actions.sharpen_inline)
configure{root="/tmp/sharpen",runtime="/opt/bin/node",model="test-model",credential="keychain",inline=true,rex_binary="/opt/bin/rex"}
assert(not pcall(actions.sharpen_inline.run,{server="remote",session_id="s",block_id="b"}))
assert(not child)
actions.sharpen_inline.run({session_id="session:0001",block_id="block:0002"})
assert(table.concat(child.argv," ") == "/opt/bin/node /tmp/sharpen/src/inline.ts /opt/bin/rex session:0001 block:0002 test-model keychain opencode-go")
assert(child.opts.stdout == false and child.opts.stderr == false and child.opts.env.REX_SERVER == false)

for _, provider in ipairs({"openai","anthropic"}) do
  configure{root="/tmp/sharpen",runtime="/opt/bin/node",provider=provider,model="test-model",
    credential="keychain",inline=true,rex_binary="/opt/bin/rex"}
  assert(actions.sharpen_review.title=="Sharpen: Review a draft")
  actions.sharpen_review.run({})
  assert(table.concat(opened.command," "):find(" --provider "..provider.." ",1,true))
  actions.sharpen_inline.run({session_id="session:0001",block_id="block:0002"})
  assert(child.argv[#child.argv]==provider)
end
assert(not pcall(configure,{root="/tmp/sharpen",runtime="/opt/bin/node",provider="unsupported"}))

local ctx = {session_id="session:0001",block_id="block:0002"}
for code, message in pairs({[21]="terminal changed", [23]="API key could not be read",
  [24]="model request failed", [25]="did not preserve", [29]="HTTP 401", [31]="HTTP 429", [32]="cut off"}) do
  rex.exec = function() return {ok=false,code=code,stderr="do not display this"} end
  local success, response = pcall(actions.sharpen_inline.run,ctx)
  assert(not success and response:find(message,1,true) and not response:find("do not display this",1,true))
end
