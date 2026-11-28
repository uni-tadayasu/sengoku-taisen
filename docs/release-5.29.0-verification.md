# v5.29.0 検証記録 — 皇族の自己即位・法皇の専用紋章

検証日: 2026-11-29（日本時間）
基準: main cfa75e4ed40c7e516d50c9f9e854e59d823c506d / v5.28.0

## 変更内容

- 京都御所へ正式加入している皇族が、天皇の空位時に本人の確認操作で即位できる。太政大臣の認証は不要。通常の御所所属と、本拠を保持した正式加入の両方に対応。
- 現在の所属任期・皇族資格・空位・アカウント状態を同じトランザクションで再検証。天皇は一人で、他の在位者を上書きしない。
- 即位後は既存の天皇権限と京都御所への本拠同期を使用。従来の後継者指名・太政大臣の認証・退位処理を維持。
- 確認画面、二重送信防止、端末内の受付記録、受付照会専用の復旧、明示再送を追加。過去の受付から現在の身分を巻き戻さない。
- 法皇の現在の在位に連動して「法皇 鳳凰蓮華の紋章」を付与。金の双鳳凰・白金蓮華・紫の宝輪・翡翠宝珠を組み合わせた静止SVG（5,502 bytes）。領主アイコンと領主名の間に表示。
- 紋章は公開プロフィール・チャット・ランキングの領主欄・共通フィールド・天下地図・書状・交易・通話などの共通表示に反映。BAN/追放、復位などで資格を失うと最新の表示に更新。

## サーバー検証

| ファイル | ケース | ローカルAPI呼出 |
| --- | ---: | ---: |
| server/test-court-accession.mjs | 15 | 283 |
| server/test-court.mjs | 9 | 174 |
| server/test-succession-approval.mjs | 27 | 816 |
| server/test-imperial-retirement.mjs | 17 | 404 |
| server/test-court-lineage.mjs | 11 | 331 |
| server/test-city-honors.mjs | 18 | 297 |

すべて成功。自己即位では二者競合、同一受付の競合、所属任期・資格・BANの途中変更、rollback、応答喪失、本拠保持メンバーの入廷と退避、歴代皇族の復位を検証。法皇紋章では自己即位による復位後に紋章が消え、過去の出家受付を照会しても復活しないことを検証した。新規DBマイグレーションなし。

D1: 自己即位の最大bind数62、関連朝廷テスト最大67、公開紋章の最大bind数87・compound SELECT最大5。本番アカウントや本番DBの書き換えは試験に使用していない。

## フロントエンド検証

- tests/test-imperial-accession-ui.cjs: 18件成功。
- tests/test-court-api.cjs: 53件成功。
- tests/test-court-ui.cjs: 67件成功。
- tests/test-court-membership-ui.cjs: 32件成功。
- tests/test-imperial-retirement-ui.cjs: 18件成功。
- tests/test-court-lineage-ui.cjs: 18件成功。
- tests/test-city-honors-ui.cjs: 16件成功。
- tests/test-avatar.cjs: 10グループ成功。

本番への通信を行わない隔離画面で、実際のcourt.js/サーバー応答形式に沿うfixture、avatar.js、紋章SVGを使用してブラウザを確認。自己即位の確認から成立表示と後継者指名欄への遷移、天皇在位時の操作不可を確認。1120px・768px・390pxの表示を点検し、狭幅の確認ボタンを縦に配置してラベルの不要な折り返しを修正した。

## ビルド・配信互換

npm run build / npm run check:build / npm run test:entry / tests/test-asset-budget.cjs / tests/test-minified-runtime.cjs 成功。

- 主要entry bundle: raw 4,097,967 bytes（上限4,130,000）、gzip 1,125,960 bytes（上限1,127,000）。
- sourceとminifiedの78 globals・62進行チェックポイントが一致。
- オフラインentry、fingerprint、地図、公開文書、検索キャッシュを検証。
- 自己即位の状態は通常の /court 応答に同梱し、新しいポーリング処理を増やさない。紋章は既存の画像キャッシュと遅延読み込みを使用し、アニメーションタイマーを追加しない。

公開状態は、この変更のPR・GitHub Actions・Sitesのデプロイ結果で確認する。

## 再開後の最終確認

2026-11-29に未公開差分を回収し、サーバーとUIを独立に再確認。自己即位15ケース・283 API呼出、公開紋章18ケース・297 API呼出、UI18件・通信53件・紋章16件を再実行して成功。APIとserver/package.jsonのバージョンを5.29.0に統一し、対応機能をhealth/configへ追加した。
