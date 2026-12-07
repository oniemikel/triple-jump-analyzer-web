# Triple Jump Tracker Workbench

Next.js App Router を使った三段跳び踏切画像解析・検証用ワークベンチです。画像は Next.js Route Handler (`/api/analyze`) を経由して既存 Flask API に送信されるため、`IMAGE_API_KEY` はブラウザへ公開されません。

## ローカル起動

前提: Node.js 20 以降、pnpm。

```powershell
pnpm install
Copy-Item .env.example .env.local
```

`.env.local` の `BACKEND_API_URL` を Flask API の URL に設定し、`IMAGE_API_KEY` をバックエンドに登録済みの Bearer トークンへ置き換えてください。キーは32文字以上を使用してください。`.env.local` は Git にコミットしないでください。

```powershell
pnpm dev
```

ブラウザで [http://localhost:3000](http://localhost:3000) を開きます。品質確認には `pnpm typecheck` と `pnpm build` を実行してください。

## Vercel へのデプロイ

1. このプロジェクトを Git リポジトリに push し、Vercel で Next.js プロジェクトとして Import します。
2. Vercel の **Project Settings → Environment Variables** に `BACKEND_API_URL` と `IMAGE_API_KEY` を追加します。どちらもサーバー専用変数のため `NEXT_PUBLIC_` は付けません。
3. Production / Preview など必要な環境ごとに値を設定し、再デプロイします。
4. `BACKEND_API_URL` は Vercel から到達できる Flask バックエンドの HTTPS URL にします。ローカルの `localhost` は Vercel から利用できません。

## バックエンドの公開 URL

バックエンド側で署名付き画像 URL を生成する設定 (`BASE_URL`) には、利用者のブラウザから到達できる**バックエンド自身の公開ドメイン**を設定してください。Vercel のフロントエンド URL や `localhost` を指定すると、署名画像の表示に失敗することがあります。`annotated_image.url` と `topdown_image.url` はブラウザが直接読み込むため、バックエンドのドメインが HTTPS で公開され、必要なネットワークアクセスが許可されていることを確認してください。

## API プロキシ

- `GET /api/health` → `${BACKEND_API_URL}/api/v1/health`（8秒タイムアウト）
- `POST /api/analyze` → `${BACKEND_API_URL}/api/v1/images/triple-jump/analyze`（Bearer 認証、55秒タイムアウト、Vercel関数上限60秒）
- 解析プロキシは JPG / JPEG / PNG / WEBP、最大10 MBを検証します。
- 送信前にブラウザの Canvas で長辺1920px・JPEG品質0.85へ圧縮します。1 MiB未満かつ長辺1920px以下の画像は元ファイルをそのまま送信します。

