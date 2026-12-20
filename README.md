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
  -- credential = "keychain",
})
```

`rex config check && rex config reload` を実行し、パレットで **Sharpen: オフラインデモ** を選ぶ。Rex内のターミナルなら `rex do sharpen_demo` でも開ける。

## 自分の下書きを整える（macOS）

1. 「キーチェーンアクセス」で「ログイン」を選び、新規パスワード項目を作る。項目名は `sharpen-cli.opencode-go`、アカウント名は `opencode-go`、パスワード欄に個人のOpenCode Goキーを入力する。キーは `init.lua` やシェル履歴に書かない。
2. 上の `model` と `credential` のコメントを外し、Rexの設定を再読み込みする。
3. パレットの **Sharpen: 貼り付けた下書きを整える（OpenCode Go）** を開く。下書き → 別行に `::end` → 確認コードの順に入力し、提案を読んで手でコピーする。

キーは送信確認の後にだけ取得する。macOSにアクセスを聞かれたら、意図した試行のときだけ「今回のみ許可」（または「許可」）を選ぶ。「常に許可」は不要。許可を取り消した場合は送信しない。`model` を省略すれば固定デモのみ。会社データは使わない。[OpenCode Go](https://opencode.ai/docs/console/go/)
