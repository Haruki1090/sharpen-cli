-- Copy the contents to a temporary config for rex config check, or reference
-- the plugin from your installed init.lua only when you choose to activate it.
local root = "/absolute/path/to/sharpen-cli"
dofile(root .. "/rex/init.lua")({
  root = root,
  runtime = "/absolute/path/to/bun",
  bun = true,
  -- credential = "keychain",
  -- inline = true,
  -- rex_binary = "/absolute/path/to/rex", -- macOS キーチェーンを使う場合だけ（既定は env）
  -- provider = "opencode-go", -- or "openai" / "anthropic"
  -- model = "your-opencode-go-model-id",
})
