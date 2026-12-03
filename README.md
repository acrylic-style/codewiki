# CodeWiki

Codex SDK でコミット履歴と現行ソースからドキュメントを作成・更新する GitHub Action です。[GitHub 公式 TypeScript Action テンプレート](https://github.com/actions/typescript-action)に沿って、ルートの `action.yml`、`src/` の TypeScript、Rollup で生成する `dist/index.js` を使います。

## 利用方法

Wiki に公開する場合は、対象リポジトリで Wikis を有効にし、GitHub の Wiki タブから最初のページを作成してください。対象リポジトリの Actions Secrets に `OPENAI_API_KEY` を登録してください。以下を `.github/workflows/codewiki.yml` に配置し、`OWNER/codewiki@REF` を CodeWiki のリポジトリと、`dist/index.js` を含むコミット SHA またはタグに置き換えます。このリポジトリ内からは `uses: ./` で実行できます。

```yaml
name: CodeWiki
on:
  push:
  workflow_dispatch:

permissions:
  contents: write

concurrency:
  group: codewiki-${{ github.ref }}
  cancel-in-progress: false

jobs:
  update-docs:
    if: github.ref == format('refs/heads/{0}', github.event.repository.default_branch) && github.event.deleted != true
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: OWNER/codewiki@REF
        with:
          api_key: ${{ secrets.OPENAI_API_KEY }}
          github_token: ${{ github.token }}
          publish_target: wiki
          # backend: agents
          model: ${{ vars.CODEWIKI_MODEL }}
          instructions: |
            Keep the documentation accurate and concise.
          # instructions_file: .github/codewiki-instructions.md
```

| 入力 | 用途 |
| --- | --- |
| `api_key` | Codex SDK に渡す OpenAI API キー。 |
| `github_token` | ドキュメントのコミットを push するトークン。 |
| `publish_target` | `wiki` は同じリポジトリの GitHub Wiki、`repository` はワークフローの実行ブランチ。省略時は `repository`。 |
| `output_dir` | `repository` 用の出力先。既定値は `docs`。`wiki` では Wiki リポジトリのルートに公開します。 |
| `instructions` | YAML に直接書く複数行の指示。 |
| `instructions_file` | 指示を書いた Markdown ファイルのリポジトリ相対パス。両方を指定するとインライン、ファイルの順で渡します。 |
| `backend` | `codex`（既定）または `agents`（OpenAI Agents SDK）。 |
| `model` | 使用するバックエンドが対応するモデル ID。省略または空欄の場合はそのバックエンドの既定値を使います。 |

`publish_target: wiki` では、Wiki の既存ページを読み込んで更新し、変更がある場合だけ Wiki のデフォルトブランチに push します。認証には上記の `contents: write` と `github.token` を使います。

出力先に追跡済みファイルがなければ、現行ソースから初期ドキュメントを生成します。push 元のコミットを取得できる場合はそのコミットからの差分を参照し、手動実行などでは現行ソースと直近のログを参照します。出力先に Git の差分がある場合だけコミットして、公開先のブランチへ push します。指定外の変更を検出すると停止します。ブランチのルールでトークンによる直接 push が許可されている必要があります。

## 開発

Node.js 24 で `npm ci`、`npm run typecheck`、`npm run bundle` を実行してください。Action を公開するコミットには `dist/index.js` を含めます。Codex SDK とプラットフォーム固有の CLI は、実行時に `runtime/package-lock.json` に従って一時ディレクトリへインストールします。

## Agents SDK バックエンド

既存の `with:` に `backend: agents` を追加すると、Agents SDK でドキュメントを生成します。API クレジットを使う場合は、対象の API 組織のプロジェクトキーを `api_key` に渡してください。

エージェントは読み取りツールで必要なソース、差分、既存ページを範囲指定して取得します。最大 24 ターンで更新案を返し、Action が Markdown の出力パスを検証してから保存・公開します。このバックエンドの更新案は Markdown の追加・更新に対応します。Wiki モードでは Wiki のルートに保存します。
