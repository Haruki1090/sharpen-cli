# Sharpen for Rex

Turn a rough draft into a clearer request before sending it to a coding agent. Compare the original and proposal, then copy the result yourself.

[日本語](README.ja.md)

## 1. Check startup

On a Mac with Rex and Node.js 24+, clone the repo and run:

```sh
git clone https://github.com/Haruki1090/sharpen-cli.git
cd sharpen-cli
node src/cli.ts --demo
pwd
node -p 'require("node:fs").realpathSync(process.execPath)'
```

The demo shows a **fixed example**. It checks that the CLI starts and renders, not that a model can rewrite your draft. It makes no API request.

Append this to your Rex `init.lua` (normally `~/.config/rex/init.lua`). Use the checkout path and the Node path printed above:

```lua
local root = "/absolute/path/to/sharpen-cli"
dofile(root .. "/rex/init.lua")({
  root = root,
  runtime = "/absolute/path/to/node",
})
```

**Note:** With fnm, `command -v node` may point to a temporary shell-specific path under `fnm_multishells`. Use the resolved path from the last command instead.

Run `rex config check && rex config reload`, then search the Rex command palette for **Sharpen: Startup check**. If it is missing, check that the reload printed `generation:`. A successful config check alone does not load the action. From a terminal inside Rex, you can also run `rex do sharpen_demo`.

## 2. Configure a model and start using Sharpen

Choose one API. This selects where Sharpen sends the draft; it does not select the coding agent. If you omit `provider`, existing configurations still use OpenCode Go.

| `provider` | API | Environment variable | Keychain name / account |
| --- | --- | --- | --- |
| `opencode-go` | [OpenCode Go](https://opencode.ai/docs/console/go/#endpoints) | `OPENCODE_GO_API_KEY` | `sharpen-cli.opencode-go` / `opencode-go` |
| `openai` | [OpenAI Responses](https://learn.chatgpt.com/api/reference/resources/responses/methods/create) | `OPENAI_API_KEY` | `sharpen-cli.openai` / `openai` |
| `anthropic` | [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create) | `ANTHROPIC_API_KEY` | `sharpen-cli.anthropic` / `anthropic` |

1. Open **Keychain Access**, select **login**, and create a new password item. Use the item name and account from the table, and enter the API key for that provider in the password field. Do not put the key in `init.lua`. If Sharpen cannot retrieve it, check that the item is in **login** and that both names match exactly.
2. Add these fields inside the existing `dofile` configuration and run `rex config check && rex config reload` again:

   ```lua
   provider = "opencode-go",
   model = "deepseek-v4.1-flash",
   credential = "keychain",
   ```

   To switch providers, set `provider` and a model ID available on that API. Use `credential = "env"` if the Rex process already has the matching environment variable. Keys are not shared between providers, and requests never fall back to another API.

   Without `model`, Rex registers only the startup check. Use the [OpenCode Go API model ID](https://models.opencode.ai/providers/opencode-go/) without the `opencode-go/` prefix. DeepSeek Flash requires [Global regions](https://opencode.ai/docs/console/go/#enable-restricted-models) in your personal workspace.
3. Open **Sharpen: Review a draft**. Paste a fictional draft first, enter `::end` on its own line, then enter the confirmation code shown. If macOS asks, choose **Allow Once**. Review the proposal and copy it manually. Do not send company drafts through a personal key.

## Optional: rewrite in place in Rex

Use the repository’s `main` branch for inline rewriting. The `v1.0.0` ZIP supports only the separate review window.

After creating the Keychain item above, use this complete **Sharpen block** in your `init.lua`. Replace any earlier Sharpen block rather than adding it twice. Keep your other Rex settings.

```lua
local sharpen_root = "/absolute/path/to/sharpen-cli"
dofile(sharpen_root .. "/rex/init.lua")({
  root = sharpen_root,
  runtime = "/absolute/path/to/node",
  provider = "opencode-go",
  model = "deepseek-v4.1-flash",
  credential = "keychain",
  inline = true,
  rex_binary = "/absolute/path/to/rex",
})
```

Replace the three absolute paths with your checkout, the resolved Node executable from step 1, and Rex from `command -v rex`. For Bun, set its executable as `runtime` and add `bun = true`.

Run `rex config check && rex config reload`, then choose **Sharpen: Rewrite draft in place** from a local Codex CLI or Claude Code pane. To use a free shortcut, add `rex.bind("alt+space", "sharpen_inline")` below the block.

Use this only with personal drafts. Invoking the action authorizes sending the detected draft to the configured API; there is no second confirmation screen. It reads a terminal snapshot locally to identify the draft, but sends only that draft. The existing preview action still asks for confirmation.

The inline action targets recognized **single-line** composers. This includes a single Claude Code history entry you have recalled into the input field. Only that displayed draft is sent to your configured model when you choose the action. It does not touch shells, remote panes, or unrecognized layouts. If it sees an edit while waiting, it leaves the current input alone. On a request failure it restores the original only if its loading text is still in the same composer. Review the result and press Enter yourself.
