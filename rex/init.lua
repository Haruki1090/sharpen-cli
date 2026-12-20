-- Load explicitly from local Rex init.lua. Never inspect existing panes.
return function(opts)
  assert(type(opts) == "table", "sharpen: pass a configuration table")
  assert(type(opts.root) == "string" and opts.root:sub(1,1) == "/", "sharpen: root must be absolute")
  assert(type(opts.runtime) == "string" and opts.runtime:sub(1,1) == "/", "sharpen: runtime must be absolute")

  local function open(ctx, flags)
    if ctx.server ~= nil then error("Sharpen is available in a local Rex session only.") end
    local cmd = { opts.runtime }
    if opts.bun then
      cmd[#cmd + 1] = "--no-env-file"
      cmd[#cmd + 1] = "run"
    end
    cmd[#cmd + 1] = opts.root .. "/src/cli.ts"
    for _, flag in ipairs(flags) do cmd[#cmd + 1] = flag end
    local win, err = rex.session.new_window{
      layout = rex.layout.block{
        flavor = "com.superlogical.terminal.shell",
        options = {
          command = cmd,
          shell = "none",
          cwd = opts.root,
          exit = { on_completion = false },
        },
      },
    }
    if not win then error(err or "Could not open the Sharpen review window.") end
  end

  rex.action{
    name = "sharpen_demo",
    title = "Sharpen: オフラインデモ",
    description = "架空の原文と書き換え例を専用ウィンドウで表示します。",
    run = function(ctx) open(ctx, {"--demo"}) end,
  }

  if opts.credential ~= nil then
    assert(opts.model ~= nil, "sharpen: credential requires model")
    assert(opts.credential == "env" or opts.credential == "keychain", "sharpen: invalid credential mode")
  end

  if opts.model ~= nil then
    assert(type(opts.model) == "string" and opts.model:match("^[%w][%w_.:/%-]*$"), "sharpen: invalid model id")
    rex.action{
      name = "sharpen_review",
      title = "Sharpen: 貼り付けた下書きを整える（OpenCode Go）",
      description = "専用画面に貼り付けた文だけを確認後に送信し、提案を表示します。",
      run = function(ctx)
        local flags = {"--interactive", "--provider", "opencode-go", "--model", opts.model}
        if opts.credential then
          flags[#flags + 1] = "--credential"
          flags[#flags + 1] = opts.credential
        end
        open(ctx, flags)
      end,
    }
  end
end
