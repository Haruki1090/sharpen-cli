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

`rex config check && rex config reload` を実行し、Rexのパレットで **Sharpen: オフラインデモ** を検索する。出てこないときは、再読み込みで `generation:` が表示されたか確認する。設定チェックだけでは反映されない。Rex内のターミナルから `rex do sharpen_demo` でも開ける。

## 2. モデルを設定して使い始める

1. **キーチェーンアクセス**で**ログイン**を選び、新規パスワード項目を作る。項目名は `sharpen-cli.opencode-go`、アカウントは `opencode-go`、パスワード欄に個人のOpenCode Goキーを入れる。キーは `init.lua` に書かない。**キー取得で止まったら、保存先が「ログイン」か、2つの名前が完全一致しているかを確認する。**
2. 既存の `dofile` 設定の中に以下を追加し、`rex config check && rex config reload` をもう一度実行する。

   ```lua
   model = "deepseek-v4.1-flash",
   credential = "keychain",
   ```

   `model` がないと起動チェックだけが表示される。[OpenCode GoのAPI用モデルID](https://models.opencode.ai/providers/opencode-go/)には `opencode-go/` を付けない。DeepSeek Flashには、個人ワークスペースで[Globalリージョンの許可](https://opencode.ai/docs/console/go/#enable-restricted-models)が必要。
3. **Sharpen: 貼り付けた下書きを整える（OpenCode Go）** を開く。最初は架空の下書きを貼り、別の行に `::end`、続いて画面に出た確認コードを入力する。macOSに聞かれたら「今回のみ許可」を選ぶ。提案は読んでから手でコピーする。会社の下書きは個人キーで送らない。
