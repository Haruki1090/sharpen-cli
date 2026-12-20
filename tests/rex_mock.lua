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
