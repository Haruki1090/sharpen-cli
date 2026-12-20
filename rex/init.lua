return function(opts)
  assert(type(opts) == "table", "sharpen: pass a configuration table")
  assert(type(opts.root) == "string" and opts.root:sub(1,1) == "/", "sharpen: root must be absolute")
  assert(type(opts.runtime) == "string" and opts.runtime:sub(1,1) == "/", "sharpen: runtime must be absolute")

  local provider = opts.provider or "opencode-go"
  local labels = {["opencode-go"]="OpenCode Go", openai="OpenAI", anthropic="Anthropic"}
  local provider_label = labels[provider]
  assert(provider_label, "sharpen: provider must be opencode-go, openai, or anthropic")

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
    title = "Sharpen: Startup check",
    description = "Show a fixed example in a separate window without calling a model.",
    run = function(ctx) open(ctx, {"--demo"}) end,
  }

  if opts.credential ~= nil then
    assert(opts.model ~= nil, "sharpen: credential requires model")
    assert(opts.credential == "env" or opts.credential == "keychain", "sharpen: invalid credential mode")
  end

  if opts.inline then
    assert(type(opts.model) == "string" and opts.model:match("^[%w][%w_.:/%-]*$"), "sharpen: inline requires model")
    assert(type(opts.rex_binary) == "string" and opts.rex_binary:sub(1,1) == "/", "sharpen: inline requires an absolute rex_binary")
    local running = {}
    rex.action{
      name = "sharpen_inline",
      title = "Sharpen: Rewrite draft in place",
      description = "Sends the focused local Codex or Claude Code draft to " .. provider_label .. ". Does not press Enter.",
      run = function(ctx)
        if ctx.server ~= nil or not ctx.session_id or not ctx.block_id then
          error("Sharpen needs a focused local Codex or Claude Code pane.")
        end
        if running[ctx.block_id] then error("Sharpen is already running in this pane.") end
        running[ctx.block_id] = true
        local argv = {opts.runtime}
        if opts.bun then
          argv[#argv+1] = "--no-env-file"
          argv[#argv+1] = "run"
        end
        for _, arg in ipairs({opts.root .. "/src/inline.ts", opts.rex_binary, ctx.session_id, ctx.block_id,
          opts.model, opts.credential or "env", provider}) do argv[#argv+1] = arg end
        local ok, result = pcall(rex.exec, argv, {cwd=opts.root, timeout=100, stdout=false, stderr=false,
          env={REX_SERVER=false, REX_SESSION=false, REX_BLOCK=false, REX_CLIENT=false}})
        running[ctx.block_id] = nil
        if not ok or not result then
          error("Sharpen could not start or the action timed out. Nothing was submitted to the coding agent.", 0)
        end
        if not result.ok then
          local reasons = {
            [20] = "No supported single-line draft was detected.",
            [21] = "The terminal changed while Sharpen was running. The current input was left alone.",
            [22] = "The loading indicator could not be confirmed. The model was not called.",
            [23] = "The API key could not be read. Check the configured Keychain item or environment variable.",
            [24] = "The model request failed or returned no complete rewrite.",
            [25] = "The rewrite did not preserve the draft's constraints and was not applied.",
            [26] = "The terminal could not complete the rewrite.",
            [27] = "The model did not respond within 30 seconds.",
            [28] = "Sharpen could not connect to the model provider.",
            [29] = "The provider rejected the API key (HTTP 401).",
            [30] = "The provider denied access to this model or account (HTTP 403).",
            [31] = "The provider rate limit or usage allowance was reached (HTTP 429).",
            [32] = "The model response was cut off at its output limit.",
          }
          error((reasons[result.code] or "Sharpen stopped unexpectedly.") .. " Nothing was submitted to the coding agent.", 0)
        end
      end,
    }
  end

  if opts.model ~= nil then
    assert(type(opts.model) == "string" and opts.model:match("^[%w][%w_.:/%-]*$"), "sharpen: invalid model id")
    rex.action{
      name = "sharpen_review",
      title = "Sharpen: Review a draft",
      description = "Paste a draft into a separate window, confirm the request to " .. provider_label .. ", and review the proposal.",
      run = function(ctx)
        local flags = {"--interactive", "--provider", provider, "--model", opts.model}
        if opts.credential then
          flags[#flags + 1] = "--credential"
          flags[#flags + 1] = opts.credential
        end
        open(ctx, flags)
      end,
    }
  end
end
