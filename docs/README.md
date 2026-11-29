# CodeWiki の使い方

CodeWiki は、現行ソースと Git 履歴を基に Codex SDK でドキュメントを生成し、実行対象のブランチに公開する GitHub Action です。

対象リポジトリの Actions Secrets に `OPENAI_API_KEY` を登録し、以下のワークフローを `.github/workflows/codewiki.yml` に配置します。`OWNER/codewiki@REF` は CodeWiki のリポジトリと、ビルド済みの `dist/index.js` を含むタグまたはコミット SHA に置き換えます。CodeWiki 自身のリポジトリでは `uses: ./` を使えます。

```yaml
name: CodeWiki
on: [push, workflow_dispatch]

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
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
          persist-credentials: false
      - uses: OWNER/codewiki@REF
        with:
          api_key: ${{ secrets.OPENAI_API_KEY }}
          github_token: ${{ github.token }}
          output_dir: ${{ vars.CODEWIKI_OUTPUT_DIR || 'docs' }}
          model: ${{ vars.CODEWIKI_MODEL }}
```

Action は実行時のコミットと一致するクリーンなブランチのチェックアウトを必要とします。公開先のブランチでは、指定したトークンによる直接 push が許可されている必要があります。

## Action の入力

| 入力 | 説明 |
| --- | --- |
| `api_key` | 必須。Codex SDK に渡す OpenAI API キー。 |
| `github_token` | 必須。対象リポジトリへの書き込み権限を持つトークン。 |
| `output_dir` | リポジトリ内の出力ディレクトリ。既定値は `docs`。 |
| `model` | 使用する Codex モデルの ID。直接指定するか、上記例のようにリポジトリ変数から渡せます。省略または空欄の場合は Codex の既定のモデル選択に従います。 |
| `instructions` | Codex に渡すインラインの指示。 |
| `instructions_file` | Codex に渡す Markdown ファイルのリポジトリ相対パス。両方指定した場合はインライン、ファイルの順に渡します。 |

[同梱ワークフロー](../.github/workflows/codewiki.yml)では、手動実行時の `output_dir`、リポジトリ変数 `CODEWIKI_OUTPUT_DIR`、`docs` の順で出力先を選び、モデルには `gpt-6.2-sol` を指定します。

[生成・公開の仕組みと開発手順](implementation.md)
