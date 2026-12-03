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
- **年齢・性別での絞り込み**: 自分の年齢（18〜99歳）を入力すると、対象年齢に該当しないイベントを自動で非表示にします。男女で対象年齢が異なるイベント向けに「指定なし / 男性 / 女性」の切り替えや、「年齢条件の記載がないイベントも含める」チェックボックスにも対応
- **絞り込み・並び替え**: カテゴリ（街コン・婚活パーティー・趣味コン・スポーツ・アウトドア・料理・謎解き）、日程（7日以内・30日以内・土日のみ）、**情報源（サイト別）**、並び順（近い順・開催日順・女性料金の安い順）。終了したイベントは自動で非表示
- **範囲内にイベントがないとき**は、絞り込み解除や最寄りのイベントまで半径を広げる（検索上限100km超の場合は最寄りエリアへ移動する）ボタン、対象都道府県の情報源一覧を表示
- **16サイトの情報源に対応（全国47都道府県）**:
  - **地図・一覧にリアルタイム掲載（9サイト・毎日自動更新）**: 街コンジャパン / オミカレ / フィオーレパーティー / OTOCON / シャンクレール / Rooters / e-venz / こくちーずプロ / つなげーと
  - **さらに探せる外部ポータル（7サイト）**: IBJ Matching（旧PARTY☆PARTY） / TMSイベントポータル（旧エクシオ） / ホワイトキー / シャンクレールプラス / Peatix / ジモティー / Meetup
  - 検索中心から最寄りの都道府県を自動判定し、各サイトの該当エリア検索ページへ直接移動できます
- **条件の共有**: `?lat=…&lng=…&r=…&age=…&sex=…&cat=…&d=…&src=…&sort=…` の URL で中心・半径・年齢・性別・カテゴリ・日程・情報源・並び順を共有
- **来訪者カウンター**: フッターに来訪者数を表示（トリビアラボと同じ Abacus API を使い、1ブラウザにつき1日1回カウント）
- **地図**: Leaflet 1.9.4 + OpenStreetMap タイル

## 広告（トリビアラボと同じ仕組み）

- **HisatorNotebook の広告（ロゴ付き）を画面中央にポップアップ表示（30分に1回）**
  - 直近30分に広告を表示していなければ、ページを開いて約5秒後に表示。以降は表示した時刻から30分ごと（複数タブでも重複しないよう共有スケジュールで管理）
  - 地名・年齢を入力中は表示を待ち、入力欄から離れたときに表示。タブが非表示の間は待ち、戻ったときに表示
- **ヘッダー右端の「HisatorNotebook 広告」ボタン**からいつでも開ける（開いた時点を表示扱いにし、次の自動表示は30分後）
- **広告非表示（HisatorNotebook の利用者 ID）**: フッターの「広告非表示」に HisatorNotebook の利用者 ID (UID) を入力すると、`GET https://api.hisator-notebook.com/adfree?uid=…` に問い合わせ、**Pro 以上、または Free でもログイン済みのアカウント** なら広告を非表示。12時間ごとに再確認、確認できない状態が14日続くと広告表示に戻る
- `?previewAd=1` で広告をプレビュー表示
- 実装: `dist/license.js`（トリビアラボと同じモジュール。保存キーだけ `deai-radar.*` に変更）と `dist/app.js` の Dialogs セクション

## イベントデータの取得・自動更新

`scripts/fetch_events.py`（Python 3 標準ライブラリのみ・外部パッケージ不要）が上記9サイトの公開イベント情報（Schema.org JSON-LD・一覧HTMLの対象年齢表記など）から全国47都道府県の今後のイベントを収集・正規化し、`dist/data/events.json` を生成します。

```bash
python3 scripts/fetch_events.py --output dist/data/events.json
```

`.github/workflows/update-events.yml` により、**毎日 06:00 JST** に自動で最新のイベント情報を取得・コミットし、GitHub Pages へ反映します（GitHub Actions 画面から手動実行も可能）。

```json
{
  "sample": false,
  "updated": "2026-12-03T06:00:00+09:00",
  "sources": [
    { "id": "machicon", "name": "街コンジャパン", "url": "https://machicon.jp/", "count": 449 }
  ],
  "events": [
    {
      "id": "machicon-Xxh6G7",
      "source": "machicon",
      "sourceName": "街コンジャパン",
      "title": "渋谷街コン 〜同世代で乾杯〜",
      "category": "街コン",
      "start": "2026-12-12T18:00:00+09:00",
      "end": "2026-12-12T20:00:00+09:00",
      "area": "東京・渋谷",
      "venue": "渋谷区",
      "lat": 35.6595,
      "lng": 139.7005,
      "ageMin": 20,
      "ageMax": 35,
      "ageMaleMin": 22,
      "ageMaleMax": 35,
      "ageFemaleMin": 20,
      "ageFemaleMax": 32,
      "priceMale": 6900,
      "priceFemale": 2900,
      "capacity": null,
      "description": "主催：machicon JAPAN",
      "url": "https://machicon.jp/events/Xxh6G7/"
    }
  ]
}
```

## 公開

`main` に push すると `.github/workflows/deploy-pages.yml` が `dist/` を GitHub Pages にデプロイします（リポジトリの Settings → Pages → Source は「GitHub Actions」）。また `.github/workflows/update-events.yml` が毎日イベントデータを自動更新してデプロイします。

独自ドメインは `matching.hisator-notebook.com`（DNS: `PG-Darksan.github.io` への CNAME）。GitHub Actions でデプロイする場合、独自ドメインは `dist/CNAME` ではなく Settings → Pages → Custom domain の設定が使われます（`dist/CNAME` は控えとして同じ値を置いています）。

## ローカルで確認

```bash
cd dist
python3 -m http.server 8000
# http://localhost:8000/ を開く
```
