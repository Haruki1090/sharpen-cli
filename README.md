# Sharpen CLI + Rex プラグイン

端末用エージェントへの下書きを先に整え、人が内容を見て採用する試作です。既存ペインの取得、自動貼り付け・送信、クリップボード操作、専用ログへの文面保存はしません。

## 試す（オフライン）

```sh
bun run src/cli.ts --demo
bun run src/cli.ts --demo --output prompt
bun test
```

代替: `node src/cli.ts --demo` と `node --test tests/cli.test.ts`（Node 24）。デモは架空入力と固定応答。実環境での書き換えの品質を示すものではありません。通常表示で原文と提案を見比べ、自分でコピーしてから送信します。

## 私用の実API（任意・未疎通確認）

個人の専用キーを安全な方法で `OPENCODE_GO_API_KEY` に設定。モデル一覧から自分のプランで利用可能なIDを確認し、CLI用接頭辞ではなくAPIモデルIDを指定します。キーをコマンド履歴・チャット・ソースへ書かないでください。

```sh
bun --no-env-file run src/cli.ts --provider opencode-go --model '<model-id>' < draft.txt
```

標準入力だけを送ります。URLや禁止事項などの文字列を照合しますが、意味の保存や秘密情報の完全検出は保証しません。出力は自分で読み、会社データは使わないでください。OpenCode Goの利用条件・モデル・枠は[公式案内](https://opencode.ai/docs/console/go/#where-can-i-use-it)で確認。試作は実APIを叩かないテストのみ。会社向け運用は接続先・規約・データ取り扱いを別途承認するまで対象外です。


## Rex プラグイン（任意）

Rexの `init.lua` に、展開場所とランタイムの絶対パスを指定して一度だけ追加します。既存の設定を書き換えるインストーラーも、既定のショートカット割り当てもありません。

```lua
local root = "/absolute/path/to/sharpen-cli"
dofile(root .. "/rex/init.lua")({
  root = root,
  runtime = "/absolute/path/to/bun",
  bun = true,
  -- model = "利用可能なGoのAPIモデルID", -- 外部送信を有効にする場合だけ
})
```

Node 24なら `runtime` をNodeの絶対パスにし、`bun = true` を外します。`rex config check` と `rex config reload` 後、コマンドパレットで `Sharpen: オフラインデモ` を選択。専用のターミナルウィンドウに原文と候補が表示され、終了後も残ります。

- 外部送信を使う場合だけ、`model` を設定し、Rexの実行環境に個人用の `OPENCODE_GO_API_KEY` を安全に用意してください。キーを `init.lua` に書かないでください。GUI起動環境にキーが届かなければ、専用画面は送信せずエラーになります。
- 外部用アクションを開き、意図して選んだ下書きだけを手動で貼ります。最後に別の行で `::end`、送信プレビューに出た確認コードを自分で入力します。候補を確認してから手でコピーします。別ペインの内容・履歴・クリップボードは読みません。専用ウィンドウに入力と表示が残るため、秘密を貼らず、用済みなら閉じてください。
- ローカルセッションで使う前提です。Rex APIの[専用ウィンドウ](https://www.superlogical.com/rex/docs/reference/lua#rexlayout)を利用。LuaモックとNodeのデモは確認済み、Rex実機と実APIは未確認です。


設定を有効にする前に、`rex/init.example.lua` を別の一時ファイルへコピーしてパスを差し替え、`rex config check /absolute/path/to/test-init.lua --json` で検証できます。これはインストール済み設定に触れません。このリポジトリの初版は v0.1.0 です。
