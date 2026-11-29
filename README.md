# CodeWiki

Codex SDK でコミット履歴と現行ソースからドキュメントを作成・更新する GitHub Action です。[GitHub 公式 TypeScript Action テンプレート](https://github.com/actions/typescript-action)に沿って、ルートの `action.yml`、`src/` の TypeScript、Rollup で生成する `dist/index.js` を使います。

## 利用方法

対象リポジトリの Actions Secrets に `OPENAI_API_KEY` を登録してください。以下を `.github/workflows/codewiki.yml` に配置し、`OWNER/codewiki@REF` を CodeWiki のリポジトリと、`dist/index.js` を含むコミット SHA またはタグに置き換えます。このリポジトリ内からは `uses: ./` で実行できます。

```yaml
name: CodeWiki
on:
  push:
  workflow_dispatch:
    inputs:
      output_dir:
        description: Documentation directory relative to the repository root
        type: string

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
          output_dir: ${{ inputs.output_dir || vars.CODEWIKI_OUTPUT_DIR || 'docs' }}
          model: ${{ vars.CODEWIKI_MODEL }}
          instructions: |
            Keep the documentation accurate and concise.
          # instructions_file: .github/codewiki-instructions.md
```

| 入力 | 用途 |
| --- | --- |
| `api_key` | Codex SDK に渡す OpenAI API キー。 |
| `github_token` | ドキュメントのコミットを push するトークン。 |
| `output_dir` | リポジトリ内の出力先。既定値は `docs`。上記例ではリポジトリ変数 `CODEWIKI_OUTPUT_DIR` を使い、手動実行時の入力で上書きできます。 |
| `instructions` | YAML に直接書く複数行の指示。 |
| `instructions_file` | 指示を書いた Markdown ファイルのリポジトリ相対パス。両方を指定するとインライン、ファイルの順で渡します。 |
| `model` | 使用する Codex モデルの ID。直接指定するか、上記例のようにリポジトリ変数から渡せます。省略または空欄の場合は Codex の既定のモデル選択に従います。 |

出力先に追跡済みファイルがなければ、現行ソースから初期ドキュメントを生成します。push 元のコミットを取得できる場合はそのコミットからの差分を参照し、手動実行などでは現行ソースと直近のログを参照します。出力先に Git の差分がある場合だけコミットして、実行対象のブランチへ push します。指定外の変更を検出すると停止します。ブランチのルールでトークンによる直接 push が許可されている必要があります。

## 開発

Node.js 24 で `npm ci`、`npm run typecheck`、`npm run bundle` を実行してください。Action を公開するコミットには `dist/index.js` を含めます。Codex SDK とプラットフォーム固有の CLI は、実行時に `runtime/package-lock.json` に従って一時ディレクトリへインストールします。
