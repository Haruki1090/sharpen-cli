# Sharpen for Rex

コーディングエージェントに送る前に下書きを整え、原文と提案を見比べる。自動貼り付け・送信はしない。

## オフラインで試す

Node.js 24 と Rex が必要。

```sh
git clone https://github.com/Haruki1090/sharpen-cli.git
cd sharpen-cli
node src/cli.ts --demo
node -p 'require("node:fs").realpathSync(process.execPath)'
```

Rexの `init.lua`（通常 `~/.config/rex/init.lua`）の末尾に追加。2つのパスは実際の絶対パスに置き換える。

```lua
local root = "/path/to/sharpen-cli"
dofile(root .. "/rex/init.lua")({
  root = root,
  runtime = "/path/to/node",
  -- model = "deepseek-v4.1-flash",
})
```

`rex config check && rex config reload` を実行し、パレットで **Sharpen: オフラインデモ** を選ぶ。Rex内のターミナルなら `rex do sharpen_demo` でも開ける。

## 自分の下書きを整える

`model` を有効にし、Rexの起動環境に個人のOpenCode Goキーを `OPENCODE_GO_API_KEY` として用意して再読み込みする。キーは設定ファイルに書かない。**Sharpen: 貼り付けた下書きを整える（OpenCode Go）** を開き、下書き → 別行に `::end` → 確認コードの順に入力する。

`model` がなければ固定デモのみで、外部送信はない。実APIは未検証。最初は架空の下書きだけで試し、会社データは使わない。[OpenCode Goの利用条件](https://opencode.ai/docs/console/go/)
