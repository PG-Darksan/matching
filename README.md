# 出会いレーダー (matching)

公開URL: https://matching.hisator-notebook.com/

現在地や指定した地点から **半径◯km以内** の出会いイベント（街コン・婚活パーティー・趣味コンなど）を、地図と一覧で探せる Web アプリです。登録不要・無料。GitHub Pages で公開しています。

## 主な機能

- **半径検索**: 1〜100km のスライダーと 3 / 5 / 10 / 30 / 50km のワンタップ切り替え。地図上に検索範囲の円を表示
- **中心地点の指定**:
  - 「現在地から探す」で端末の位置情報を使用（ブラウザで許可済みなら開いたときに自動で現在地を使う）
  - 地名・駅名で検索（OpenStreetMap の Nominatim）
  - 地図をタップした地点を中心にする
- **一覧と地図の連動**: 近い順の番号付きピンと一覧カード。カードを押すと地図がその場所へ移動、ピンを押すと一覧の該当カードへスクロール
- **絞り込み・並び替え**: カテゴリ（街コン・婚活パーティー・趣味コンなど）、日程（7日以内・30日以内・土日のみ）、並び順（近い順・開催日順・女性料金の安い順）。終了したイベントは自動で非表示
- **範囲内にイベントがないとき**は、最寄りのイベントまで半径を広げる（検索上限100km超の場合は最寄りエリアへ移動する）ボタンを表示
- **申し込みリンク**: 各イベントカードと地図ポップアップから、街コンジャパン（該当エリア×カテゴリ）・オミカレの検索・申し込みページへ移動（実データに差し替えて `"sample": false` にすると個別 `url` の「詳細・申し込み」ボタンとして表示）
- **条件の共有**: `?lat=…&lng=…&r=…&cat=…&d=…&sort=…` の URL で中心・半径・カテゴリ・日程・並び順を共有
- **来訪者カウンター**: フッターに来訪者数を表示（トリビアラボと同じ Abacus API を使い、1ブラウザにつき1日1回カウント）
- **地図**: Leaflet 1.9.4 + OpenStreetMap タイル

## 広告（トリビアラボと同じ仕組み）

- **HisatorNotebook の広告（ロゴ付き）を画面中央にポップアップ表示（30分に1回）**
  - 直近30分に広告を表示していなければ、ページを開いて約5秒後に表示。以降は表示した時刻から30分ごと（複数タブでも重複しないよう共有スケジュールで管理）
  - 地名を入力中は表示を待ち、入力欄から離れたときに表示。タブが非表示の間は待ち、戻ったときに表示
- **ヘッダー右端の「HisatorNotebook 広告」ボタン**からいつでも開ける（開いた時点を表示扱いにし、次の自動表示は30分後）
- **広告非表示（HisatorNotebook の利用者 ID）**: フッターの「広告非表示」に HisatorNotebook の利用者 ID (UID) を入力すると、`GET https://api.hisator-notebook.com/adfree?uid=…` に問い合わせ、**Pro 以上（Pro / Max）** なら広告を非表示。12時間ごとに再確認、確認できない状態が14日続くと広告表示に戻る
- `?previewAd=1` で広告をプレビュー表示
- 実装: `dist/license.js`（トリビアラボと同じモジュール。保存キーだけ `deai-radar.*` に変更）と `dist/app.js` の Dialogs セクション

## イベントデータ

`dist/data/events.json` を編集します。現在は **デモ用のサンプルデータ**（`"sample": true`。実在のイベントではありません）で、画面にもその旨を表示しています。実データに差し替えたら `"sample": false` にしてください。

```json
{
  "sample": false,
  "events": [
    {
      "id": "evt-001",
      "title": "渋谷街コン 〜同世代で乾杯〜",
      "category": "街コン",
      "start": "2027-01-16T19:00:00+09:00",
      "end": "2027-01-16T21:30:00+09:00",
      "area": "東京・渋谷",
      "venue": "渋谷駅徒歩5分のカフェラウンジ",
      "lat": 35.6595,
      "lng": 139.7005,
      "ageMin": 20,
      "ageMax": 35,
      "priceMale": 5500,
      "priceFemale": 2500,
      "capacity": 40,
      "description": "席替えありの立食形式。",
      "url": "https://example.com/apply"
    }
  ]
}
```

`url` を入れると「詳細・申し込み」ボタンが表示されます。

## 公開

`main` に push すると `.github/workflows/deploy-pages.yml` が `dist/` を GitHub Pages にデプロイします（リポジトリの Settings → Pages → Source は「GitHub Actions」）。

独自ドメインは `matching.hisator-notebook.com`（DNS: `PG-Darksan.github.io` への CNAME）。GitHub Actions でデプロイする場合、独自ドメインは `dist/CNAME` ではなく Settings → Pages → Custom domain の設定が使われます（`dist/CNAME` は控えとして同じ値を置いています）。

## ローカルで確認

```bash
cd dist
python3 -m http.server 8000
# http://localhost:8000/ を開く
```
