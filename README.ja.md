# Sharpen for Rex

コーディングエージェントに送る前に、下書きを整える。原文と提案を見比べ、採用する文は自分でコピーする。

[English](README.md)

## 1. 起動チェック

MacにRexとNode.js 24以降を用意して、次を実行する。

```sh
git clone https://github.com/Haruki1090/sharpen-cli.git
cd sharpen-cli
node src/cli.ts --demo
pwd
node -p 'require("node:fs").realpathSync(process.execPath)'
```

デモに出るのは**固定の例**。CLIの起動と表示を確認するもので、下書きの書き換えやAPIへの送信は行わない。

Rexの `init.lua`（通常 `~/.config/rex/init.lua`）の末尾に追加する。パスは上で確認したリポジトリとNodeの絶対パスに置き換える。

```lua
local root = "/absolute/path/to/sharpen-cli"
dofile(root .. "/rex/init.lua")({
  root = root,
  runtime = "/absolute/path/to/node",
})
```

**注意：** fnmを使っていると、`command -v node` は `fnm_multishells` 以下の一時パスを返すことがある。上の最後のコマンドで出たNode本体のパスを使う。

`rex config check && rex config reload` を実行し、Rexのパレットで **Sharpen: Startup check** を検索する。出てこないときは、再読み込みで `generation:` が表示されたか確認する。設定チェックだけでは反映されない。Rex内のターミナルから `rex do sharpen_demo` でも開ける。

## 2. モデルを設定して使い始める

下書きを送るAPIを1つ選ぶ。書き換えた文を使うCodexやClaude Codeとは別の設定。`provider` を省略した従来の設定は、引き続きOpenCode Goを使う。

| `provider` | API | 環境変数 | キーチェーン項目名 / アカウント |
| --- | --- | --- | --- |
| `opencode-go` | [OpenCode Go](https://opencode.ai/docs/console/go/#endpoints) | `OPENCODE_GO_API_KEY` | `sharpen-cli.opencode-go` / `opencode-go` |
| `openai` | [OpenAI Responses](https://learn.chatgpt.com/api/reference/resources/responses/methods/create) | `OPENAI_API_KEY` | `sharpen-cli.openai` / `openai` |
| `anthropic` | [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create) | `ANTHROPIC_API_KEY` | `sharpen-cli.anthropic` / `anthropic` |

1. **キーチェーンアクセス**で**ログイン**を選び、新規パスワード項目を作る。表の項目名とアカウントを使い、パスワード欄に選んだAPIのキーを入れる。キーは `init.lua` に書かない。**キー取得で止まったら、保存先が「ログイン」か、2つの名前が完全一致しているかを確認する。**
2. 既存の `dofile` 設定の中に以下を追加し、`rex config check && rex config reload` をもう一度実行する。

   ```lua
   provider = "opencode-go",
   model = "deepseek-v4.1-flash",
   credential = "keychain",
   ```

   APIを切り替えるときは `provider` と、そのAPIで使える `model` を指定する。Rexの起動環境に対応する環境変数がある場合は `credential = "env"` も使える。キーはAPIごとに分け、失敗時に別のAPIへ自動で送り直すことはない。

   `model` がないと起動チェックだけが表示される。[OpenCode GoのAPI用モデルID](https://models.opencode.ai/providers/opencode-go/)には `opencode-go/` を付けない。DeepSeek Flashには、個人ワークスペースで[Globalリージョンの許可](https://opencode.ai/docs/console/go/#enable-restricted-models)が必要。
3. **Sharpen: Review a draft** を開く。最初は架空の下書きを貼り、別の行に `::end`、続いて画面に出た確認コードを入力する。macOSに聞かれたら「今回のみ許可」を選ぶ。提案は読んでから手でコピーする。会社の下書きは個人キーで送らない。

## 任意：Rexの入力欄で書き換える

入力欄内で書き換えるには、リポジトリの `main` を使う。`v1.0.0` のZIPは専用ウィンドウ方式のみ。

上の手順でキーチェーン項目を作ったら、`init.lua` に以下の **Sharpen設定ブロック全体**を入れる。すでにSharpen設定があれば追記ではなく差し替え、ほかのRex設定は残す。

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

3つの絶対パスを自分の環境に置き換える。Nodeは手順1で確認した実体のパス、Rexは `command -v rex` の結果を使う。Bunを使う場合は `runtime` にBunの実行パスを指定し、`bun = true` を足す。

`rex config check && rex config reload` のあと、ローカルのCodex CLIまたはClaude Codeのペインで **Sharpen: Rewrite draft in place** を選ぶ。空いているキーに割り当てるなら、ブロックの下に `rex.bind("alt+space", "sharpen_inline")` を追加する。

**個人用の下書きだけを使う。** この操作自体が、検出した下書きを設定したAPIに送る合図。2回目の確認画面は出ない。端末の表示は下書きの特定にだけ使い、モデルに送るのは下書きだけ。確認してから送りたい場合は、既存の専用ウィンドウを使う。

対応するのは、判別できた**1行の入力欄**。Claude Codeで履歴から入力欄に呼び出した1行も対象。アクションを選んだときだけ、表示中のその下書きを設定したAPIに送る。シェル、リモート、判別できない画面には書き込まない。処理中に入力が変わったら上書きしない。失敗時は同じ入力欄に読み込み表示が残っている場合だけ元文を戻す。提案は読み直し、送信は自分で押す。
