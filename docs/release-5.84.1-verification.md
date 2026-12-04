# Ver.5.84.1 — 鍋島家の佐賀城復旧と家紋の置換

2026-12-04。前版の専用アカウント設定を引き継ぎ、報告されたCPU落城への復旧と再発防止、新しい専用家紋への置換を行います。

## 落城の原因と改修

本番の領主継承記録では、立花山城から佐賀城へのCPU侵攻によって鍋島本人の領主席が空席になっていました。家名の変更で佐賀城の所有を失った事象ではありません。

共通エンジンでは、認証済みの鍋島本人が佐賀城を所有し、佐賀城を本拠としている場合に限り、佐賀城をCPU侵攻候補から除外します。判定には毎回の本人資格・現在の本拠・現在の所有を使い、保存内の家名や特典フラグだけでは有効になりません。対人戦、別の所領、移転先の戦闘ルールは変更しません。通常の時間経過・生産・守備兵増加を維持します。

## 今回の落城に対する一度限りの復旧

`0092_nabeshima_saga_recovery.sql` は復旧台帳のテーブル定義だけを追加します。データの復旧は、本人の通常の認証同期で `ensureNabeshimaSagaRecovery` が行います。

対象の固定アカウント、記録されたCPU敗戦、同じcampaignと周期、落城した保存、佐賀城の空席・居住・更新番号を照合します。他の領主の就任、転居、再開した別campaign、新たな継承、BAN・追放、権限や世界時計の更新と競合した場合は変更しません。公開された個別復旧APIは追加しません。

元の保存全文とrevisionを台帳へ退避し、保存・領主席・居住・CPU解決済み時刻を1回の原子的なD1 batchで更新します。同時に再読込しても台帳は1件だけです。古いrevisionの保存を送り直して復旧前へ戻すことも拒否します。

復旧時は佐賀城の所有と本拠、落城終了状態を回復します。資源・武将・育成・体力・装備・残存する本隊兵数・城の施設値を保持します。敗戦後の佐賀城守備兵はCPUの兵なので引き継がず、守備兵0から通常の運用に戻します。その後の正当な敗戦を何度も取り消す処理ではありません。

復旧台帳は本人に属する保存データとして、既存のプレイヤー完全削除の対象にも登録します。完全削除では復旧前の保存全文を含む台帳行を削除し、匿名ユーザーへの付け替えでは保持しません。他のプレイヤーの台帳と保存は維持します。

## 専用家紋の置換

旧 `assets/branding/nabeshima-crest.webp` を削除し、`assets/branding/nabeshima-crest-v2.webp` へ置換しました。金細工の花杏葉に朱の差し色を添え、丸い外枠をなくした新デザインです。透過付き128×128の静止WebPで、9,124 bytesです。

本人の `cityHonors` は専用家紋1件を返します。画面側でも古い応答に含まれる城主・都市紋章との重複を除き、領主アイコンと名前の間に1つ表示します。表示キーを `nabeshima:v2` に変え、既に旧家紋1件だけを表示しているDOMも新画像へ更新します。他プレイヤーの城主・都市紋章は保持します。

実際の `avatar.js` と `avatar.css` を使ったブラウザー確認では、通常表示とコンパクト表示の両方で家紋1個、旧バッジ0個を確認しました。

### 画像制作情報

OpenAI image generationで新規制作しました。既存画像の参照は使っていません。背景を透明に指定し、生成後は配信用の縮小・WebP変換のみを行いました。新しいWebPは旧画像より2,352 bytes小さくなっています。

生成指示:

```text
Use case: logo-brand. Asset type: a replacement premium clan badge for the Japanese Sengoku VS browser game, displayed between a player's avatar and name at 32–40 CSS pixels. Create ONE entirely new, luxurious Nabeshima clan 'hana-gyoyo' (flower apricot-leaf horse pendant) crest, not a sheet of variants. A strong symmetric pair of broad curling pendant leaves, their stems meeting at the lower center, with the small five-petal blossom between their upper shoulders: evoke the Nabeshima flower gyoyo, never the Tokugawa three hollyhock crest. Make the recognizable central silhouette large, bold and legible. Sculpted warm 24-karat gold, restrained dark gold recesses, polished raised edges and delicate botanical engraving on broad surfaces. A thin elegant interlaced gold contour follows the organic leaf silhouette, with a small deep crimson lacquer accent at the base. Front-facing and perfectly centered, artisanal Japanese metalwork with realistic relief. Very high quality, regal and refined. The result must have a truly transparent background and transparent negative spaces between the leaves. Do NOT place it on a disk, coin, shield, square plaque, scenery, paper or black background. No thick surrounding circular frame, no text, no letters, no numerals, no crown, no swords, no other clan symbols, no watermark, no glow or outer drop shadow. Square composition, whole badge fully inside frame with modest transparent padding, crisp silhouette and clean alpha; designed to remain beautiful when reduced to a tiny UI badge.
```

## 検証

- 鍋島エンジン: 8シナリオ。修正前に落城するseed1・9月境界を含みます。
- 本人識別・役職同期: 9シナリオ。
- 新家紋・旧DOMからの置換: 7検査。
- 既存都市紋章UI: 20検査。
- 専用プロフィールAPI: 6シナリオ。
- 今回の復旧API: 6シナリオ。通常の認証再読込、旧revision拒否、再実行、新たな領主・転居・campaign、BAN・追放、保存・領主席との競合、バッチ失敗のロールバック、同時再読込を確認しました。復旧後の共通時計への追付きと通常PUT保存も成功しています。
- プレイヤー完全削除API: 復旧台帳を削除対象へ登録し、BAN後の正規の完全削除で本人の保存全文が台帳ごと消え、別プレイヤーの台帳と保存が変わらないことを確認しました。
- 既存都市紋章API: 18シナリオ、297リクエスト。
- 既存対人戦: 189リクエスト。既存占領: 30チェック。領主・継承: 13シナリオ。
- ブラウザーで通常・コンパクト表示の新家紋1個、旧バッジ0個を確認。
- 公開ファイルの再生成一致、配信資産の容量上限、オフライン資産参照、Service Worker更新8検査を確認。

検証は分離したSQLite fixtureとローカル表示で行い、本番のプレイヤーデータを試験用に書き換えていません。ゲーム画面とサーバーのエンジンは同一のソースを配布します。
