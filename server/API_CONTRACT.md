## Ver.5.86.1 — 天下分け目の合戦の軍事力と残存耐久値

URLは従来の `GET /api/v1/tenka-battle` と `POST /api/v1/tenka-battle/start` を維持する。ここで変更するversionはURLではなく、応答内の `tenkaBattle.version:2` と新規大会の `event.scoringVersion:2` である。

ランキングの各領主と新規大会の各参加者は、既存の `totalTroops` に加えて `totalDurability` を持ち、`militaryPower = totalTroops + totalDurability` とする。いずれも安全な非負整数で、合計軍事力が1以上の領主を候補にする。兵数が0でも耐久値が正なら対象となる。順位は `militaryPower` の降順、同点は領主IDの昇順で、トップ10と上位4名の出場者を決定する。

`totalTroops` は従来と同じ本人所有の全保有兵数。`totalDurability` は現在領有する本拠・占領城と、完成して稼働中の支拠点の残存耐久値を合計する。本人の領有に属さない城、共有の京都御所、未完成・休止中の支拠点を含めない。採用する値は各拠点の `durability.current` 相当であり、最大耐久値や修復待ちの未回復分を加算しない。閲覧のために保存・修復・資源の消費・兵の移転を実行しない。

新規大会の戦力は `combatPower = 補正済み兵力 + totalDurability`。兵数0なら補正済み兵力を0とする。既存の士気・研究・武将・役職等の兵力補正は兵力部分だけに適用する。各試合の85〜115%の戦況と、同戦力の場合の上位シード勝利は従来どおり。大会の結果は実際の保存の兵数・資源・拠点耐久値を消費しない。

`rankingToken` は集計方式v2、大会更新番号、順位、領主ID・名前・本拠、兵数・耐久値・合計軍事力に対応する。耐久値や順位が変化した確認は `TENKA_RANKING_CHANGED` で再確認を求める。確定時には現行の保存revision・役職・外部配置等を再検証し、受付・結果・開府を同じD1 batchで確定する。旧方式で確認したトークンを、新方式の開催へ流用しない。

既存大会の記録は更新せず、`scoringVersion` がない大会は方式1（兵数のみ）として表示する。方式1では `militaryPower === totalTroops`、方式2では `militaryPower === totalTroops + totalDurability` を検証する。確定済みの旧受付の再送は元の大会結果を返し、新方式で再抽選しない。新フロントは `tenkaBattle.version` 1/2と旧新大会の両方を受け付ける。

5.86.1は互換フロントを先に公開し、その後にAPIを配備する。API切替時に旧フロントを開いたままの端末は更新する。追加DB移行はない。履歴の匿名化、運営陣の除外、優勝者の15日間の開府、2〜4位限定の御三家任命は従来の契約を維持する。

## 法皇の四悪行（5.85.0）

`GET /insei/evil` は認証済み本人の `incomingTaxes`、現在の法皇、実時間 `serverNow` と規則を返します。法皇本人には操作対象 `targets`、`outgoingTaxes`、実行履歴 `history` も返します。対象は `q` と `cursor` で検索・ページ送りできます。私有セーブや対象の所持品全体は公開しません。

`POST /insei/evil` は `action`（`curse`・`halve`・`tax`・`pay`）、UUID `requestId`、`deviceId`、`expectedRevision`、`confirmed:true` を受け取ります。攻撃命令には `targetPlayerId`・`successionId`、納付には本人宛ての `taxId` を指定します。攻撃は出家済みの現任法皇本人だけ、納付は請求先本人だけが実行できます。同一ID・同一要求は既存の `receipt` と同期状態を返し、別内容でのID再利用は409です。

呪詛の有効区間はサーバー検証済み `courtEstateProjection.cloisteredEffects` から計算します。10分間の区間が重なっても生産の反転を重複適用せず、維持費は通常どおり差し引き、備蓄は0を下限とします。徴税の請求額は請求時点の金銭・兵糧・木材・石材の各10％を切り捨てて固定し、納期限は実時間10分。期限内の納付は法皇へ移転できる量だけを消費し、受取上限を超える分を免除します。

未納処理は1請求につき1度だけです。占領保護のある本拠などを除いた所有城からランダムに選び、家臣がいれば既存の本拠継承、いなければ空席化を行います。抽選可能な城がない、法皇の在位が終了した、対象のcampaignが変わった場合は請求を取り消します。未処理の納税要求は対象1人につき1件です。軍勢半滅は発動時の保有兵合計を使い、残る合計兵数を `ceil(total / 2)` とします。既存の村正の計算は維持します。

自動書状は `mail_campaigns` へ効果と同時に記録し、「郵便」から受け取ります。仏罰徴税の書状から納税状況を開けます。書状送信・兵数減少・資源移転は受付台帳の確定条件に従い、再送時に重複しません。

## 鍋島家の佐賀城復旧・家紋の置換（5.84.1）

認証された本人が現在所有し、本拠としている佐賀城はCPU侵攻の候補から除外します。保存内の家名・特典フラグだけでは有効になりません。対人戦の認可・占領・継承にはこの保護を適用しません。

本人の公開 `cityHonors` は `id:"nabeshima"` の1件とします。取得した城や都市を削除する処理ではなく、名前横の家紋表示を専用画像へ統一する契約です。別のプレイヤーの城主・都市紋章は従来の配列を維持します。

移行0092は復旧台帳の定義だけを追加します。今回確認したCPU敗北に対する一度限りの復旧は本人の通常認証同期で行い、対象の固定アカウント・同一campaign・現在の空席と居住・記録されたCPU敗北を照合します。元の保存をバックアップし、台帳・保存・領主席を同じD1 batchで確定して古いrevisionの再送を拒否します。個別復旧用の公開APIは追加しません。

## 鍋島家の認証済み専用設定（5.84.0）

既存の対象アカウントを `server/nabeshima.js` の固定IDで識別します。`user.isNabeshima` と本人の `entitlements.nabeshima` を返し、クライアントは本人IDと両方の認証済み値を確認します。名前・城・保存内フラグは権限の根拠になりません。新しい操作APIは追加しません。

初回の認証同期で鍋島家・鍋島直茂U・総大将・既存佐賀城下町を正規化し、保存revisionとアカウント状態をガードして一度だけ永続化します。`nabeshimaProfileVersion:1` は初回配置の完了印です。元の資源・兵士・所領・育成・体力・装備を保持し、その後の編成と移転を毎回上書きしません。旧版からの保存では認証済みの最新状態から必要な専用所持と育成キャラクターを補完します。

公開プロフィールは `clan:"鍋島家"` と専用の総大将・家紋を表示します。出陣中の公開育成要約は通常の武士の `role:"samurai"` に `modelKind:"nabeshima"` を付け、私有装備一覧や管理権限を公開データへ追加しません。無関係なアカウントによる専用家名の新規設定は `PERSONAL_HOUSE_REQUIRED` で拒否します。

移行0091は本人・現名・佐賀城主・居住・未BANを確認して公開用の家名のみ変更します。運営権限や新しい城主の座を付与しません。ヘルス応答は `version:"5.84.0"`、`features.nabeshimaProfile:true` です。

## 江戸城の全資源一括受取（5.82.1）

`POST /api/v1/edo/contributions` は既存の個別受取に加え、`{requestId, deviceId, expectedRevision, campaignId, mode:"all"}` を受け付けます。一括モードでは `resource` と `amount` を指定しません。単品の `{resource, amount}` と既存の受付ハッシュは変更しません。

現在の江戸城領主・本拠・城の所有者・戦役・操作端末・保存revisionを確認し、保存済みの金銭・兵糧・木材・石材・勾玉から各1億までの不足分をサーバーで計算します。全資源と受付は同じD1バッチで確定します。全資源が上限なら `ASSET_LIMIT`（409）を返し、受取を追加しません。他プレイヤーの資源は変更しません。

成功応答は通常の同期snapshotと `receipt: {kind:"edo_contribution", requestId, mode:"all", amounts:{gold,rice,wood,stone,magatama}, balances:{gold,rice,wood,stone,magatama}, cap:100000000}`、`idempotent` です。`amounts` は実際の受取量で、既に上限だった資源は0です。`balances` は受取時の残高です。

同一受付の再送は元のreceiptと最新snapshotを返します。その後に消費した資源を再補充しません。画面は最新snapshotを採用し、受付の過去残高で現在値を上書きしません。未確定受付がある場合は同じ要求を先に解決し、個別受取と一括受取を混同しません。追加DB移行は不要です。

## 育成キャラクターの体力全回復（5.77.1）

`POST /api/v1/hero/heal` は認証済みプレイヤー本人の育成キャラクターを回復します。新規操作の本文は `{requestId, deviceId, expectedRevision}`。HP・回復量・兵糧費用をクライアントから指定することはできません。

不足HPをサーバーの保存状態と現在の役職から計算し、体力1につき兵糧1を消費します。HPと兵糧・受付番号・保存revisionは同じトランザクションで更新します。体力0・Lv.100でも使用可能です。満タン、兵糧不足、出陣中、未作成、操作権や保存番号の不一致は変更なしで返します。

成功応答は通常の同期snapshotと `healing: {requestId, hpBefore, hpAfter, recoveredHp, riceCost, idempotent}` です。同じ受付番号の再送は再課金せず、元の受付と最新のsnapshotを返します。受付の `hpAfter` は実行時の記録であり、後の村正使用などによって現在の体力とは異なることがあります。画面はsnapshotを採用し、過去の受付値でHPを上書きしません。

回復前に最新保存を確定し、操作番号を端末へ保存してから送信します。結果確認時は同じ操作番号を使い、確認前に古い保存を再送しません。正規回復で進む `hero.healingSequence` を保存・引き継ぎに保持し、古い世代からのアップロードは最新状態の取得を要求します。新たなテーブルやDB移行はありません。

# 戦国VS（SENGOKU VS）通信API

## 忍者の資源奪取・保存と結果確認（v5.60.7）

`POST /muromachi/action` の `action:"ninja"` は、対象プレイヤー・資源4種・現任期間・確認済み受付番号に加え、`deviceId` と非負整数 `expectedRevision` を指定します。実行者の操作権と保存番号を確かめ、保存済み資源の移動と受付記録を一つのDBトランザクションで確定します。対象の資源不足・受取上限・任命期間や保存の競合では資源を移しません。

対象側は資源4種・ログ・保存日時・保存番号のみ更新し、相手のオフライン進行、兵、施設、進軍、戦役、独立した拠点台帳を再計算しません。法皇の陰陽師と同じ差分更新方式です。操作の対象は従来どおりプレイヤー単位で、対象の拠点を選び直す必要はありません。

受理済みの同一 `requestId` は当時の受付と最新の本人snapshotを返し、資源を再移動しません。旧版で保存された更新番号のない保留命令も、既に受理済みなら同じ受付番号から回復できます。未受理で `deviceId` または `expectedRevision` が省略された命令は `MUROMACHI_NINJA_REVIEW_REQUIRED`（409）として、資源を移さずに対象・数量の再確認を求めます。確定後にsnapshotの返却などが失敗した場合は `MUROMACHI_NINJA_RESULT_PENDING`（503）を返し、端末は保留を保持します。結果確認時は未確認の古い資源を先に保存せず、同じ命令の受付を照会します。

儀式・抑制・支配の契約および法皇の陰陽師APIは変更しません。追加のDB移行はありません。

## BAN済みプレイヤーの完全削除・任命SQLの修正（v5.57.0）

`GET /admin/moderation/target` の `canDelete` は、現在BAN中で、操作する運営自身でも主運営でもない実在アカウントを、現在の `canAdminAll` を持つ主運営・サブサブ運営が確認した場合だけ `true` です。制限付きのサブ運営・スタッフ・一般領主には完全削除を許可しません。`deletionBlockedReason` は実行できない理由を返します。実行直前にも権限の任期・BAN版と対象のBAN版を検査します。

`POST /admin/moderation/delete` は対象ID・確認ID・受付番号・BAN更新番号と、任意の管理メモ `reason`（300文字以内）を受け取ります。確認IDは `confirmedPlayerId` または従来の `confirmPlayerId` のどちらでも指定できます。両方を送る場合は同じ値を指定してください。通信が不明な場合は同じ内容・同じ `requestId` を再送してください。

```json
{
  "targetPlayerId": "u_0123456789abcdef0123456789abcdef",
  "confirmedPlayerId": "u_0123456789abcdef0123456789abcdef",
  "requestId": "delete-confirmed-example",
  "expectedRevision": 1,
  "reason": "対象と削除範囲を確認済み"
}
```

成功応答は `{ok:true,deleted:true,idempotent,receipt,contentRevision,cleanupPendingObjects}` です。新しい `receipt` は `action:"delete"`, `requestId`, `actorPlayerId`, `targetPlayerId`, `deleted:true`, `deletedAt`, `retainedAnonymousHistory:true`, `deletedRows`, `reason` を含みます。旧受付の再送にも応答上 `deleted:true` を補完します。メモが空または省略された要求は従来と同じ照合ハッシュを使うため、確認IDの項目名が変わっても旧受付を再確認できます。同じ受付番号で内容やメモを変えると `REQUEST_ID_REUSED`、対象のBAN解除や更新が競合すると `MODERATION_CHANGED` を返します。削除済み対象への成立済み要求の再送は元の受付を返し、処理を重ねません。

元の `users` 行、認証情報・接続端末、個人の保存・進捗・資産・購入済み特典、本人の投稿・書状、役職・所属・領地を同じD1トランザクションで削除・解放します。古いトークンと処理中だった保存要求からの再作成は拒否します。外部の月額契約の解約や返金はこのAPIの操作に含まれません。

他者の交易返還、部隊の帰還、同盟共用資産と共有履歴は保全します。対象の役職を除去するまでBANを維持し、別の領主が任命された官職を一時的な復権で失わせません。共有の人物参照は削除ごとに別の認証不能な匿名参照へ置換し、通常の検索・一覧・認証から除外します。譲位受付の前帝・後継者IDと名前も対応する人物だけ匿名化し、別の領主の在位・上皇・法皇資格は維持します。他者の保存データや自由記述の本文を名前の一致だけで書き換えません。進軍中の相手軍など、既存の取消・返還照合に必要な不透明なIDはその台帳に残る場合があります。削除の監査・再送用記録にも元の公開IDと操作IDは保持します。

画像はDBの参照を原子的に除去した後にR2から削除します。R2が一時失敗した場合もHTTP 200を返し、`cleanupPendingObjects` が未完了件数を示します。残りの処理は `player_deletion_objects` に保持し、同じ成立済み要求の再送で再試行します。全管理権限を確認したBAN一覧の取得時にも、未処理の画像を少量ずつ再試行します。このため、実行したサブサブ運営の解任後も主運営の一覧取得で画像の削除を完了できます。画像処理の一時障害でBAN一覧の表示は失敗しません。画面は画像処理が完了するまで受付を端末に保持し、アカウント削除済みであることと画像処理待ちを区別して表示します。

移行 `0082_player_deletion.sql` は受付・画像削除待ち・トランザクション内の一時行印テーブルを追加します。上皇の定員トリガーは在位者・任期の変更時に適用し、後継者の匿名参照更新には適用しません。`GET /health` は必要な新テーブルを検査し、`features.permanentPlayerDeletion:true` と `features.playerDeletion:true` を返します。

`POST /admin/secondary-operator` の契約は変更しません。任命条件のSQLを重複して包んでいた箇所を整理し、D1の式の深さ制限内で、権限・任期・席数・保存版の同時検査と受付の原子性を維持しました。任命と解任、通信切断後の同じ受付による再確認を同じ制限下で検証します。

## 室町殿・サブサブ運営・上皇（v5.56.0）

`GET /admin/secondary-operator` は運営本人に単独の任命枠と現在の版を返します。`POST /admin/secondary-operator` は `{action:"appoint"|"dismiss",targetPlayerId,requestId,expectedRevision}` を受け取り、任命・解雇と受付記録を同時に確定します。運営本人だけが任免できます。任命された本人の非公開DTOは `isSecondaryOperator:true,canAdminAll:true` を返し、元の `isAdmin` は変更しません。保存データの値から権限を取得することはできません。

室町殿は `muromachi_dono`。上皇の専用拠点で、一般の入城・家臣参加・占領・支拠点建設の対象外です。8施設の成長と普請は `state.muromachiDevelopment` に保存し、従来の個人施設と分けて保全します。正一位は任命による位階として返し、実際の総合評価点数は維持します。上皇と法皇は各1席、合計2席を持ちます。

在任中の室町殿の上皇は、現在の任命行を根拠に `courtLineage.houseId:"kujo",houseName:"九条家",imperialHouseName:null,needsHouseSelection:false` を返します。既存の現任者と新任者に同じ規則を適用し、本人情報・公開プロフィール・朝廷の家柄状況・通常と室町殿の主従表示・交渉相手の家柄を統一します。元の `court_lineages` の家柄・宮家名・版・作成日時を更新せず、解任後は元の家柄・宮家の表示に戻ります。任命中は家柄選択と宮家創立を受け付けません。皇族資格、正式加入、任免・管理権限は従来の検査を維持し、九条家という表示から追加の権限は付与しません。追加のDB移行はありません。

朝廷の家柄状況 `lineage` は在任中だけ `houseFixed:true` を追加します。任命前に受理済みの家柄選択・宮家創立の再照会は、元の受付値を保持して `idempotent:true` と現在の九条家状況を返します。クライアントは照会した操作番号・種別・家柄・宮家名・受付版を照合し、再照会かつ固定九条の最新状況の場合だけ、過去の受付家柄と現在の表示家柄の相違を許容します。新規受付の家柄一致条件は維持します。解任後の状況には固定フラグを付けません。

任命報酬の武将は `special_gotoba_joko`（後鳥羽上皇）で、レアリティはU、統率・武勇・知略・政治は各100です。同期応答は `secondaryReward:{officerId:"special_gotoba_joko",name:"後鳥羽上皇",rank:"U",earned:boolean,earnedAt:number|null}` を返し、機能一覧は `secondaryReward:true` を返します。新任時は任命と同じトランザクションで所持を確定し、既存の現任者には再任命なしで保存読込時に補完します。正規の任命受付、現在の任命行、サーバー管理の個人戦役バックアップを獲得根拠として、旧セーブ取込後もUを1枚復旧し、解任後も所持を保持します。未獲得の取込、非Uの取得、ガチャ履歴への混入は `SECONDARY_REWARD_REQUIRED`（409）で拒否し、非Uの形式不整合は先行する `INVALID_OFFICERS`（400）の対象にもなります。通常のガチャには追加せず、追加のDB移行もありません。

`GET /muromachi` は現在の任命期間 `termId`、儀式・抑制令の状態、支配下の領主、検索対象、8施設、直近の受付記録を返します。`POST /muromachi/action` の基本入力は `{action,requestId,termId,confirmed:true}` です。

| action | 追加入力 | 効果 |
| --- | --- | --- |
| `ritual` | なし | 室町殿の生産のみ1.5倍、実時間10分 |
| `suppress` | なし | 発動時の他の武士の生産を半減、実時間10分 |
| `subjugate` | `targetPlayerId` | 京都御所・公家・皇族・任命官職などの朝廷関係者を支配下にする |
| `ninja` | `targetPlayerId`, `amounts:{gold,rice,wood,stone}`, `deviceId`, `expectedRevision` | 指定量の資源を対象から本人へ一括移転 |

忍者の新規実行は `deviceId` と `expectedRevision` が必須です。他の命令の `deviceId` は同期応答を求める場合に指定できます。同じ命令の再送は同じ受付記録を返し、同じ番号で内容を変えた要求は拒否します。任命期間、保存の版、現在の対象資格と資源量を確定時にも照合します。効果中の重複発動は拒否し、10分経過後は繰り返し発動できます。

経済効果はサーバーが発行する `courtEstateProjection.muromachiEffects` に履歴付きで投影します。各区間は `kind,startedAt,expiresAt,startElapsedMs,endElapsedMs,multiplier` を持ち、開始・終了で時間を分割して生産を計算します。実時間と共通時計の変更・停止を対応付け、留守中の生産にも正しい区間だけを適用します。クライアントが保存へ追加した効果は採用しません。

公開の本人表示は `cityHonors` の `retired_emperor` を利用し、領主アイコンと名前の間に専用紋章を表示します。対人出陣のDTOは公家軍の `unitType:"kuge",unitName:"公家",attackMultiplier:2` を返します。管理権限を公開人物DTOへ追加しません。DB移行は `0081_muromachi_secondary_operator.sql` です。

## マップ上の全軍の一括帰還（v5.53.0）

`GET /branches` は従来の `troopRecall` に加え、`mapTroopRecall` を返します。`mapTroopRecall` は本拠、通常兵・特殊派遣兵の人数、帰還後の本隊、帰還先付きの `sources`、実行可否と理由、64桁のSHA-256確認キー `confirmationKey` を含みます。キーは本人・戦役・本拠・部隊内訳・兵数・各台帳の更新状態に結び付き、クライアントから兵数を指定できません。

`POST /branches/recall-all-map-troops` の入力は `{requestId, deviceId, expectedRevision, campaignId, sequence, homeCastleId, confirmationKey}` です。共通の端末・保存・戦役・支拠点sequenceの検査に加え、プレビューで確認した帰還内容を照合します。同じ受付番号の再送は成立済みの結果を返します。確認後に部隊が変わった場合は `MAP_TROOP_RECALL_CHANGED` を返し、画面での内容更新を求めます。

対象は自領の城・支拠点の駐留兵、失領後の帰還待機兵、本人の進軍、空城の本人駐留、同盟へ預けた本人兵、および忍者・足軽・公家の駐留・往復中の派遣です。通常兵は本拠の `state.troops`、特殊兵は派遣元の `covert.reserves` へ戻ります。連合軍の進軍マーカー自体から兵は加算せず、本人の同盟預託行だけを加算します。進軍中の集結から本人兵を引き揚げると、固定済み名簿の照合によりその集結が中止される場合があります。他の参加者には既存の帰還処理を適用します。

指令1回・資材0・即時帰還です。中止する進軍・派遣の出陣時費用を返さず、戦果・勝利報酬を作りません。全員分の保有枠を検査してから、配置元の減算、帰還先加算、進軍・派遣の取消記録、同盟・空城台帳、個人保存、指令、移動sequence、受付記録を同じD1 batchで確定します。各台帳の一致条件はJSONにまとめ、部隊数に比例してSQLのバインド数・AND式の深さを増やしません。

京都御所の共同守備兵、共有天下統一の同盟共用兵、野良兵、他の領主の兵は対象外です。新規DB移行はありません。従来の `recall-all-troops` は自領の駐留兵だけを対象とする互換動作を維持します。`/health` の `features.bulkMapTroopRecall:true` が新しい操作の対応を示します。

## 計算処理の軽量化（v5.52.0）

評価・収支・施設費用のエンジン読み取りを軽量化しました。APIの要求・応答・保存形式・ゲームルールは同じです。追加DB移行はありません。

## 全領土の兵の本拠一括撤収（v5.51.0）

`GET /branches` の `troopRecall` は現在の本拠・対象拠点・合計兵数・保有枠・実行可否を返します。`POST /branches/recall-all-troops` は標準の `requestId`, `deviceId`, `expectedRevision`, `campaignId`, `sequence` と、確認画面で確認した `homeCastleId` と `troopRecall.confirmationKey` を必須とします。所有中の城（本拠の守備兵を含む）と支拠点・帰還待機中の支拠点の駐留兵を、本拠に属する `state.troops` へまとめます。

指令1回・資材0・即時の操作です。共同守備兵・進軍中の兵・空城の配置兵・足軽や公家の派遣は移動しません。進軍中の帰還予約を含む保有上限に全員が収まる場合だけ、源泉の兵数・本隊・指令・移動sequence・保存revisionを原子的に更新します。上限超過、対象なし、本拠変更、操作端末・戦役・役職・revisionの変更では兵を移動しません。

既存の支拠点操作台帳を使用し、保存上のactionは `transfer-troops` に分類します。要求のハッシュには `recall-all-troops` と確認済み本拠・兵配置の確認キーを含め、個別移動との混同を防ぎます。確認キーは本拠・本隊兵数・全撤収元のIDと兵数・移動sequenceに結び付き、確認から確定までに配置が変われば `TROOP_RECALL_CHANGED` として再確認を求めます。同じ受付の再送は元の確定結果を返します。追加DB移行は不要です。`features.bulkTroopRecall:true` が対応を示します。

## 復興保護の撤廃（API v5.44.1）

短時間の連続攻撃による復興保護は発動しません。過去に保存された `pvp_protection.recovery_until` が未来の値でも、対象一覧、対人出陣、到着時の合戦、部隊の反撃を制限しません。攻撃件数の集計と復興保護期限の更新は行いません。

`GET /protection` および共通フィールドの保護情報は、互換性のため `recoveryActive:false` と `recoveryUntil:0` を返します。規則は `recoveryEnabled:false`、`repeatedWindowMinutes:0`、`repeatedHits:0`、`recoveryMinutes:0` です。`protectionUntil` は初心者保護の期限のみを反映します。既存のDBカラムと応答キーは保持し、新しいDB移行はありません。

登録後24時間の初心者保護とその明示解除、同盟・同城の制限、共通時間60秒の戦後保護と出陣の再準備、その他の出陣・占領条件は継続します。

## 公家・皇族による所領・統一地域の占領（v5.42.0）

`GET /field` の各対象の `battleMode` と `capturable` は、閲覧者の現在の身分を確認して返します。公家・皇族・天皇・上皇・法皇の資格を持つ領主は、明示的に選択した他プレイヤーの本拠以外の通常領地で `battleMode:"capture"`, `capturable:true` を受け取り、既存の `POST /field/attack` から占領戦へ出陣できます。任命官職だけでは資格を付与しません。通常の武家による従来の襲撃・大都市占領は維持します。

この占領資格は統一地域の本拠以外の領地にも適用されます。対象が `regionProtected:true` でも、資格のある閲覧者には `battleMode:"capture"`, `capturable:true` を返します。通常の武家・任命官職だけを持つ武家には、統一地域を `reward`・占領不可として返します。江戸城・京都御所・鹿児島城・仙洞御所と役職や地域統一で保護される本拠は、追加の占領対象になりません。本拠対象の `homeOwnershipProtected` は、敗北しても現在の領主を維持する場合に `true` となります。

新しい所領占領が成立した戦報は `capture.kind:"territory"` と対象城・防衛側本拠の確定情報を返します。両者の本拠を変えずに城の所有を移し、既存の駐屯兵・資源戦利品・再送台帳を利用します。出陣時の占領資格と到着時の身分・本拠・地域保護を照合し、途中で身分を得た襲撃が確認なしに占領戦へ変わることを防ぎます。資格喪失時は権限のない占領を成立させません。確定時の資格と保存番号はSQLでも検証します。

統一地域の城を失った側は、`cycle.protectedRegions` の統一履歴を維持し、失った城だけを `cycle.releasedCastles` に記録して占領保護・周回継承から除外します。個人の退任時復元記録にも同じ失地を反映し、保存・同期・周回・退任による自動復活を防ぎます。残りの城の保護は続き、正規の再攻略で取得した城だけを除外記録から外します。

`features.nobleTerritoryCapture:true` が所領占領、`features.nobleUnifiedRegionCapture:true` と `rules.nobleUnifiedRegionCapture:true` が統一地域への対応を示します。画面は後者とサーバーの明示的な占領可否を確認して案内し、旧APIや機能情報が欠ける場合に称号から占領を推定しません。新しいDB移行は不要です。

## 法皇・上皇の主従交渉（v5.40.0）

既存の主従交渉を、現在の法皇・上皇からの提案にも使用します。家柄登録済みの公家・皇族に対する既存の提案資格を維持し、家柄が未登録の現任退位者も認証済みの身分で利用できます。クライアントが送った称号・本拠・家柄だけでは資格を付与しません。

- `GET /court/negotiations?box=active|history&limit=20` は当事者の交渉一覧、`canPropose`、対価の規則と次ページカーソルを返します。
- `GET /court/negotiations/recipient?playerId=...` は提案する本人と相手の現在の資格を照合します。対象は既存条件を満たす独立した他拠点の領主です。利用停止・追放手続中、ほかの主君に仕えるプレイヤー、居城の家臣、御所等の専用拠点・所属は従来の条件に従います。
- `POST /court/negotiations` は `{requestId,confirmed:true,targetPlayerId,offer:{gold,rice,wood,stone}}`。各資源は整数0〜1,000,000、少なくとも一種類を正数とします。提案中の資源は移動しません。
- `POST /court/negotiations/:id/counter` は `{requestId,confirmed:true,proposalRevision,offer}`。`accept`・`reject`・`cancel` は `{requestId,confirmed:true,proposalRevision}` を使い、`accept` では `deviceId` と保存番号の `expectedRevision` も必須です。最新の条件を受け取った当事者だけが承諾・再提案・辞退でき、最新条件の提示者だけが取り消せます。
- 各POSTの `?receipt=1` は同じ操作番号による成立済み結果の照会です。記録がなければ操作せず `COURT_NEGOTIATION_RECEIPT_PENDING` を返します。

承諾は主君から相手への対価の全額移動、双方の保存番号、主従関係と通知を同じトランザクションで確定します。資格・所属・最新の交渉条件・双方の保存と資源・操作端末・共通時計を確定時に再検証し、不足・上限超過・競合時は成立させません。同一受付の再送は既存の結果を返し、二重支払いしません。

成立後は双方の本拠・育成を維持し、公開プロフィールや既存の所有者表示で主君と支配下の領主を投影します。家柄未登録の法皇・上皇も主君名を表示し、交渉金額・非公開の権限・保存内容を公開しません。院政の資格を追加の管理権限として相手へ与えることはありません。

`0078_insei_negotiations` は主従関係の最終成立条件を更新します。既存の交渉履歴・資産・関係は移行時に変更しません。Workerとjournalを同時配備し、`/health` の `version:"5.40.0"`・`features.inseiNegotiations:true` を確認します。

## 自由記述の院政AI・天下令（v5.34.0）

院政AIの新しい画面は自由記述です。現在の上皇・法皇が1〜4,000文字の文章を入力し、1文字につき院威1を使って要約します。サーバーが解釈した要約と変更前後の効果を確認してから全領主の全拠点へ施行します。旧v1の定型案APIは互換用途で維持しますが、新画面で目標・3案・分野の選択は求めません。

`POST /insei/rules/interpret` は次の項目だけを受け付けます。

```js
{
  contractVersion: 1, text, requestId, governanceRevision,
  successionId, confirmed: true
}
```

改行をLFへ統一して前後をtrimした原文のUnicode code point数を計算し、内部の空白・改行も数えます。院威の残量と費用は使用前に画面へ表示します。現在の院政保持者・任期・アカウント資格、院政revision、要約の基準となる天下令revisionを検証し、院威の減算・院政revision更新・本人だけの要約受付記録を一つのD1 batchで確定します。個人保存のflush・writer leaseは不要で、金銭等の資産や天下令自体は変更しません。

空欄・文字数超過・入力不正・院威不足・権限失効・確定時の競合では消費しません。正常に返る要約は、未対応内容や「現在と変更なし」を含む場合も院威を消費します。返却する `interpretation` は次の形です。

```js
{
  version: 1, text, summary, changes, effects, effectLabels,
  unresolved, canApply, reason, quoteToken,
  expectedRulesRevision, successionId, holder, planId,
  interpretationRequestId
}
```

成功応答は `{ok:true,interpretation,interpretationReceipt,insei,idempotent}` です。`insei` は支払後の最新DTOで、現在の院威・院政Lv・院政revisionと各操作の見積を更新します。`interpretationReceipt` は `{id,kind:'world-rule-interpretation',textLength,authorityCost,authorityBefore,authorityAfter,governanceRevision,at,successionId}`。同じ受付番号と同じ確認内容の再送は、再解釈や再減算をせず、保存済みの要約・元の支払記録と現在の院政DTOを返します。内容を変えた受付番号の使い回しは拒否します。

`effects` は `{production:{gold,rice,wood,stone},constructionCostPercent,researchCostPercent,recruitCostPercent}` です。生産4項目と費用3項目を独立して扱い、割合は通常値に対する整数の増減率です。`100` は通常の2倍、`-50` は半分、`-100` はゼロです。範囲は各項目−100〜10,000％です。例えば「金銭の生産を2倍、研究費を無料、募兵費を半分にする」は金銭生産+100％・研究費−100％・募兵費−50％となります。未指定の項目は現在の天下令を引き継ぎ、「天下令を解除する」等の全解除の文章では全項目を通常値へ戻します。勾玉の時間生産は新設しません。

文章も通常値を基準に設定します。「現在の」「現在から」「現在比」と明記した場合は現在の倍率を基準に計算してから通常比の効果へ変換します。金銭がすでに通常比+50％の場合、「金銭生産を50%増やす」は+50％のまま、「現在の金銭生産を50%増やす」は+125％（通常の2.25倍）です。適用前の比較表は常に通常比の値を示します。

解釈できない指定、曖昧な数値、競合する指定は `unresolved` に返し、`canApply:false`・`quoteToken:null`・`planId:null` とします。対応部分だけの自動施行はしません。現行と同じ効果の文章も施行不要とします。入力はルールとして検証し、実行コードに変換しません。外部モデルへの送信はありません。

要約確認後の `POST /insei/rules/adopt` は次の項目だけを受け付けます。

```js
{
  contractVersion: 2, text, interpretationRequestId, quoteToken, expectedRulesRevision,
  successionId, confirmed: true, requestId, deviceId, expectedRevision
}
```

本人の支払済み要約記録を `interpretationRequestId` で参照し、確認した原文・要約・効果を使います。本人・退位記録・身分・天下令revision・原文・要約・効果・変更内容に結び付いたトークンを照合し、見積ハッシュの自作や他人の要約IDだけでは採用できません。効果や要約をクライアントから指定することもできません。確定時にもアカウント、院政保持者、操作端末、保存revision、世界時計と天下令revisionを検証し、受付・ルール定義・世界状態・施行履歴を一つのD1 batchで記録します。支払済みの要約を施行する際には院威を追加消費しません。

支払後に別の天下令が採用された場合、支払済みの要約は元の結果として復元できますが、古い天下令revisionからの採用は `INSEI_RULES_CHANGED` です。画面で最新のルールを確認して文章を要約し直します。原文編集や基準の変更による新しい要約は、新しい利用として文字数分の院威を使います。

成功応答は完全な同期snapshotに `worldRules,receipt,idempotent` を加えます。本人のv2 receiptは旧天下令receiptの項目に `contractVersion:2,text,summary,effects,changes` を加えた形です。同じ受付番号と同じ確認内容の再送は元のreceiptを返し、重複施行しません。原文と原文を含む変更根拠は本人の確認・受付記録に限り、公開 `current`・`history` では除きます。公開情報は検証済みの要約と効果です。

`GET /insei/rules` の `worldRules.version:1` は読み取り互換のため維持し、`freeText:{version:1,maxLength:4000,authorityPerCharacter:1,counting:'unicode-code-points'}` を追加します。自由記述の `current.id` は `custom_` にSHA-256値を結合したID、`rules` の各値は `custom` です。`current` とv2履歴には `summary` と独立した研究費を含む `effects` を返します。

自由記述の施行区間を含む同期projectionは `courtEstateProjection.worldRules.version:2` とし、全pointの効果に `researchCostPercent` を含めます。旧定型案の研究費は従来の普請費補正を引き継ぎます。v1だけの区間は引き続きv1として返せます。v2のprojectionに対する同期PUTは `worldRulesVersion:2` を要求し、古いクライアントによる効果の消失は `409 INSEI_RULES_REFRESH_REQUIRED` で防ぎます。

効果の施行時刻は確認済みの共通時計区間より後へ進めます。生産は境界を分割して計算し、支払い済みの工事・研究・募兵に新しい費用を遡及しません。無料指定は対象の資源費をゼロにしますが、育成条件・必要時間・兵の上限等は既存のままです。主なエラーは既存の院政エラーに加え `409 INSEI_RULES_UNRESOLVED` です。追加移行 `0072_insei_free_text_rules` は `insei_world_rule_plans` と `insei_interpretation_requests` を追加し、既存の保存やv1施行履歴を変更しません。

## 法皇・室町殿の上皇の全国徴税（v5.59.0）

`GET /insei/tax?ratePercent=10&resource=all` は、現在の法皇本人または現任サブサブ運営として任命された室町殿の上皇本人に徴税の見積と最近30件の徴税履歴を返します。税率は整数1〜100、資産は `all|gold|rice|wood|stone|magatama` です。省略時は10％・全資産を使い、未知・重複クエリを拒否します。室町殿の任命を持たない退位上皇・元任命者を含むほかの領主には `available:false` と理由だけを返し、対象の集計・本人資産・履歴・見積トークンを公開しません。上皇への徴税権限の追加は、ほかの院政APIの利用権限を変更しません。

応答は `{ok:true,tax:{version:1,available,canCollect,reason,holder,serverNow,ratePercent,resource,targetCount,chargedCount,totals,resources,capacity,quoteToken,history}}` です。`holder` は院政の保持者DTOと同形で、室町殿の上皇の場合は `kind:'retired-emperor'`・`title:'上皇'`・`successionId:secondary_operator_state.term_id` です。同時在位の法皇と上皇は、それぞれ本人の資格と履歴を使います。`totals`・`resources`・`capacity` は5資産すべての整数を持ちます。`targetCount` は本人以外の有効な保存を持つ領主数、`chargedCount` は選択した税率で1以上を納める領主数です。対象にオンライン状態・役職・拠点による除外を設けず、運営・副運営・法皇・室町殿の上皇も、徴税者本人でなければ対象です。未保存・無効な保存・BAN中・追放手続中のアカウントは対象外です。個人別の納税額や他人の保存内容は返しません。

画面の合計は見込額です。確認は「指定した税率を実行時の保存済み資産へ適用すること」に対して行い、対象者の通常の自動保存で確認自体を無効にしません。`quoteToken` は徴税者本人・退位記録または室町殿の任期・税率・資産の選択と契約に結び付けます。POSTは最新の資産から再計算し、領主・資産ごとに `floor(資産 × 税率 / 100)` を徴収します。今回の徴収額の全額が受取人の各所持上限1億へ収まらない場合は、全員の資産を保持して `INSEI_TAX_CAP` を返します。

`POST /insei/tax` は次の項目だけを受け付けます。

```json
{
  "contractVersion": 1,
  "ratePercent": 10,
  "resource": "all",
  "quoteToken": "<GETで返された64桁の見積トークン>",
  "successionId": "<現在の退位記録または室町殿の任期>",
  "requestId": "<徴税ごとに一意な受付番号>",
  "deviceId": "<操作端末>",
  "expectedRevision": 1,
  "confirmed": true
}
```

法皇の場合は従来の現任法皇・退位記録、室町殿の場合は現任者のuser ID・term ID・任命revisionを検証します。両者ともアカウント資格、writer端末とlease、本人の保存revision、共通時計を照合します。POSTで計算した対象者全員の集合・保存revision・資産を確定時にも検証し、途中変更では資産を移動しません。受付記録、受取人の加算、各納税者の同額減算と保存revisionをD1の単一batchで確定します。対象セーブの兵・武将・育成・経過時間・収入の端数は保持します。納税記録は本人のゲーム履歴へ徴税者の称号（法皇または上皇）とともに追加します。公開実績は法皇なら仙洞御所、上皇なら室町殿からの実施として記録します。対象者が古い保存をアップロードすると、既存の同期競合処理でサーバーの確定済み資産を再取得します。

成功応答は通常の同期snapshotに `tax`・`receipt`・`idempotent` を加えた形です。`receipt` は `{contractVersion:1,id,kind:'tax',name:'全国徴税',ratePercent,resource,targetCount,chargedCount,totals,at,successionId}` で、実際の徴収額を示します。同じ `requestId` と同じ内容の再送は記録済みの結果を返し、追加徴税しません。受付番号の使い回しで内容を変えると `REQUEST_ID_REUSED` です。新しい確認と受付番号による繰り返し実行に、日次・累計回数・徴税固有の待ち時間はありません。

受付済み結果の照会はwriterの検証より先に行うため、通常のアカウント利用資格が保たれていれば、解任後や別端末からも同じ確認内容の再送で元のreceiptを回復できます。返されるsnapshotは現在の保存です。クライアントは確認時の保存revisionも保持し、結果未確認のまま戦役が変わった場合はその旧revisionで再送します。成立済みならreceiptだけを再取得し、未成立ならrevision不一致で拒否するため、以前の確認を新しい戦役へ自動で適用しません。

受付済みの徴税についてsnapshotの構築や最後の権限検証に失敗した場合は、`503 INSEI_TAX_RESULT_PENDING` を返します。クライアントは未成立として扱わず、元のrequest IDと確認内容を維持して結果を再確認します。権限変更で古くなった非公開情報はエラー応答へ含めません。

主なエラーは `403 INSEI_TAX_HOLDER_REQUIRED`、`409 INSEI_TAX_CHANGED`、`409 INSEI_TAX_QUOTE_CHANGED`、`409 INSEI_TAX_CAP`、`409 INSEI_TAX_EMPTY` と、既存の同期・入力エラーです。既存移行 `0071_insei_taxation` の独立した `insei_tax_requests` と履歴indexを共用し、v5.59.0の権限追加に新しいmigrationはありません。既存院政の受付・履歴契約は変更せず、配備自体による徴税もありません。対象者に人数の固定上限は設けません。対象全件の保存情報を同時に検証するため、D1実環境のデータサイズ・処理時間の上限を超える規模での成功は保証しません。処理を分割して一部の領主だけを徴税することはありません。

## 仙洞御所の施設と御触書（v5.34.0）

仙洞御所の12施設は、`sentoDevelopment.buildings`・予約された普請の `targetLevel` ともに正のsafe integerとして保存し、ゲーム上の強化上限を設けません。資源・指令・工事時間・連続する目標レベル・利用資格は引き続き検証します。天守の高レベルに応じた指令・普請枠を許容し、`sento_gosho` の城壁も高レベルのまま保存します。通常の城壁と通常施設の上限は32、仙洞御所の城郭上限は128です。

`GET /achievements` に仙洞御所の施設・城郭の完成と、成立した政務・施策の施行と終了・院宣・事業・徴税・天下令の施行を追加します。既存の御触書応答形式を維持し、受付番号などで重複を防ぎます。要約のみの利用・採用前の案・入力原文・納税者ごとの個別資産は公開しません。

## 定型案APIの互換契約（v5.33.0）

以下は旧画面用の定型案APIです。v5.34.0の自由記述画面は上記の `/interpret` とv2採用を使用します。旧定型案と当時の施行履歴の効果は引き続き保持します。

`GET /insei/rules?goal=balanced|livelihood|development|readiness` は、全領主の全拠点へ適用する天下令を返します。goal省略時はbalancedです。認証済みの一般領主も現行ルール・提案理由・公開履歴を閲覧でき、採用できるのは現在の上皇・法皇本人だけです。採用には資源費用や日次回数制限がありません。施行済みの天下令は、現職の交代後も次の変更まで継続します。

院政AIは、保存済み資源の不足割合・育成状況と選んだ目標に基づき、次の36通りの組み合わせを数値で比較するゲーム内の状況評価機能です。上位3案と理由を返します。外部モデルへの送信や自由文からのルール生成は行いません。応答には個別領主の資源・保存内容を含めず、個人を指定する入力もありません。

| 分野 | 選択肢 | 全拠点への効果 |
| --- | --- | --- |
| 生産方針 economy | balanced / harvest / commerce / materials | 全資源+10% / 兵糧+30%・金銭−10% / 金銭+30%・兵糧−10% / 木材+30%・石材+20%・金銭−5% |
| 普請・研究 works | standard / rebuild / industry | 通常 / 費用−20%・金銭生産−10% / 木材・石材生産+25%・費用+10% |
| 募兵 military | regular / volunteers / demobilize | 通常 / 費用−15%・金銭生産−5% / 兵糧生産+20%・費用+10% |

planIdは3分野のIDをアンダースコアで結びます。`neutral` を採用すると天下令の補正をすべて解除するため、カタログは36案と解除の計37件です。生産増減率は分野間で加算してから一度適用し、普請・研究費と募兵費は各係数で補正します。例えば `harvest_rebuild_volunteers` は兵糧生産+30%、金銭生産−25%、普請・研究費−20%、募兵費−15%です。一般城、特別拠点、共同御所、支拠点の対応する生産・費用へ適用し、工期は変えません。

応答は `{ok:true,worldRules:{version:1,available,reason,holder,revision,serverNow,goal,scope:'all-bases',scopeLabel,analysis,goals,categories,current,plans,proposals,history}}` です。holderの形は院政v2と同じです。

- `analysis` は `baseCount,observedPlayers,observedBases,foodShortagePercent,materialShortagePercent,goldShortagePercent,developmentPercent,summary`。割合は0～100で、個別の資産やIDの一覧を返しません。
- `goals` は `{id,name,description}`、`categories` は `{id,name,options:[{id,name,description}]}`。
- `current` は `id,name,rules:{economy,works,military},effects,effectLabels,revision,effectiveElapsedMs,adoptedAt,actorName,actorTitle`。
- `effects` は `{production:{gold,rice,wood,stone},constructionCostPercent,recruitCostPercent}`。値は増減率のパーセントで、`-20` は20%の低下です。
- `plans` は `{id,name,rules,effects,effectLabels,token,canAdopt,reason}`。本人以外へは空tokenとcanAdopt:falseを返します。現在と同じ案は採用できません。
- `proposals` は `{planId,score,reasons:[string]}` の上位3件、`history` は公開の確定receiptを新しいrevisionから最大20件返します。

`POST /insei/rules/adopt` は次の項目だけを受け付けます。

```js
{
  contractVersion: 1, planId, quoteToken, expectedRulesRevision,
  successionId, confirmed: true, requestId, deviceId, expectedRevision
}
```

任意の効果・割合・対象ユーザー・資源を指定できません。quoteTokenは本人・退位記録・天下令revision・サーバー定義の案と効果に束縛されます。採用時に現在の退位記録と種別、BAN・追放、操作端末と保存revision、天下令revision、共通時計revisionを同じD1トランザクションで検証し、世界状態・履歴・receiptを一度だけ確定します。成功応答は完全な同期スナップショットに `worldRules,receipt,idempotent` を加えます。

receiptは `{id,kind:'world-rule',actorId,successionId,planId,name,revision,effectiveElapsedMs,at,actorName,actorTitle,effectLabels}` です。同じrequestIdと同じ意味的内容の再試行は元のreceiptを返し、端末や保存番号の更新による復旧も許可します。役職失効後の復旧は既存receiptの再取得だけで、再施行や資格の復元は行いません。異なる内容へのrequestId再利用は `409 REQUEST_ID_REUSED` です。

全拠点への伝達は、サーバーが確認した `courtEstateProjection.worldRules:{version:1,revision,points}` を使います。各pointは `{revision,effectiveElapsedMs,planId,effects}`。保存データ内の同名項目や役職フラグは権限や天下令の根拠にしません。通常の領主に付けるprojectionの `accessWindows` は空配列で、京都御所の所属資格を付与しません。同期PUTは適用済みの天下令がある場合に `worldRulesVersion:1` と最新の `courtEstateProof` を必要とします。

新しい天下令の開始時刻は、初回を含めて全確認済みの共通時計区間より後へ単調に進めます。並行する読取がより先の時刻を確認した場合も、その区間へ新しい補正を遡及しません。生産は施行境界で区切って計算し、過去の収入や支払済みの普請・研究を変更しません。長い履歴は最大513点ずつのprojectionと `hasMore` で順に追いつきます。天下令revisionを京都御所・保存・院政の書込条件へ組み込み、処理中の変更による古い計算の確定を防ぎます。

主なエラーは `403 INSEI_HOLDER_REQUIRED`、`409 INSEI_RULES_CHANGED`、`409 INSEI_RULES_QUOTE_CHANGED`、`409 INSEI_RULES_SELECTED`、`400 INVALID_INPUT` です。旧同期クライアントは `409 INSEI_RULES_REFRESH_REQUIRED`、古いprojectionは `409 COURT_ESTATE_REFRESH_REQUIRED` で最新版への読込みを要求します。移行 `0070_insei_world_rules` は世界状態・不変の施行履歴・操作receiptの3表を追加し、既存の個人保存や院政育成記録を移動しません。

## 院政の継続的な発展（v5.33.0）

`GET /insei` は `insei.version:2` を返します。現在の認証済み上皇・法皇は、8施策・12政務・12院宣・6恒久事業を最初から利用できます。日次回数、日付切替による期限、院威1,500での行動停止はありません。施策は複数を同時に施行でき、施行には金銭500、停止には費用も報酬もありません。施行中の施策1件ごとに、政務・院宣・事業投資1回あたり金銭100の運営費が加わります。各行動には資源費用があり、返礼は同じ行動で支払った各資源の80%以下です。

`GET /insei?quantity=N` は整数1～100の一括見積を返します。省略時は1です。政務・事業の見積数量にNを使い、施策と院宣は常に1です。ほかのクエリ、範囲外や重複したquantityは拒否します。1取引では開始時点の単価・施策・事業効果を固定して数量倍し、全額を事前に所持していることを確認します。事業の進捗と段階は取引の最後にまとめて更新され、その効果は次の取引から反映されます。事業の待ち時間やゲーム上の段階上限はありません。院威と事業の計算は安全な整数の範囲を検証します。

応答は `available,reason,holder,serverNow,calendar,revision,quantity,resources,authority,activePolicies,stats,policies,duties,decrees,projects,history,proclamations` を持ちます。`authority` は `points,level,name,levelStart,nextLevelAt,totalLevels:null,cap:null`。`calendar` の日本時間5時切替は履歴の日付ラベルであり、操作の期限ではありません。本人の `stats` は `actions,duties,decrees,investments,policyChanges`、履歴は最新30件です。見学者の資源は全種類0、statsは空オブジェクト、履歴は空配列、すべての操作フラグはfalseです。公開院宣は最新20件まで返します。

各カードは `id,name,category,tags,description,effect,reason,quote` と、施策の `selected,canSelect`、政務の `canComplete`、院宣の `text,canIssue`、事業の `level,progress,requiredProgress,maxLevel:null,canInvest` を返します。`quote` は `kind,targetId,quantity,enabled?,token,cost,offeredReward,reward,authorityGained,authorityOffered,projectChanges,completedProjects,unit,effects` です。costは合計費用、offeredRewardは上限適用前の返礼、rewardは費用控除後の資産から計算した受取実額です。`unit` は一回分の費用・返礼・院威・進捗、`effects` は適用施策・事業と加算率を持ちます。`projectChanges` は `{id,fromLevel,fromProgress,level,progress,requiredProgress,progressGained,levelsGained}`、`completedProjects` は `{id,levelsGained,level}` の配列です。UIは見積を再計算せず、取得した数量の合計と効果を表示します。

`POST /insei/action` は次の項目だけを受け付けます。

```js
{
  contractVersion: 2,
  kind: 'policy' | 'duty' | 'decree' | 'project',
  targetId, quantity, quoteToken,
  enabled, // policyのみ必須。それ以外では送らない
  governanceRevision, requestId, deviceId, expectedRevision,
  confirmed: true, successionId
}
```

価格・報酬・院威・進捗・権限・対象ユーザーを指定する項目はありません。quoteTokenはサーバーが発行するSHA-256値で、本人・退位記録・院政リビジョン・種類・対象・数量・施策のON/OFF・計算済み費用と効果に束縛されます。日付は送信しません。古い見積は `409 INSEI_QUOTE_CHANGED`、資源不足は `409 INSEI_SHORTAGE` です。数量や施策の変更後は再見積して確認します。現在の上皇・法皇の資格、退位記録と種別、BAN・追放、操作端末と保存リビジョン、院政リビジョン、共通時計、京都御所の効果を同じ書込条件で検証します。

費用・返礼・施策・院威・事業・履歴は1つのD1トランザクションで確定します。成功応答は完全な同期スナップショットに `insei,receipt,idempotent` を加えます。同じrequestIdの再試行は元のreceiptを返し、再消費や再付与をしません。v2の意味的ダイジェストには数量・enabled・quoteTokenを含め、端末や保存番号だけの更新による復旧は許可します。院宣は一度の確認につき1通を公開し、同日の追加発布にも新しい確認と費用が必要です。

移行 `0069_insei_development` は既存receiptを内容そのままでコピーし、project種別と `protocol_version` を追加します。既存アカウントの院威・選択方針・日付は読取時にv2として扱い、次の成功操作で保存します。確定済みv1のrequestIdは旧ダイジェストと照合して元のreceiptを取得できます。未確定v1操作は `409 INSEI_REFRESH_REQUIRED` とし、旧画面で無料と表示された行動へ新しい費用を課しません。healthは新しい列の存在まで確認します。

## 法皇専用BGMの廃止（v5.33.1）

法皇の活動連動BGMは廃止しました。`features.cloisteredEmperorMusic:false` を返し、法皇の活動・接続・身分にかかわらず有効になりません。`GET /music` と `GET /config` は、旧クライアントの再生も停止できるように互換フィールド `cloisteredMusic` を次の固定値で返します。

```json
{"active":false,"trackId":"cloistered-emperor","title":"法皇院政","holder":null,"startedAt":null,"expiresAt":null}
```

専用BGMのための活動照会・履歴照会は行わず、認証状態・接続時刻・ゲーム進行も変更しません。通常の `musicBroadcast` とその設定・操作は継続します。専用音源 `assets/music/cloistered-emperor.mp3` は公開構成から削除し、新版のサービスワーカーでも取得・キャッシュ再生の対象外とします。追加テーブル・移行はありません。

## Imperial retirement and Sento residence (v5.26.0)

The latest retirement rules replace the unconditional retirement behavior documented for v5.11.1 below. Only currently enrolled imperial-family members can become the next Emperor. A retained-home formal member is eligible; the original membership term and imperial qualification are revalidated when nominating and approving.

Retired Emperor (`retired-emperor`, 上皇) and Cloistered Emperor (`cloistered-emperor`, 法皇) share **one global seat**. Approval determines the outgoing Emperor's result atomically: an empty seat grants 上皇; either existing title occupies the seat and the outgoing Emperor returns to 皇族. Ordination changes the existing holder's title to 法皇 without freeing or creating a seat. The family identity and verified historical succession receipts survive either outcome.

`GET /court/retirement` returns `{ok,retirement,capacity,serverNow}`. `capacity.shared` is `{limit:1,count,available,holder}` with a nullable holder `{id,name,kind,title}`. `capacity.retired` and `capacity.cloistered` remain per-title statistics for compatible clients; their availability does not imply separate seats. `retirement` includes `kind`, `title`, `isRetiredEmperor`, `isCloisteredEmperor`, `isReturnedImperial`, `canOrdain`, `canRelocate`, `shogunateIndependent`, `revision`, `successionId`, timestamps and a reason. A verified 上皇/法皇 has `base:{id:"sento_gosho",name:"仙洞御所",fixed:true}` and cannot use ordinary home relocation while holding the seat.

`POST /court/retirement/ordain` requires `{requestId,expectedRevision,successionId,confirmed:true}`. Only the current verified 上皇 may ordain. The transition and its receipt commit atomically; replay recovers a lost response without changing the current title again. A receipt from an older reign cannot recreate a retired title after reaccession. Current imperial appointments and protected operator roles retain their precedence.

On retirement, Kyoto service and retained-home membership end together. An 上皇 moves to the dedicated 仙洞御所; an outgoing Emperor who returns to 皇族 restores the previous ordinary home. Personal assets and development are preserved. The ordinary starting-home and relocation selectors do not offer 仙洞御所, and client-provided titles, ownership or saved homes cannot grant residence rights.

Verified 上皇/法皇 are independent of shogunate palace control and cannot enter a shogun's vassal relationship. The field attaches `shogunateIndependent:true` and omits individual palace control. They retain Kyoto shared-estate access and its current development effects at 仙洞御所. Effect calculations use the higher personal/palace level for each building and applicable fortification; they never overwrite personal building levels or add the same enhancement twice. Authenticated estate projection includes bounded development history so future construction cannot increase past production. Returned 皇族 receive neither retirement independence nor enhancement inheritance from that historical status alone.

Existing eligible retirement records are also normalized to one global seat, ordered by `retired_at` and then `user_id`. The earliest holder retains the seat; later holders return to imperial-family status while their immutable succession history, family identity and personal assets remain intact.

Migrations `0064_imperial_retirement` and `0065_imperial_palace_enhancements` define the verified holder view, shared seat transition guards, ordination receipts and palace enhancement history. Historical receipts remain immutable. Inactive records from a past reign cannot become additional active holders when an Emperor is dismissed or their membership term changes.

## 京都御所への正式加入 — voluntary court membership

Authenticated `GET /court` adds `membership:{isMember,canJoin,reason,requirement}`. The requirement is `rankId:"court-7"`, `rankName:"従五位"`, `minScore:35000`. A visit or an external court appointment does not enroll the player. Voluntary enrollment always requires the current server-evaluated score; the Regent's visit privileges do not bypass this threshold. Current Kyoto staff or a current retained-base membership cannot enroll again. Eligible primary/deputy operators and externally appointed ministers use the retained-base path.

`GET /court/membership` returns `{ok:true,membership}` with status, the five `houses`, the selected `houseId`, current home, owned/retained/released castle lists and counts, `joinMode`, destination home, `officeAppointmentToken`, former `inheritedOffice`, `startingOffice`, `appointmentScope`, `appointmentRetainedOnJoin` and `expectedRevision`. The scope is `all-players` for an active 法皇 grant, `external` for a legacy operator grant, and null without an appointment. Only a 法皇 grant has `appointmentRetainedOnJoin:true`. Missing saves have null home/revision fields and cannot enroll. Refresh after flushing local progress before showing the confirmation.

New `POST /court/membership` accepts `{requestId,deviceId,expectedRevision,expectedHomeCastleId,confirmed:true,houseId,expectedJoinMode?,expectedOfficeToken?}`. The selected family must be one of the five canonical houses. A supplied mode and appointment token bind the confirmation to the same home-retention eligibility. The user confirms the displayed retained/released territory and formal admission. The commit verifies writer lease, save/world revisions, source home, rank, household succession, role/moderation epochs, current appointment, estate authority and progress revisions. A current main-army march, covert dispatch, conquest march or active alliance contingent returns `409 ARMY_MARCHING`; complete those commitments first. Client score, role, price and arbitrary save fields are rejected.

One atomic D1 batch records enrollment and its new term. Ordinary entrants leave their previous household, with normal retainer succession, and move to Kyoto. An eligible retained-base entrant keeps their current home and household. Major cities and the retained home keep their owned castle/branch state; other ordinary territory is released. Resources, magatama, officers/variants/health, army, research and personal facilities are retained. The old campaign is retired and progress counters are seeded so they cannot generate a second recruitment/exchange grant. Shared Kyoto development remains authoritative. All new normal formal terms begin at **参議**. A former operator-granted external appointment ends atomically; a 法皇-granted appointment keeps its original holder, token and tenure as a separate secondary office. Subsequent ranks use only the new term's completed shared construction; special imperial/operator titles retain their existing rules.

The response contains the complete ordinary sync snapshot and `membership`, plus `admission:{requestId,castleId,joinMode,destinationHomeCastleId,previousHomeCastleId,retainedCastleCount,releasedCastleCount,termId,houseId,startingOffice,formalOffice,inheritedOffice:null,idempotent}`. Apply the returned save/role/lease before further operations. Repeat the original request to recover a lost response. `POST /court/membership?receipt=1` only looks up that receipt and returns `404 COURT_MEMBERSHIP_RECEIPT_PENDING` if absent. Legacy house-less receipts remain readable without assigning a new family. Replaying after the term ends returns current sync state with `formalOffice:null`; it never restores membership, a former appointment or an older campaign.

Migrations `0056_court_membership`, `0058_court_lineage`, `0059_court_membership_retention` and `0063_court_formal_rank_terms` define the receipts, family identity, retained-base terms and formal merit projection. Migration0063 changes schema only, preserving established staff progression until their current term ends. The enrollment receipt identifies the requesting player, and no administrator action is fabricated in `staff_role_requests`. Formal membership confers Kyoto palace functions, without operator/deputy management or imperial appointment authority. Old campaign uploads return `409 CAMPAIGN_RELOCATED`. Health checks require the applicable tables, views and transition guards before publication.

## 共通フィールドの占領領地への出陣と地図の所有者一致

`GET /field` now advertises `rules.occupiedTerritoryBattles:true`. Ordinary non-home castles owned by a listed player in the current campaign cycle are combat targets with `holdingKind:"territory"`, `displayOnly:false`, `battleMode:"raid"`, `capturable:false`, real defense/durability data, and the established `attackable`/`attackReason` result. These are resource raids under the existing battle rules: the target player's selected garrison defends, a victory transfers the available 50% of each resource at resolution, and ownership/home are not changed. The three major cities retain their existing capture rules; an authority-protected major-city owner can instead have the server-declared noncapturing raid mode. The private additional Kyoto court-estate projection remains `displayOnly:true` and is not an attack target.

Submit the existing `POST /field/attack` envelope with both `targetPlayerId` and `targetCastleId`, following the ordinary confirmation and guarded sync facade. The server validates actual ownership at departure and arrival; special fixed bases cannot be forged as an ordinary outpost. Target save revision, household, guild, individual alliance, newcomer protection, roles, world clock and writer lease retain their existing checks. If a target is lost while marching, the existing cancellation receipt returns the reserved troops/food/command instead of attacking a different castle. Request replay remains idempotent. `holdingKind` and client mode flags grant no authority.

`GET /field?view=owners&limit=100` includes the same current ordinary occupied holdings as the full field and returns top-level `ownersIncludeTerritories:true`. Its targets retain `{playerId,name,avatarVersion,homeCastleId,targetCastleId,relationship}` and add `holdingKind:"territory"` for ordinary non-home holdings. It reads only owned castle IDs and public identity, without calculating defense, officer evaluation or loading army/branch state. `limit` and `nextCursor` count players, so a page can contain up to 12,800 target rows. The target identity is always the exact `playerId + ':' + targetCastleId`; overlapping individual holdings are not collapsed into a fabricated single owner. Consumers must complete all pages and confirm the capability flag before treating absence as an empty territory. The residency directory remains authoritative for the ordinary home lord's seat, while field holdings supplement the ownership display. GET does not settle or alter player saves. At a pending cycle boundary both responses keep holdings in fully conquered regions and omit other old-cycle holdings.

## 京都御所の共同領地 — court estate (v5.20.0)

`GET /court/estate` and `POST /court/estate/upgrade` grant role-bound shared development to the current 太政大臣, Kyoto members (including the Emperor), Regent, and six valid externally appointed court officers, excluding every current Sento holder. Ordinary-home participants retain their existing home, clan, personal buildings and owned castles. Kyoto remains the same single canonical `staff_base` shared with Kyoto members. The estate entitlement by itself adds no staff membership, audience-response authority, event-room authority, appointment power, exclusive capture or independent army; a formal retained-base member already has the normal palace functions through their separate membership.

As of v5.38.0, the current 上皇・法皇 owns Sento as a personal independent base and has no shared Kyoto ownership or development entitlement, including when dormant staff, regency, formal or external office rows remain. `/court/estate` and legacy `/staff/base` routes reject shared development; `/court` reports `canDevelopEstate:false` and `/field` omits the extra shared Kyoto holding. The private Sento facility ledger, paid jobs and garrison are preserved. Previously granted Kyoto enhancement and economy projections remain inherited benefits and do not grant construction access.

The authenticated GET returns `{ok:true,courtEstate,courtEstateProjection,clock}`. `courtEstate` contains:

- `version:1`, `eligible:true`, `canDevelop:true`, opaque `accessStamp`, `role:{id,title,jurisdiction?}`, and `holding:{id:"kyoto_gosho",name:"京都御所",shared:true,ownership:"shared",homePreserved:true}`.
- `home:{id,name}` for the participant's unchanged actual base; `base:{revision,castleLevel,maxCastleLevel:128,buildings,jobs,updatedElapsedMs}`. The 64 shared facility levels end at 32. Jobs contain their public initiator ID/name and shared completion times, without the initiator's staff-term token.
- The payer's four `resources`, `command`, shared construction `slots:{used,max}`, ISO `serverNow`, and 65 server-quoted `actions` (the castle plus 64 facilities).
- `effects:{active,castleId:"kyoto_gosho",castleLevel,holdingCount,baseIncome:{gold,rice,wood,stone},baseTroopCapacity,facilityUpkeep:{gold,rice,wood,stone}}` describes the current extra ordinary-castle contribution. Inactive holders receive zeros. These are the existing castle's base figures before the participant's ordinary technology, clan, governor, rank, upkeep and savings calculations; the client does not apply a second multiplier.
- Each action has `kind`, `id`, `name`, `category`, completed `level`, `reservedLevel`, `maxLevel`, `targetLevel`, explicit four-resource `cost`, `seconds`, `queued`, `enabled`, `reason`, and `code`. At the maximum reserved level, `targetLevel` and `cost` are null, `seconds` is zero, and the action is disabled. Facility prerequisites and construction slots use the shared keep, while the payer's established personal territorial multiplier determines the price.

POST accepts exactly `{requestId,kind,id,baseRevision,accessStamp,deviceId,expectedRevision}`. The established expansion bridge flushes personal progress and supplies writer/save revisions. `kind` is `castle` with `id:"kyoto_gosho"`, or `building` with a valid facility ID. Do not submit a price, level, role flag or save projection. The response contains the normal authoritative sync snapshot, the fresh `courtEstate` and `clock`, an immutable `receipt`, and `idempotent`. Apply its save before enabling further operations.

The receipt retains the existing shared-construction fields (`requestId`, `jobId`, `kind`, `id`, `targetLevel`, `cost`, queue/completion times, `baseRevision`, `playerRevision`) and adds the accepted `accessStamp`. The same ID and semantic request recovers an accepted operation without a second debit. The semantic hash includes the quoted base revision and appointment stamp. A stale writer revision is allowed only when replaying an already accepted receipt. A new appointment never revives an old pending request.

The current appointment token, role/membership epoch, account/ban/expulsion state, writer lease, personal save revision, shared revision and world-clock revision are checked in the existing ordered D1 transaction. The transaction writes one resource/command debit, one canonical shared job, and one receipt. It rolls back all effects on failure. The construction price is evaluated in a separate engine instance using shared levels; that instance is never exported as the ordinary payer's save. Responses recheck the original authority after assembling data and after identity decoration. Revocation removes access immediately while completed and already funded shared construction remain for the other holders.

`GET /court` adds `self.canDevelopEstate` and `features.estate`, including when an external officer is below the ordinary visitor rank. Its existing admission, chat, audience, roster and event-room permissions are unchanged. A private sync snapshot adds `entitlements.courtEstate` as a discovery hint only; it is never accepted as authorization. `/health` advertises `features.courtEstate:true`.

The legacy `/staff/base` and `/staff/base/upgrade` contracts remain compatible and do not grant ordinary appointees staff-only access. New unauthorized reads/writes return `403 COURT_ESTATE_REQUIRED`; changed appointment proofs return `409 COURT_ESTATE_ACCESS_CHANGED`. Existing construction, writer, balance, clock and idempotency errors still apply. The isolated `server/test-court-estate.mjs` suite covers ordinary and Kyoto holders, all six offices, low-rank admission, retirement, personal-save preservation, shared completion, replay, rollback, competing writes and final-response revocation.

### Ordinary-base holding effects and appointment history

Deploy `0055_court_estate_economy.sql` before the API. It creates the canonical `court_estate_current` view, activation policy, per-player accounts and append-only snapshots. Existing ordinary role holders begin at the deployment's common-clock time. If a qualifying holder exists before the shared palace row has ever been opened, the migration or first appointment transaction initializes that same canonical palace at the activation boundary. Existing saves, shared levels, pending jobs, troops and resources are preserved.

While a current ordinary Regent, external officer, formal retained-base member or Retired Emperor holds the palace, it contributes exactly one additional castle to the established economic formulas. An independently court-appointed deputy qualifies. At castle Lv.1 the base monthly contribution is gold 100, rice 170, wood 40 and stone 30, plus base troop capacity 500. Each further castle level adds gold 15, rice 20, wood 5 and stone 5. The ordinary territory-count construction multiplier applies; the normal castle upkeep is charged as well (per castle level: gold 2, rice 1, wood 1 and stone 1, plus rice 60 for the holding). Durations, command regeneration and construction slots retain their established formulas. The palace's 64 facilities remain a single shared Kyoto facility set; they do not become a second copy of an ordinary participant's personal town. Palace ownership is projected for these economic calculations and does not grant attack origins, an extra garrison, capture achievements or conquest completion. Kyoto-based staff already receive the palace through their established shared projection, so it is never counted twice. There is no custom percentage discount.

Private sync snapshots and estate reads add `courtEstateProjection`, either null (no relevant history or no current saved campaign) or:

```json
{
  "version": 1,
  "campaignId": "the-current-campaign",
  "revision": 1,
  "proof": "opaque-server-proof",
  "asOfElapsedMs": 60000,
  "accessWindows": [{"fromElapsedMs": 30000, "toElapsedMs": null}],
  "base": {
    "id": "kyoto_gosho",
    "revision": 0,
    "createdElapsedMs": 30000,
    "initial": {"castleLevel": 1},
    "history": [],
    "jobs": []
  }
}
```

The access `revision` is monotonic per player; `base.revision` independently tracks shared construction. `proof` binds the player, campaign and both revisions. It stays stable across unchanged polls and does not include the time horizon. Windows are half-open: an appointment contributes from `fromElapsedMs`, and stops exactly at a non-null `toElapsedMs`. Only castle events are exposed in this projection: completed history has `{kind:"castle",id:"kyoto_gosho",level,effectiveElapsedMs}` and pending jobs have `{kind:"castle",id:"kyoto_gosho",targetLevel,completesElapsedMs}`. Historical ended windows remain available after dismissal so a server checkpoint can settle legitimate past production without continuing future benefits. History is anchored to the saved clock; exceptionally long histories return `hasMore:true` with an earlier verified horizon for incremental catch-up.

Appointments, dismissals, staff promotion, Emperor succession, BAN, expulsion/re-entry and merit-based office conflicts record their final canonical state in the same receipt-gated transaction as the source change. Their timestamps use the common game clock, including pauses and speed changes. Reading an authority seals its verified time horizon, so a competing transition cannot rewrite an already issued past interval. The engine splits time advancement at appointment, removal, palace-creation and castle-completion boundaries and stops at `asOfElapsedMs` with `courtEstatePending:true`. Pass the verified projection through the engine option/setter before applying clock catch-up; never recover it from uploaded game state.

`PUT /sync` additionally sends top-level `courtEstateProof` from the last applied private projection. A player with relevant history must supply the current proof; a missing, stale or commit-raced proof returns `409 COURT_ESTATE_REFRESH_REQUIRED` without changing the personal save. Recover by applying the complete authoritative server save and new projection before replaying time. Merely replacing metadata on already advanced stale balances is insufficient. For an intentional import/new campaign, the proof is checked against the current server campaign; an accepted response returns the projection bound to the new campaign. The private projection, windows and proof are never persisted inside or granted by an imported save. The API health check requires the new ledger tables and view. `server/test-court-estate-economy.mjs` covers numeric parity, exact role intervals, clock pause, all ordinary court roles, shared completion, stale-proof rollback, role cascades and populated migration preservation.

## 幕府政庁 — post-opening governance (v5.19.0 / v5.83.0)

Migration `0054_shogunate_governance.sql` adds `shogunate_governance_accounts` and immutable `shogunate_governance_requests`. It changes no existing player, opening right, court appointment, base ownership or save. `/health` requires both tables and advertises `features.shogunateGovernance:true`.

`GET /shogunate/governance?governmentId=<rightId>` returns `{ok:true,governance}`. It requires the authenticated account but is available before founding as a locked snapshot. The owner's latest opened right, selected by `opened_at DESC,id DESC`, is usable from `opened_at` until `opened_at + 1,296,000,000` (15 real days, end exclusive). Pending applications do not unlock it. Approved, approval-deadline-expired and legacy openings use their original opening timestamp. The enclosing shogunate handler settles genuine 72-hour approval deadlines before reading this endpoint. Without `governmentId`, an active government owned by the caller is preferred; otherwise the caller's active 御三家 appointment selects its government. An explicit ID can select either accessible government. Newer openings invalidate appointments to an older right, while development remains owned by the same shogun account.

The version-1 governance DTO contains:

- `available`, `reason`, `government:{id,name,rank:"征夷大将軍",ownerId,ownerName,openedAt,expiresAt}` (or `null`), `role:"shogun"|"gosanke"|null`, `house:"owari"|"kii"|"mito"|null`, `membershipTerm` (the exact current appointment UUID, or `null` for a shogun/locked view), numeric `serverNow`, and `calendar:{day,nextResetAt,resetHour:5,timeZone:"Asia/Tokyo"}`. `day` is an ISO date; timestamps are epoch milliseconds.
- `revision` (0 before the first government action), `policyId`, `policyChangedToday`, `resources:{gold,rice,wood,stone,magatama}`, `dailyReward` and `renown:{points,level,name,levelStart,nextLevelAt,totalLevels:5,cap:1500}`.
- Four `policies:{id,name,description,selected,canSelect,reason,reward}`; three `projects:{id,name,description,effect,level,maxLevel,cost,renownReward,canUpgrade,reason}`; three `duties:{id,name,description,cost,reward,renownReward,claimed,canComplete,reason}`; five `milestones:{id,name,description,progress,target,eligible,claimed,reward,canClaim,reason}`. Resource maps are sparse, including empty maps; all amounts are nonnegative safe integers.
- At most 30 recent immutable `history` records. Locked snapshots retain the same top-level shape, with default level/policy, zero resources and empty catalog/history arrays.

`POST /shogunate/governance/action` accepts `{kind,targetId,day,governanceRevision,requestId,deviceId,expectedRevision,governmentId,membershipTerm}` and rejects other fields. Allowed kinds are `policy`, `project`, `duty`, and `milestone`. New clients bind the explicit government ID; 御三家 must also send the exact current `membershipTerm`. Shoguns send `null` or omit that term. The client submits no price, reward, renown or role. The semantic request hash covers kind, target, day, government ID and appointment term; writer/government revision changes do not prevent recovery of an already committed operation. Legacy owner requests without a government ID retain their original three-field hash, including committed pending-request recovery. Successful writes return the acting player's existing full sync snapshot, `governance`, `receipt` and `idempotent`. Apply the returned save through the normal expansion-write synchronization path after checking the account, campaign, government and appointment scope.

Each new receipt is `{id,kind,targetId,name,at,day,cost,reward,offeredReward,renownGained,renownOffered,governmentId,ownerId,actorId,actorName,house,membershipTerm}`. `id` is the submitted request ID. `cost` is the exact debit; `reward` and `renownGained` are the amounts actually credited after caps. History uses the same fields; legacy receipts omit the new actor/appointment fields. Replays return the original receipt and a fresh authoritative save, even after the appointment or government expires, without performing the action again; the accompanying governance view can be locked. An operation number reused for a different semantic request returns `REQUEST_ID_REUSED`. A new delegate request from a dismissed/replaced appointment fails even if that player has since been reappointed.

| Action | Rule |
| --- | --- |
| `policy`: `balanced`, `agriculture`, `commerce`, `construction` | Initial policy is 文武均衡. Change once per real day, resetting at 05:00 JST. Policy affects the daily government reward only. Base gold/rice/wood/stone are respectively 600/600/300/300, 300/1200/150/150, 1200/300/150/150, and 300/300/600/600. Base magatama is 20. |
| `project`: `granary`, `roads`, `academy` | Each starts at Lv.0 and ends at Lv.5. Next level *L* costs gold 3,000×L, rice 1,000×L, wood 1,500×L and stone 1,000×L, with 20×L renown. Every level adds respectively rice 120, gold 120, or wood 60 plus stone 60 to daily government rewards. |
| `duty`: `audience` | Once daily. Grants the current policy/project reward and 10 renown. Government level above Lv.1 adds 5 magatama per level. |
| `duty`: `relief`, `inspection` | Each once daily. Spend respectively rice 2,000 or gold 2,000 for 15 renown. At maximum renown the action rejects without debiting assets. |
| `milestone`: `first_work` | Total project levels ≥1: gold 1,000 and magatama 30. |
| `milestone`: `all_works` | All three projects at least Lv.1: wood 1,000, stone 1,000, magatama 60. |
| `milestone`: `renown_300` | Renown ≥300: rice 2,000, magatama 80. |
| `milestone`: `master_works` | All three projects Lv.5: gold 3,000, magatama 200. |
| `milestone`: `renown_1500` | Renown 1,500: each of the four resources 2,000, magatama 150. |

Renown levels start at 0/100/300/700/1,500 and are named 開府/政道整備/領国振興/泰平への道/天下泰平. All five milestones are once per shogun account. Government state and daily receipt keys are shared by that owner account, so additional opening rights, appointment changes, campaign changes, home relocation, cycle resets and imported saves cannot grant extra daily actions or erase development. 御三家 can upgrade all projects and complete `relief` and `inspection`; policy changes, `audience` resource rewards and milestone rewards remain shogun-only. Each actor pays from their own save. Everyone sees the shared project levels, renown, daily slots and history. The accepted day never moves backwards. Every action checks its displayed day, including projects and milestones, so a stale confirmation after 05:00 JST must refresh.

The commit admits the current role/account generation, writer device and unexpired lease, exact save revision, world-clock revision, owner government revision (or the still-absent initial row), the exact latest unexpired opened right, and the delegate's exact house and appointment term. One ordered D1 batch commits the immutable receipt, acting player's normalized game save and owner's government ledger; any failed statement rolls everything back. No court-office table is written and no global combat or production multiplier is added. Foreign, fabricated and pending rights cannot authorize government actions.

### 御三家 — shogunate appointments (v5.83.0)

Migration `0090_shogunate_gosanke.sql` adds the roster revisions, three appointment seats and immutable appointment receipts. The allowed houses are `owari` (尾張徳川家), `kii` (紀伊徳川家), and `mito` (水戸徳川家). Each house has one seat. A player can hold one active appointment, cannot appoint themselves, and cannot be appointed while banned, pending expulsion or deleted. A shogun may serve another shogunate; explicit government selection keeps the two ledgers distinct. The API does not change the player's clan, base, court role or save when appointing or dismissing.

`GET /shogunate/gosanke?governmentId=<rightId>&q=<name-or-id>&cursor=<playerId>` returns `{ok:true,gosanke}`. All query parameters are optional; default selection matches governance. The version-1 DTO is `{version,available,reason,serverNow,government,governments,role,house,revision,members,candidates,nextCursor}`. `government` and each `governments` item contain `{id,name,ownerId,ownerName,openedAt,expiresAt}`. `members` contain `{house,title,playerId,name,appointedAt}` in 尾張・紀伊・水戸 order. Only the owning shogun receives candidates `{id,name}`, searched by a trimmed name/ID substring of at most 80 characters. An empty search returns the first page; each page has at most 50 records and `nextCursor` is the last ID when another page exists. Unavailable views expose no roster or candidates.

`POST /shogunate/gosanke/appoint` and `/shogunate/gosanke/dismiss` accept exactly `{governmentId,house,targetPlayerId,expectedRevision,requestId}`. Only the current owner may use them. An occupied seat must first be dismissed. The response is `{ok:true,idempotent,receipt:{id,action,governmentId,house,targetPlayerId,name,at},gosanke:<fresh view>}`. The request hash binds the action, government, house, target and observed roster revision. Committed retries return their original receipt even if the government is now expired. A changed payload under the same request ID returns `REQUEST_ID_REUSED`; changed roster/appointment returns `GOSANKE_CHANGED`, duplicate active membership returns `GOSANKE_ALREADY_APPOINTED`, and an occupied seat returns `GOSANKE_OCCUPIED`.

Every appointment batch rechecks the owner's account, exact latest unexpired government, roster revision, seat, target eligibility and absence of another active appointment before inserting a receipt. Seat changes are receipt-gated in the same transaction and generate a new random appointment term. BAN and pending-expulsion triggers release the player's seat; ordinary dismissal or replacing/expiring the government immediately removes its delegated authority. Old expired seat rows may remain until a new appointment supersedes them, but confer no access. Permanent deletion removes seats and anonymizes retained shared history; it does not reopen another owner's completed daily claim or remove their development.

The migration is schema-only: nullable `owner_id` and `owner_claim_key` extend governance receipts without rewriting legacy rows. A unique expression index on `COALESCE(owner_id,actor_id),COALESCE(owner_claim_key,claim_key)` enforces owner-wide claims for legacy and new receipts alike. New delegated raw `claim_key` values are owner-namespaced to preserve the original actor/claim uniqueness constraint when a player serves successive governments. `/health` checks all new tables/columns and advertises `features.shogunateGosanke:true`. Deploy this migration and Worker before the frontend.

Resource credits use the existing 100,000,000-per-asset cap. Partial credit consumes the action and records only the amount added. An audience action can still grant renown when all assets are full; it rejects without consuming the daily slot when all rewards and renown are full. A milestone with every offered asset full also retains its unclaimed slot. The UI presents offered rewards before confirmation and actual credit afterwards.

Expected errors include `SHOGUNATE_REQUIRED`, `GOVERNANCE_DAY_CHANGED`, `GOVERNANCE_CHANGED`, `GOVERNANCE_POLICY_SELECTED`, `GOVERNANCE_POLICY_LIMIT`, `GOVERNANCE_PROJECT_MAX`, `GOVERNANCE_SHORTAGE`, `GOVERNANCE_CLAIMED`, `GOVERNANCE_MILESTONE_INCOMPLETE`, `GOVERNANCE_REWARD_CAP`, `GOVERNANCE_RENOWN_CAP`, `INVALID_INPUT`, `REQUEST_ID_REUSED`, and existing account/writer errors. Day, resource or state rejections preserve the save and action ledger. Network uncertainty keeps the original request ID for explicit recovery.

Local API coverage is in `test-shogunate-governance.mjs`, with existing shogunate/approval tests preserving the founding and imperial-role contracts.

## Message Push and current-device notifications (v5.17.0)

Migration `0053_message_notifications.sql` preserves existing preferences, endpoints and queued records while adding `chat`, `worldChat`, `announcement`, category consent times, room read cursors, authoritative court admission checkpoints, announcement publication metadata and per-device delivery receipts. New users keep notifications disabled until explicit consent; first-time delivery timing is immediate/no quiet hours. World chat defaults false. Existing timing and enabled state are retained. An old preferences request that omits the three new booleans preserves their current values.

- `GET /notifications`: existing shape plus new category booleans under `preferences`.
- `POST /notifications/device {endpoint}`: returns `{ok:true,subscribed:boolean}` for this authenticated user only. Endpoints belong in request bodies, never query strings.
- `POST /notifications/test {endpoint}`: only an owned, registered endpoint while account notification delivery is enabled; maximum two attempts per minute per user. Rechecks account/device/preferences after encryption. `{ok:true,sent:1}` means accepted by the push service, not observed on the device. It does not enroll any new endpoint or prompt the browser.
- `POST /notifications/unsubscribe {endpoint}` removes one device; it does not disable account preferences. `{all:true}` removes all owned endpoints. The UI separately disables account delivery before an all-device stop.

Successful chat/court-chat/audience/letter/mail/announcement writes schedule recipient delivery through `ctx.waitUntil`, independent of the periodic dispatcher throttle. Immediate work is bounded to twelve recipients and two concurrent waves; larger audiences and retries use the periodic cursor, which also checks at most twelve recipients per invocation. Message writes skip the generic notification sweep and use only their targeted dispatch, preventing two notification batches from sharing one Worker query budget. Neither a provider error nor a lost background task changes the committed message result. Outbox leases prevent parallel claims. Delivery receipts record each successful device; failed or digest-delayed devices remain pending without resending success to another device.

Friendship, current guild membership and its join time, current private-chat roles/terms, sender/recipient bans, notification preferences, subscription revision and chat read position are rechecked immediately before network delivery. Read cursors only use IDs actually returned by an authorized chat read. New message category activation starts from its consent time; old conversation history is not replayed. Expired subscriptions (404/410) are removed; other provider failures stay retryable.

Court conversation and audience delivery receive the canonical `courtAccess` callback at every dispatcher entry. A persistent admission checkpoint preserves its baseline across routine autosaves, while observed lost admission and appointment changes advance it. Both enqueue and send reject messages older than that baseline. Audience notices are limited to the eligible requester or a current authorized responder; deputy/retired titles alone never grant responder access. Read cursors use the sequence values actually returned by the authorized court read. The final current court guard is shared once per delivery, with mixed court payloads bounded to six records to stay within D1's parameter limit.

Payloads contain generic bounded text and an allowlisted destination (`mail`, `letters`, `world`, `guild`, `friends`, `admin`, `news`, `courtChat`, `courtAudiences`, `notifications`, or `recap`). No message body, sender name, role label, auth token or arbitrary navigation URL is included. The SW always displays a visible notification, ignores untrusted URLs, and focuses only the same-scope game entry. UI routing waits for account readiness and uses existing room permissions. Friend notifications open the friend list; they do not claim to select a specific private conversation.

VAPID uses RFC 8292 P-256 tokens with a twelve-hour expiry, reused in each Worker isolate for up to eleven hours per service origin. Key/subject changes and backwards-clock detection invalidate the cache. Apple endpoint validation accepts HTTPS subdomains of `push.apple.com` at a label boundary while retaining no-credentials/no-redirect checks. No VAPID keys are changed by this release.

## Castle-specific appearance and catalog 5 (v5.16.0)

`castle-heritage` (名城絵巻・全城対応) is a 980 JPY tax-inclusive one-time cosmetic in the `town` slot. New checkout requires a current lord seat at an eligible ordinary home, checked against the authoritative save and membership both before issuance and at commit. `canPurchase` and `purchaseBlockReason` describe current eligibility; clients must not infer it from a saved role. Ineligible checkout returns 409 `CASTLE_ART_INCLUDED` or `CASTLE_LORD_REQUIRED`. Verified ownership and equipment survive relocation or later membership changes. The existing explicit appearance selection endpoint equips or removes it.

Use `?catalog=5` on the premium snapshot endpoints. It returns ten purchasable products, `rerollPass` and `supporterRewards`; catalog 4 retains nine products, catalog 3 retains eight, and omission retains the original three. Fulfillment still requires the existing signed live Stripe event, exact product/price/currency/amount and corroborating captured charge. Refund, dispute and fraud holds suppress both ownership and selected appearance on every read. The product identifiers in `premium.js` may be overridden through `SENGOKU_CASTLE_HERITAGE_{PRODUCT_ID,PRICE_ID,PAYMENT_LINK_ID,PAYMENT_LINK_URL}`.

Public profile `player` adds `homeCastleId`, `homeCastleName`, `homeCastleOwnerId` and `homeCastleAppearance`, with `null` for an unverified home. `player.appearance` remains that person's own cosmetic presentation. A retainer's `homeCastleAppearance` belongs to the current lord; `/castles/residency` already supplies the same owner context as `lord.appearance`. Field targets retain their own `appearance`. Event garrison `opponent` adds `castleOwnerId` and `castleAppearance`. These safe projections are identical for guests and authenticated viewers and contain no billing identifiers. Rendering a paid castle requires both `town:"castle-heritage"` and that ID in the **target owner's** `ownedProducts`; the viewer's purchases must never authorize another lord's castle.

Deploy migration `0052_castle_heritage.sql` with the appended journal entry. It expands the order and appearance constraints while preserving all existing receipts, selections, refund holds, seasonal choices and pass rights, and rebuilds the verified-payment views with the extra product. Previously applied migrations remain unchanged. Health returns 503 until the new product is present in both constraints and the verified-payment view. Local signed-fixture coverage is in `test-castle-heritage.mjs`; the nonempty upgrade and foreign-key checks are in `test-castle-heritage-migration.mjs`.

## Current court ownership protection (v5.16.0)

Authenticated sync responses include `entitlements.courtProtected`, derived from current server-authorized court state. Effective office views, the current singleton appointment and committed succession receipts are resolved together. A pending nomination does not create a completed succession, and historical appointment receipts do not retain a dismissed appointment. The protection value is never accepted from a save or request body. All owned holdings retain ownership on field/CPU defeat; non-voluntary lord succession and covert retaliation use the same authority. Damage and the existing half-resource loot policy continue. Appointment/dismissal races invalidate stale commits through the current role guard. Voluntary relocation and cycle resets remain available. Existing committed succession records remain valid after moving to another ordinary home.

Public six-office DTOs retain `{title, kind: "official"}` and add `jurisdiction: "kyoto" | "external"`. The former is displayed as 正式官職 and the latter as 任命官職. Other court title kinds remain unchanged. The new field is presentation data only; old clients remain compatible. No schema migration is required. See `test-court-base-protection.mjs` for the current-role, travel, concurrency and old-client contracts.

## Delegated operations (v5.14.0)

Authenticated self identities now include `canOperate`. It is true for the current
principal or current deputy, provided the account is neither banned nor awaiting
re-entry after expulsion. `isAdmin` stays false for the deputy; the new capability
does not change court authority, protected bases, officers, ownership or saves.
The capability is removed from public identity projections together with the
existing private role flags. Public court titles, city crests and special
commander presentation retain their existing contracts; only operational role
wording is hidden from public player-facing presentation.

| Access | Routes |
| --- | --- |
| Principal and current deputy | `/admin/moderation*`, `/admin/music`, `/admin/events*`, `/admin/premium/*`, `/admin/promotion`, `/admin/announcement`, `/admin/mail`, `PATCH /world-clock`, operational `/admin/roaming/*` |
| Existing staff plus principal and current deputy | Private `admin` chat/voice, `/staff/recent-logins`, `/staff/roaming` |
| Principal only | `/admin/deputy`, `/admin/staff`, `/admin/court/*`; initial claim and key-based recovery retain their existing proof requirements |

Ordinary operational denials use `OPERATIONAL_REQUIRED`. Chancellor/appointment
checks continue to use their existing errors. Clients must not interpret a
principal-only denial as removal of an otherwise valid deputy appointment.

Operational queries and mutations check the authenticated role term, principal
identity, staff term, BAN revision and expulsion revision against current server
data. Revocation or dismissal followed by reappointment invalidates the old
request. Private responses are checked again after asynchronous identity and
activity work. Existing operation receipts and revision checks still prevent
retries from duplicating mail, moderation, event or financial-review changes.

Additive migration `0051_operations_voice_term.sql` adds `voice_sessions.deputy_term`
with an empty default. The column binds each voice call to the deputy's current
appointment and is checked for every roster/signaling operation. Existing rows
and voice membership epochs remain in place; the health check requires this
column before reporting readiness.

`node server/test-deputy-operations.mjs` exercises the actual Worker with local
transactional SQLite, including successful delegated operations, principal-only
rejections, revocation races, stale voice sessions and public projection. No live
player, outbound message, real payment or production database is used.


## Public ordinary-base crest (v5.13.4)

Public identity projections can include the following item in `cityHonors`:

```json
{"id":"castle_lord","cityName":"一般拠点","title":"城主の紋章"}
```

This distinction applies to all committed ordinary-base members, including
lords and retainers. Eligibility is read from `castle_residents` joined to
`castle_seats`, limited to the canonical `RESIDENCY_CASTLES` catalog and
memberships whose `joined_at` is not in the future. The current primary
operator, deputy operator, Kyoto staff, actively banned accounts, and accounts
with a pending expulsion are excluded even if a stale residency row remains.
Ordinary-base members who hold a court office remain eligible. Private save
fields, home/role labels in a response, and purchases neither grant nor remove
this crest.

The existing six city honors retain their meaning. The crest is appended to
the server's honor array and can coexist with city-holding medals. Clients may
place it first between the avatar and the player name. The same public
projection decorates profiles, chat and other shared identities, including
the existing flattened `playerCityHonors`, `authorCityHonors`,
`ownerCityHonors`, and battle-identity fields. Anonymous and signed-in profile
viewers receive the same distinction. Voice participants retain their
session-only identity boundary; no player ID is added to that response.

Role or residency changes remove the item on subsequent responses. An empty
honor array explicitly clears any previous distinction. Clients preserve
their existing response-order checks so a delayed response cannot restore a
revoked crest. Projection reads do not modify saves, memberships, roles,
balances, or gameplay permissions, and this release requires no migration.
The two city-honor statements remain in one atomic batch: four compound
SELECT terms and three respectively, with no more than 85 bindings per
statement for an 80-identity page.

## Server summons, daily jade and paid-period choices (v5.10.0)

Migrations `0040_paid_rewards.sql` and `0041_player_activity_metrics.sql` are
required. `/health` and `/config` advertise `serverSummons`, `loginRewards`,
`paidRerolls`, `supporterChoices` and `premiumGrowthMetrics`. Health checks the
reward, activity and payment-observation tables before reporting readiness.

All routes below use the existing authenticated account. Game mutations require
`{deviceId, expectedRevision, requestId}` in addition to the semantic fields in
the table. The client flushes local changes and applies the returned canonical
sync snapshot; it must not apply currency or officers a second time locally.
Retries reuse the same request ID, including after reload or response loss.

| Route | Additional input | Result |
|---|---|---|
| GET `/rewards` | none | `serverNow`, `login`, `rerollPass`, `pending` |
| POST `/gacha/draw` | `count:1\|10` | sync snapshot, `rewards`, `receipt`, `idempotent` |
| POST `/gacha/reroll` | `drawId` | sync snapshot and the two pending candidates |
| POST `/gacha/choose` | `drawId`, `choice:"original"\|"rerolled"` | sync snapshot and one final officer result |
| POST `/rewards/login` | none | sync snapshot and `{kind:"login",day,window,amount,balance}` |

Normal singles cost 300 jade and ten-pulls cost 2,700. Rank probabilities remain
D/C/B/A/S/SS/SSS/U = 25/25/20/15/8/4/2/1 percent, with an equal choice within each
eligible rank. The server uses Web Crypto and rejection sampling; client seed,
clock, selected rank and purchased-right fields are not accepted. Ten-pulls
commit all ten results immediately and cannot be rerolled as a batch.

A single draw with an active pass and remaining daily allowance reserves its
300 jade and returns `pending:true` without adding an officer, history entry or
duplicate refund. `pending` contains `{id,original:{officerId,rank},rerolled:null,
rerolledAvailable,canReroll,cost,createdAt}`. One reroll per pending single is
allowed, shared across devices, with at most three distinct singles per reward
day. A reroll does not spend more jade. Choosing the original or new candidate
adds exactly one card, advances draw statistics once, and pays the duplicate
refund once if appropriate. The unchosen card is not acquired. A normal single
without an available reroll commits immediately. GET `/rewards` restores a
pending choice after disconnect. A revoked payment disallows choosing its
pending alternate while preserving the original option; expiry alone does not
invalidate an alternate already rolled during a valid term.

Final draw receipts include `cost`, `results`, `refund`, `newCount`,
`newOfficerCount`, `upgradedCount`, `balance`, `message`, `drawId`, `pending` and
`kind`. Choosing has `cost:0` because the initial request already spent 300.
The final `refund` is the actual credited amount after the asset cap.

The real-time reward day changes at **05:00 JST**, independently of game time.
Login windows are `morning` (05:00–11:59), `noon` (12:00–17:59) and `night`
(18:00–04:59 next morning). Each grants up to 30 jade once, at most 90 per reward
day. Midnight does not reopen night. `login` contains `day`, `window`, `amount`,
`claimed`, `nextResetAt` and `windows:[{window,amount,claimed,creditedAmount}]`.
At a full asset cap, `MAGATAMA_CAP` preserves the unclaimed slot. Partial capacity
credits only the available amount and consumes that window. A new request after
claiming returns `LOGIN_BONUS_CLAIMED`; the original request ID returns its
unchanged receipt.

### Premium catalogs and paid rights

Use `?catalog=5` on `/premium`, `/premium/appearance` and
`/premium/supporter-choice`. Catalog 5 returns ten purchasable products plus
`rerollPass` and `supporterRewards`. Catalog 4 retains nine products and these
two benefit objects. Catalog 3 retains its eight-product response;
an omitted catalog retains the oldest three-product response. Reward cosmetics
are included in `appearance.ownedProducts` and may be equipped in `nameplate`,
but are not directly purchasable catalog items.

`reroll-pass-30d` costs 480 JPY including tax, is a one-time payment, and grants
30 real days from verified fulfillment. It has no automatic renewal. Its
snapshot is `{active,expiresAt,dailyLimit:3,usedToday,remainingToday,nextResetAt}`.
Normal checkout is blocked while active. If an already opened payment link
produces another distinct successful payment, its full 30 days are queued after
existing paid coverage; it does not increase the daily allowance. `expiresAt`
includes continuous queued coverage. Repeated webhook deliveries never extend a
term. Refund/dispute/fraud evidence revokes the corresponding right according to
the existing financial hold rules.

Pass sales require all four exact, non-secret environment mappings:
`SENGOKU_REROLL_PAYMENT_LINK_ID`, `SENGOKU_REROLL_PAYMENT_LINK_URL`,
`SENGOKU_REROLL_PRICE_ID`, `SENGOKU_REROLL_PRODUCT_ID`. Missing or malformed
configuration leaves the pass in `preparing`; existing products remain usable.
The URL must be a plain `https://buy.stripe.com/...` payment link. Existing
signed-snapshot API version `2026-09-30.endive` is retained. Both completed and
asynchronous-success checkout events are processed, gated on paid status and
the matching captured-charge evidence. The success page grants nothing.

The 780 JPY monthly `supporter` grants one permanent cosmetic selection per
distinct paid subscription period. `supporterRewards.periods` contains
`{periodId,periodKey,startsAt,endsAt,claimedProductId,choices}`; period IDs are
opaque. POST `/premium/supporter-choice?catalog=4` accepts only
`{periodId,productId,requestId}` and returns the premium snapshot, a receipt and
`idempotent`. The three choices use `supporter-YYYYMM-{flower,moon,star}`.
Cancellation preserves a selected cosmetic; payment reversal removes its
financial entitlement. Existing active paid periods at rollout are eligible;
fully ended periods before migration are not retroactively awarded. Duplicate
invoices for the same subscription/start/end do not create more selections.

Three paid periods may reserve one theme month per account. New supporter
checkout is blocked as `monthly_choices_exhausted` when those three slots are
already allocated. Exceptional fourth payments from old links are assigned the
next theme month with an empty slot inside the fulfillment transaction. Their
paid selection remains claimable immediately. Selecting an item with a prior
selection record fails without consuming another period's choice. The art uses
12 seasonal palettes that repeat annually; the period key identifies ownership.

### Sync integrity and restore boundary

After first use, an account's reward ledger survives imports, device changes,
new stories and world cycles. `/sync` requires server draw statistics/history,
preserves known officer variants, and bounds new jade by the existing monthly,
quest, first-capture and verified-mail earnings. Other server-awarded rewards
are already included in the revision-checked canonical save and are not replayed.
A campaign ID change cannot bypass these checks. A genuine initial new story is
allowed; the outgoing canonical campaign is archived atomically. A known
campaign can be restored against its latest protected canonical state. An
unrecognized progressed import, or a backup that rolls back protected summons,
fails with `SERVER_REWARDS_REQUIRED` and must load the latest cloud save. Pending
choices must be resolved before switching campaigns. The legacy local CPU and
quest simulation is not a general server attestation of every gameplay action.

### Monetization observation

POST `/premium/events` accepts `{event:"shop_view"}` or
`{event:"checkout_start",productId}`. The server records event totals separately
from unique authenticated accounts. GET `/admin/premium/metrics?days=14` is
primary-operator only and accepts 1–90 days, using the same 05:00 JST boundaries.
It returns `fromDay`, `toDay`, `daily`, `totals`, `conversion`, `retention`,
`revenue`, `supporterRenewal`, `playerRetention` and `serverNow`. The original
fields retain their shapes. Daily rows contain `shopViews`, `checkoutStarts`, `fulfilledPasses`,
`paidSupporterPeriods`, `loginClaimAccounts`, `loginClaims`. Totals additionally
contain `uniqueShopAccounts`, `uniqueCheckoutAccounts`, `uniquePaidAccounts` and
`matchedPaidShopAccounts`; period-wide account totals are distinct accounts,
not sums of daily unique counts. Pass fulfillment uses actual confirmation time,
including queued terms. Payment counts exclude currently revoked financial facts.

`conversion:{definition,viewedAccounts,paidAfterViewAccounts,rate}` requires a
currently valid payment with both its Stripe charge creation and its recorded
complete-evidence confirmation at or after the recorded shop view. Both the
view and charge are in the requested period. First observing an older purchase
does not turn it into a new conversion. No confirmation time is inferred from
an older session/invoice timestamp. It does not measure anonymous visitors or
prove that the shop view caused the purchase.
`retention:{definition,cohortAccounts,returnedNextDay,rate,throughDay}` measures
next-day reward claiming after the first login-bonus claim, with only cohorts
whose entire following reward day has ended. Empty denominators return `null`,
not a fabricated zero rate. These aggregates cannot reconstruct earlier activity.

`revenue` contains `{currency:"JPY",taxIncluded:true,definition,dateBasis,
validAmount,validPayments,excludedAmount,excludedPayments,
unclassifiedExcludedAmount,unclassifiedExcludedPayments,byProduct}`. The nine
`byProduct` rows (including zero-valued rows) have `{productId,validAmount,
validPayments,excludedAmount,excludedPayments}`. Amounts come from matched,
captured JPY charge facts, not catalog price multiplied by grants. A payment
intent is counted once across repeated sessions, charges and invoice-payment
joins. Aggregation uses **Stripe charge creation time**, with 05:00 JST days;
this is not the time that all webhook evidence arrived. Currently effective
payments are valid. Complete payment evidence affected by refunds, disputes,
cancel/review blocks or inconsistent associations is excluded at its entire
recorded amount. Unmatched/unpaid evidence is outside both buckets. Association
conflicts without a single product/user but with one consistent amount go to the
unclassified excluded bucket rather than an invented product allocation.
Conflicting amounts cannot establish a payment amount and remain unconfirmed,
outside both monetary buckets; no minimum or maximum amount is substituted.
Total excluded values equal
the nine product sums plus the unclassified bucket. The legacy ledger does not
retain exact refund amounts or processing fees: **never label this accounting
net revenue or exact refunds deducted**. Term expiry or ordinary subscription
cancellation alone does not erase an otherwise valid historical payment.

`supporterRenewal` contains `{definition,graceDays:7,observedSince,
eligiblePeriods,renewedPeriods,rate,throughDay}`. `observedSince` is ISO or null
until payment verification is observed. Payment observation is initialized by
the existing purchase/fulfillment flow, never by an operator report read. The
first time a fully matched valid payment is observed is immutable, including
on webhook retries, later holds/releases and repeated financial snapshots.
Historic confirmation dates are not manufactured. One renewal opportunity is
one user/subscription/start/end period, regardless of duplicate invoice records.
The denominator contains valid paid periods ending within the requested date
range and after observation began, with the full seven-day grace already over.
An ordinary cancellation remains in the denominator. The numerator requires a
valid next period in the **same subscription**, starting exactly at the previous
period's end, with first confirmation no later than that end plus seven days.
Confirmation at the exact boundary counts; one millisecond later does not.
Revoked/held financial evidence is excluded. An empty denominator has null rate.

`playerRetention` contains `{definition,observedSince,dayBoundary:
"Asia/Tokyo 05:00",cohortBasis,segments}`. Both `free` and `paid` segment rows
always exist, with `{segment,label,observedAccounts,d1,d30}`; each period value
is `{eligibleAccounts,returnedAccounts,rate,throughDay}`. A cohort is an account's
**first observed successful authenticated game API request after deployment**,
not its registration date. A previously confirmed, currently valid payment
history at that moment fixes `paid`; otherwise it fixes `free`. Later payment,
expiry or refund does not rewrite the initial segment. New activity is a single
daily row per account; retries/devices cannot multiply it. Public/anonymous
requests, failed requests, payment webhooks and operator-report reads are not
game observations. The program timestamp is fixed by the first real eligible
request, or null if none exists; migration/report reads do not seed it.

First-observation days must lie in the requested `fromDay..toDay` range. D1
requires that the entire following day is over (`first_day <= toDay-2`) and a
successful observed request on exactly day +1. D30 similarly uses
`first_day <= toDay-31` and exactly day +30. A 14/30-day reporting window cannot
have mature D30 cohorts; the UI offers 14/30/60/90 days and defaults to 60.
Return days are not inferred from bonus claims, account creation or billing.
No predeployment activity is backfilled. A bounded per-day cache suppresses
repeat polling writes, while database primary keys enforce deduplication across
isolates. Observation failure cannot fail an otherwise completed game request;
health separately requires the new tables. The metric is observed connected
account revisit, not all-player retention, time played or causal marketing lift.

`node server/test-premium-metrics.mjs` exercises these contracts against the real
Worker and local transactional SQLite, without production or external requests.

## Paid monthly stronghold repair (game v5.0.8)

Personal owned castles and active branches now settle structural repair at each game-month boundary. Repair is limited to 10% of maximum durability per month and to available materials, at wood 5 and stone 4 per 100 recovered HP. Mid-month damage and capacity changes accrue work by elapsed time. Short budgets are divided proportionally across damaged eligible bases. Full, unfinished, fallen and retreating bases do not incur this charge. Fallen-branch reconstruction retains its separately quoted upfront construction price. NPC and shared-conquest recovery explicitly use `recoveryMode:"free"`; shared Kyoto never consumes a staff member's personal repair materials.

Durability records remain version 1 and may also contain integer `repairPendingHP` and `repairRemainder`. A paid `durabilityView` projects pending work without restoring HP or changing stock. `state.repair` is `{version:1,settledTurn,spent:{wood,stone},credit:{wood,stone},recovered:{castles,branches}}`. Recovered maps hold cumulative HP by known base ID; credits hold prepaid hundredths from 0 through 99. Validation enforces `spent.wood*100-totalHP*5===credit.wood` and the equivalent stone equation at rate 4. Historical counters survive renewed damage and branch removal/rebuild. Missing legacy receipts are initialized after freezing the old free-recovery projection at the save's existing timestamp, without retrospective fees.

`income().operatingNet` is used for continuous production and upkeep integration. `repairUpkeep` is the next-boundary material forecast, and `net` includes that forecast. Only monthly settlement debits the repair materials, avoiding a second continuous charge. CPU-defense proof replay includes paid repair using the same budget and timing as the client. Ordinary uploads reconcile paid HP with authoritative structural damage and preserve already accepted receipts; invalid or inapplicable recovery is not allowed to refill a later authoritative hit.

When a sync reply adjusts repair, it may include `repairAdjustment:{version:1,committedRevision,before,after,resources:{wood,stone}}`. `before` is the submitted normalized repair receipt, or `null` for an older save; `after` matches the canonical save. Signed resource values are the **actual inventory difference after the asset cap**, not merely the theoretical difference between cumulative payments. The adjustment and canonical save refer to the same committed revision. A repeated already-settled save is not charged again. The client merges later material spending, building completion and nonoverlapping paid recovery with this receipt; ambiguous overlapping settlements, recovery/damage histories or base ownership changes retain a runtime backup and load the complete canonical save. No new database migration is required.

## Stronghold durability and branch-first officers (v4.9.19)

Castle and branch saves may contain `durability: {version: 1, current, max, updatedElapsedMs}`. Missing legacy records mean full durability at the current level; unbuilt and fallen branches remain at zero. All fields must be finite and within their bounds. Projected DTOs add `ratio` and `recoveryPerMonth`. Repair uses authoritative game elapsed time, at 10% of maximum per 60,000 game milliseconds, capped at maximum. Reads do not write or advance revisions. Growth preserves absolute damage. Only the fortification contribution is scaled, by `0.25 + 0.75 * ratio`.

Resolved destructive sieges persist their damage and `battle.durability` receipt in the same transaction as the battle. Receipts expose `before`, `after`, `damage`, `max`, `breached` and `captured`. A captured castle starts at 25% of its new maximum after any wall-level loss already applied by that battle mode. Protected reward fights and simulation events do not damage their referenced live base. Legacy/stale save PUTs cannot refill already-authoritative damage. The shared conquest stores the optional record in `conquest_castles.durability_json` (migration `0034_stronghold_durability.sql`).

`POST /branches/auto-assign-officers` accepts `{branchId: "all"}` plus the same campaign, deployment sequence, revision and idempotent operation metadata required by other branch mutations. It optimizes active owned branch formations first, including their current commanders and eligible facility governors, then assigns the remaining and displaced officers to governors. The main army and commanders outside the target branches remain reserved. Edo permits one commander per branch; Nijo, Osaka and Nagoya permit two per branch, in manual and automatic assignment as well as save validation. Its `result` contains the existing governor assignment plan plus `branchAssignments`, `branchAssignedCount`, `branchChangedCount`, complete `branchFormations`, and replacement/retention/release counts; authoritative branch state, governor changes, receipts and save revision commit atomically. Manual and branch-only automatic assignment also allow governors to transfer, clearing the old facility appointment in that same transaction. `POST /branches/auto-assign-commanders` accepts either one branch ID or `all` and reconsiders full branches. Its pure plan contains complete `formations`, changed destination `assignments`, `changedCount`, `replacedCount`, `retainedCount`, `releasedCount`, and `changed`. Applying a plan replaces target commander arrays together; it never appends the complete rosters. An already optimal formation returns `ok: true, changed: false` and is safe to retry without moving officers.

## 武将の体力（v4.9.12）

セーブの `state.officerHealth` は、人物IDに対応する体力を持ちます。同じ人物の絵巻ランク間で共有し、別ランクの取得・表示・編成によって再初期化しません。

```json
{
  "version": 1,
  "asOfElapsedMs": 60000,
  "values": { "officer_id": 85 }
}
```

- `values` は所持する人物IDをキーとする0〜100の有限数です。小数は自然回復の端数を保持します。
- `asOfElapsedMs` は回復を反映済みのゲーム内絶対経過時刻です。サーバーで先に戦闘が確定した場合、個別セーブの通常進行より先の時刻になり得ます。
- 旧形式で体力がない人物と、新しく登用した人物は100から開始します。
- 実戦の参加者に勝利15・敗北25の消耗を適用します。既存の戦果キー、受付番号、保存更新番号とともに確定し、同じ結果の再送で重ねて消耗しません。
- 待機中は60,000msあたり10回復します。行軍マーカーに保持した参加者は、軍団を入れ替えても行軍中の回復対象になりません。
- `/sync` PUTでは既存の体力を基準時刻へ投影し、所有武将の復元・防衛の再演と調停します。古いセーブの体力欠落や高い残量をそのまま採用して、確定済みの消耗を戻すことはありません。
- 個人武将が参加しない共有天下統一、イベントで守備力だけを参照する相手、江戸城・京都御所・鹿児島城の報酬戦で保護される守備側には消耗を追加しません。

既存の保存・戦果トランザクションを使用し、この機能に新しいD1テーブルはありません。


Base path: `/api/v1`. UTF-8 JSON, except public avatar image responses. JSON success always includes `ok: true`.
All routes except GET `/config`, GET `/music`, GET `/health`, GET `/online`, GET `/players`, GET `/players/:id/profile`, GET `/world-clock`, GET `/field`, GET `/guild/rankings`, GET `/achievements`, GET `/avatars/:userId`, POST `/session`, POST `/devices/link`, POST `/promotion/event`, and POST `/admin/recover` require `Authorization: Bearer <game-token>`. Administrator recovery requires the original operator registration key in its JSON body instead of an existing game token.

## Promotion event counts and operator report

These routes use the `/api/v1` prefix. They are isolated from game-state projection, background marches and notification delivery. Visiting a promotional page never registers an account or changes a save.

| Method / path | Access | Contract |
| --- | --- | --- |
| POST `/promotion/event` | Public; exact official Origin required | JSON `{event,source}` only; returns `{ok:true,accepted:true}` after its counter is stored. |
| GET `/admin/promotion?days=14` | Current primary operator only | Returns daily event counts and aggregate registration counts for the requested JST calendar range. |

`event` is exactly `landing` or `play_click`. `source` is exactly one of `direct`, `x`, `line`, `youtube`, `press`, `friend`, `discord`, `copy_link`, `share_text`, `native_share`, `english`, `other`. Unknown values, missing fields and additional fields are rejected with HTTP 400 `INVALID_PROMOTION_EVENT`. There is no campaign, URL, referrer, visitor or player identifier input. JSON bodies are limited to 256 bytes; oversize is 413 and non-JSON content type is 415.

The input endpoint accepts only Origin `https://www.kasai-solutions-inc.com` or `https://uni-tadayasu.github.io`, including its OPTIONS preflight. Missing Origin, `null`, development origins and other origins are rejected with 403 `ORIGIN_DENIED`. Origin validation is a browser boundary, not a proof of a human visitor. The endpoint does not authenticate, read cookies or derive an IP scope. Clients should use `credentials:'omit'`, omit Authorization, send asynchronously without delaying navigation, and not automatically retry failed events.

Migration `0037_promotion_aggregate` adds only `promotion_daily(day,source,event,count)`, keyed by day/source/event. Counts increment with one atomic UPSERT. Calendar days are derived from server time in Asia/Tokyo. No raw events, request bodies, IPs, cookies, account IDs or persistent visitor IDs are stored. Two fixed scopes in the existing `rate_limits` table cap accepted traffic at 120 requests per minute and 6,000 requests per 24 hours, across all sources. Windows begin with their first accepted request. Exceeding either limit returns 429 `RATE_LIMITED` with Retry-After; it does not increment the aggregate. These limits protect writes but can cause undercounting during bursts or abuse.

The report's `days` is a single integer from 1 to 90, default 14. Its range includes today in JST, through the current server time. Other query keys or repeated `days` are rejected with 400 `INVALID_PROMOTION_RANGE`. The existing primary-operator authentication and current settings are checked, with SQL-level authorization on every aggregate query and another check before responding. Staff and ordinary players receive 403; missing authentication receives 401. Report reads are capped at 30 per minute using one fixed rate-limit scope.

```js
{
  ok: true,
  timezone: 'Asia/Tokyo',
  range: {from:'2026-11-13',to:'2026-11-26',days:14},
  events: [{day:'2026-11-26',source:'x',event:'landing',count:3}],
  totals: {landing:3,play_click:0},
  accounts: {total:10,createdInRange:2},
  definitions: {events:'…',accounts:'…'},
  limits: {eventsPerMinute:120,eventsPer24Hours:6000},
  serverNow: '2026-11-26T03:00:00.000Z'
}
```

`events` omits zero-count rows; an empty result is `[]`. Event counts are accepted requests, not unique people, real players or completed gameplay. `play_click` records the start-link action, not a successful game session. Reloads, browser storage restrictions, bots and blocked requests may change these numbers. Client tab-level deduplication can reduce repeated events without proving uniqueness. An unavailable or missing collection period is not evidence of zero visitors. The aggregate cannot reconstruct activity before this feature was deployed.

`accounts.total` is the current number of rows in `users`; `createdInRange` counts creation timestamps from the first requested JST midnight through `serverNow`. Both include operator, staff and banned accounts, exclude people who play only on their device, and are not counts of distinct humans. No account identity rows are included in the response.

Missing/unavailable aggregate storage returns 503 `PROMOTION_UNAVAILABLE` for these routes only. The existing game health check deliberately does not require this table. Apply the additive migration with the Worker deployment while preserving existing D1/R2 bindings. `node server/test-promotion.mjs` verifies input and Origin boundaries, atomic increments, quotas, JST day changes, operator authorization and revocation races, anonymous storage, and continued game health when the aggregate table is absent.
No cookies are used. Never put a token or pairing code in a URL. POST/PUT/PATCH/DELETE bodies require `Content-Type: application/json`, including `{}` for an empty body. DELETE `/me/avatar` also accepts no body.

## 送信時の敬語

受信者に目上のプレイヤーが含まれると、サーバーが送信時に日本語の文章を敬語に整え、変換済みの本文を保存・配信します。個人チャットと個人書状では相手本人、同盟チャットと作戦の連絡事項では現在の同盟員、同盟書状では現在の同盟員と元の差出人、加入申請では承認担当者を比較します。謁見で領主が朝廷へ送る文は担当者全員を、担当者からの返信はその領主を宛先とします。運営チャットと直接配布する郵便も実際の宛先を使います。

公開官職は、官職なし、参議、中納言、大納言、内大臣、右大臣、左大臣、太政大臣、摂政、上皇、天皇の順です。同じ官職の領主は公開評価の位階（無位から正一位まで）で比較します。個人・同盟宛ての相手が全員同格以下の場合は送った原文を届けます。世界・朝廷の公開チャット、全員宛ての告知・郵便では公開官職を確認し、官職を持たない送り主以外に保存データのある一般領主が33人以上いれば一律に敬語を使います。音声通話は対象外です。

画面やクライアント側の設定でこの判定は無効にできません。書状で変換後の本文が1,000文字を超える場合、送信は成立せず、HTTP 400 と `POLITE_TEXT_TOO_LONG` を返します。受付番号のある送信を同じ入力で再送した場合は最初の確定結果を返します。書き込み中に位階・所属・宛先が変わった場合は、最新状態で再送してください。

## Common objects

```js
user = {
  id: "u_…", name: "領主名", clan: "織田家",
  guildId: null, guildName: null, guildRole: null, online: true, avatarVersion: null,
  evaluation: {version:1,score:0,maxScore:100000,rankId:"court-0",rankName:"無位",rankIndex:0},
  appearance: {nameplate:null,town:null,badge:null,ownedProducts:[]}
}
// Self identity and authorized management add isAdmin:boolean / isStaff:boolean.
// General user lists and messages omit site permissions.
// guildRole is null, "owner", "officer", or "member".
// online means at least one explicitly foreground device heartbeat is newer than 90 seconds.
// Authenticated reads and save writes alone never make a player online.
message = {id: 1, userId: "u_…", name: "領主名", avatarVersion: null, text: "…", createdAt: "2026-11-21T00:00:00.000Z", evaluation, appearance}
guild = {id:"g_…", name:"…", ownerId:"u_…", ownerName:"…", ownerEvaluation:evaluation, ownerAppearance:appearance, memberCount:1, maxMembers:50, createdAt:"…"}
gift = {gold: 100, rice: 200, wood: 50, stone: 50, magatama: 3000}
error = {ok:false, error:{code:"AUTH_REQUIRED", message:"日本語の説明", retryAfter:5}}
```

`retryAfter` exists only on rate limits. HTTP status is meaningful (400, 401, 403, 404, 409, 410, 413, 415, 429, 500, 503).
All returned timestamps are ISO strings. Treat names, messages, mail, and announcements as plain text, never HTML.

### 公開プロフィールと総大将

`GET /players/:id/profile` は、ゲスト、本人、ほかのプレイヤーに同じ公開プロフィールを返します。`player` の公開項目は `id`、`name`、`clan`、`guildId`、`guildName`、`guildRole`、`avatarVersion`、`evaluation`、`courtOffice`、`appearance`、`commander`、`homeCastleId`、`homeCastleName`、`homeCastleOwnerId`、`homeCastleAppearance` です。`appearance` には本人の公開装備・購入マークを表示し、`homeCastleAppearance` は現在の本拠城主の設定です。本拠を確認できない場合、本拠に関する4項目は `null` です。利用停止・存在しない領主は HTTP 404 `PLAYER_NOT_FOUND` となります。

`commander` は確定した最新のセーブの軍団先頭にいる武将を示し、形式は `{officerId,name,rank}` です。在任中のサブ運営が島津義久Uを先頭に配備している場合だけ、特別肖像用の `deputyExclusive:true` を追加します。この値は現在のサーバーの任命記録から判定し、セーブ内の役職フラグは参照しません。武将名は人物図鑑と一致し、ランクはその武将について現在所有する最高ランクです。軍団の並べ替え・ランクの更新は、セーブが確定した後の取得から反映されます。軍団先頭が空、セーブがない、または確認できない場合は `null` です。古いセーブにはゲームと同じランク移行を適用します。本人の `GET /me` の `user.commander` にも同じ形式で反映します。

ゲスト用の `GET /players?q=…` は領主名の部分一致または完全な領主IDで最大30人を検索します。結果は軽量な公開名簿で、IDから個別プロフィールを開くと総大将を取得できます。ゲストの検索上限はIPごとに1分あたり20回、個別取得は60回です。超過時は HTTP 429 と `retryAfter` を返します。

### Player evaluation and court-rank titles

`evaluation` is the compact current projection `{version:1,score,maxScore:100000,rankId,rankName,rankIndex}` from the shared `GameEngine.publicEvaluation` function. It assigns seventeen ranks, `court-0` (無位) through `court-16` (正一位). The score combines territory/castles, completed facilities, distinct officers and their strongest owned rarities, army/governor assignments, research, prestige and recorded attack wins, and walking progress. A verified Edo castellan holds `court-16` throughout their tenure, including before their first save. The appointed Muromachi lord also holds `court-16`. Both receive the rank's rice bonus and keep their earned evaluation scores. Clients cannot upload an authoritative score or title.

| Player display | Additional field |
|---|---|
| User, online/search/recent-login/staff lists, friends and pending requests, guild members, field home/outpost, chat message | `evaluation` |
| Guild owner | `ownerEvaluation` |
| Achievement author or guild asset receipt/ledger actor | `playerEvaluation` |
| Field relationship target | `targetEvaluation` |
| Field battle participants | `attackerEvaluation`, `defenderEvaluation` |
| Letter `peer`, `sender`, `contextPlayer`; shared construction `startedBy` | Nested `evaluation` |
| Letter message and thread `lastMessage` author | `authorEvaluation` |
| Automatic field-battle mail | `participants:[{playerId,name,side:"attacker"\|"defender",evaluation}]` |

An identity without a saved game receives score `0`. The verified Edo castellan receives 正一位 and an ordinary identity receives 無位. An unreadable saved game or an unavailable historical identity yields `null`; clients hide the unverified badge instead of inventing a demotion. Missing fields from older servers are also not authoritative zeroes. The compact object exposes no resource balances, officer IDs, formations, raw saves, tokens or backups.

The server reads the latest committed normalized save, applies current roles and completed shared staff facilities/castle growth, and projects a pending cycle's retained home and fully conquered regions. This calculation performs no gameplay writes, monthly simulation, reward grants, lease renewal or formation changes. Ordinary personal progress becomes public after save synchronization. One response batches and deduplicates its referenced player IDs; repeated mentions of one player receive one calculated value. No schema migration or saved title cache is required.

Chat GET and letter inbox/thread GET responses additionally include `playerEvaluations:[{playerId,name,evaluation,appearance}]`, even when a message delta is empty. Clients use these entries to refresh already rendered authors. Chat covers recent authors in the selected room's latest 100 messages; a letter thread covers its explicit participants and recent authors in its latest 100 messages, with existing access checks. Neither scans unrelated conversations. Receipt, battle and mail bodies remain immutable; the added evaluation fields describe current titles, including on retries and historical views. A system-mail sender remains the system, while its participant row identifies the two actual lords.

## Identity and public configuration

| Method / path | Body / query | Result fields, in addition to `ok` |
|---|---|---|
| GET `/health` | none | `status:"ready"`, `version:"5.10.1"`, `features` including `adminMusicBroadcast:true` |
| GET `/config` | none | `version:"5.10.1"`, `features` including `adminMusicBroadcast:true`, `announcement:string`, `onlineCount:number`, `clock`, `musicBroadcast`, `serverNow` |
| GET `/music` | none | `musicBroadcast`, `serverNow` (read-only lightweight polling endpoint) |
| POST `/session` | `{name?,clan?}` | `token:string`, `user` |
| GET `/me` | none | `user`, `friends:user[]`, `requests:[{id,name,clan,avatarVersion,evaluation,direction:"incoming"|"outgoing",createdAt}]`, `unreadMail:number` |
| PATCH `/profile` | `{name,expectedName?}` | `user` |
| GET `/players` | `?q=検索語` (name of 2–24 characters or complete player ID) | Up to 30 public search results. Authenticated callers receive user objects and their own entry is omitted. |
| GET `/players/:id/profile` | Public player ID | `{ok:true,player}` with the current commander and public profile fields |

The health read also verifies the trade and moderation tables, without creating or changing them. Names and clan labels have a 24-character limit. Names are unique after Unicode compatibility normalization and case folding.
The distinct clan name **`德川家`** is reserved for authenticated operators and staff. Ordinary players may use **`徳川家`**. An unauthenticated session or ordinary profile request attempting to set the reserved name returns 403 `ADMIN_CLAN_REQUIRED`. Private self and authorized management identities retain `德川家`; general public identities display `徳川家`, while the chosen lord name remains unchanged. The role flags remain separate: staff have Kyoto Gosho and never gain Edo or Ieyasu U from the family label. A dismissed staff identity returns to its backed-up original family; a legacy ordinary reserved label without such a backup is projected as `徳川家`.
If no name is supplied, the server chooses `旅の領主` plus a random suffix.
The 256-bit anonymous game token is a 43-character base64url string. The server stores only its SHA-256 hash. A session-creation token is returned only when creating that identity. Additional per-device tokens are issued through successful pairing or verified recovery of the original operator identity.
Store the token in localStorage and offer an explicit identity JSON export/import for recovery. An exported original token remains valid after additional devices are linked or the operator recovers access. A game save contains game progress; it does not contain the bearer identity and cannot confer operator privileges. An ordinary identity requires a surviving authenticated device or identity-token backup. The sole existing operator can also use its original registration key through `/admin/recover`; the key never transfers operator rights to a new identity.

### Changing the authenticated lord name (3.15.0)

`PATCH /profile` updates only `users.name` and its unique comparison key for the
identity authenticated by the bearer token. Send `{name,expectedName}` using the
currently displayed `user.name` as `expectedName`. Successful responses are
`{ok:true,user}` with the same player ID and the current canonical name,
permissions, guild, evaluation and purchase appearance. Clients must confirm
that the returned `user.id` still matches their active identity before accepting
it, then refresh their current identity and cached participant labels.

As of 5.6.2, registration and profile changes preserve the supplied Unicode
spelling, including compatibility ideographs and variation selectors. They trim
outer whitespace, then require 1–24 Unicode code points. A variation selector
counts toward this existing limit. Display spelling is never normalized to NFC.
Unsupported controls
`U+0000–0008`, `U+000B–000C`, `U+000E–001F` and `U+007F` are rejected. Invalid
input is 400 `INVALID_INPUT`. The unique key uses NFKC and Japanese-locale
lowercasing, so width/case-compatible duplicates return 409 `NAME_TAKEN`.
No name is generated for an empty rename request.

`GET /health` and `GET /config` expose `features.displayNameVariants:true` when
this name-preserving implementation is deployed. Existing stored names are not
rewritten. Comparison keys still use NFKC, and `expectedName` is the exact stored
display string; canonically equivalent but differently spelled expectations do
not bypass a concurrent edit.

The update atomically requires that the stored name still equals `expectedName`
or already equals the requested name. A competing different edit returns 409
`PROFILE_CHANGED`; the UI should reload the current name before asking for a new
change. Retrying the same final name after a lost response succeeds, while an old
retry cannot overwrite a later different name. `expectedName` remains optional
for older clients; new clients should always send it. No request ID or new schema
is required. Different-name attempts share a per-identity budget of 20 per real
minute across linked devices; an unchanged-name retry does not consume that
budget. A blocked budget returns 429 `RATE_LIMITED` with `retryAfter` seconds.

This is an identity-profile edit and does not acquire or require a gameplay
writer lease. It never updates the game save/revision, lease, tokens, player ID,
premium facts, guild membership or financial records. Account BAN and the
commit-time account generation remain enforced, including BAN/unban races.
Client-supplied player IDs or role fields cannot select another account or grant
permissions; the only updated fields are the authenticated account's name/key.

Current names are projected into profiles, guild owners/members, trade parties,
chat authors, letter authors/peers, field relationships and battle participants,
mail participant rows, public achievements, guild ledgers and authorized shared
construction attribution. Stored message bodies, battle/financial receipts and
mail text remain unchanged. Chat/letter `playerEvaluations[].name` refreshes
already cached authors even on an empty delta. A missing historical player has
no invented current name. Display names and their existing evaluation references
share a batched lookup; name-only identities need no game-save normalization.

`node scripts/test-profile-name.mjs` checks normalization, duplicate and concurrent
edits, lost responses, account generations, throttling, current historical labels,
unchanged save/purchase/authentication records and linked devices using local
fixtures only.

## Player photo avatars

| Method / path | Authentication and body / query | Response |
|---|---|---|
| PUT `/me/avatar` | Bearer; `{image:"<raw standard base64>"}` | `{ok:true,user}` |
| DELETE `/me/avatar` | Bearer; no body or `{}` | `{ok:true,user}` |
| GET `/avatars/:userId?v=<avatarVersion>` | Public; optional current version query | JPEG bytes, or JSON error |

Every player, including support staff and the operator, may replace only their own photo. PUT accepts exactly the `image` field; target IDs, filenames, external URLs, data URLs, content types and authority flags are rejected. The browser crops/resizes to exactly **256×256 JPEG**. The server bounds the entire JSON request at 70 KiB and the decoded input at **49,152 bytes (48 KiB)**, requires canonical padded standard base64, and structurally validates 8-bit baseline or progressive Huffman JPEG with one or three components. Incorrect dimensions, unsupported image formats, inconsistent markers/tables/scans, truncation and trailing bytes are rejected. All APP0–APP15 and COM segments, including EXIF/GPS, XMP, ICC, thumbnails and comments, are removed server-side before persistence. This is bounded JPEG structure validation, not a general image transcoder or full entropy decoder. The parser follows [ITU-T T.81 Annex B/E](https://www.w3.org/Graphics/JPEG/itu-t81.pdf).

The returned `user.avatarVersion` is a lowercase 64-character SHA-256 hash of the sanitized JPEG, or `null` when no photo exists. Every API response resolves current photos for referenced players in the same batched projection as names and evaluations. This includes profile/sync, friends and requests, online/search, chat, private/guild letters, guild membership/owners/rankings/treasury, trades, field targets/diplomacy/battle history, system-mail participants, achievements, shared-construction authors and authorized administration/recent-login screens.

| Participant identity | Current photo field |
|---|---|
| `id`, `userId` or `playerId` | `avatarVersion` |
| `ownerId` | `ownerAvatarVersion` |
| `authorId` | `authorAvatarVersion` |
| `targetPlayerId` | `targetAvatarVersion` |
| `attackerPlayerId` / `defenderPlayerId` | `attackerAvatarVersion` / `defenderAvatarVersion` |
| `actorPlayerId` | `actorAvatarVersion` |
| Achievement-style `playerId` + `playerName` | `avatarVersion` and matching `playerAvatarVersion` |

`playerEvaluations` rows also include `avatarVersion`, even when a chat or letter delta contains no new messages. Clients must apply explicit `null` values, so replacement or removal on a linked device clears an old image. Deleted/missing players and currently banned players receive `null` across both public and authorized projections. This read-time projection does not rewrite saved games, stored message bodies or historical financial/battle receipts. No new schema or per-player query is required: current photos are read in batches alongside existing player identity queries.

Responses never carry image bytes, base64, storage keys or metadata. Clients construct a URL from their fixed API base, encoded user ID and version; arbitrary image URLs are not accepted. A version mismatch or deleted/missing photo returns 404 `AVATAR_NOT_FOUND`. Omitting `v` reads the current photo. All successful and unsuccessful reads use `Cache-Control:no-store`; re-uploading the same image hash cannot revive a cached older photo.

Files are stored in the private R2 binding `BUCKET`; D1 `user_avatars` stores only user ID, version, unique object key, MIME type, byte length and update time. Migration `0005_user_avatars` is schema-only. Each upload writes a newly randomized R2 object before a D1 transaction switches the account's metadata; previous-object cleanup never shares a key with a replacement. A failed or uncertain D1 response does not delete an object that may already be current. Delete removes the metadata atomically, then attempts bounded object cleanup. A failed cleanup can leave an unreachable storage object, but cannot expose a deleted photo. Reads verify the current metadata both before and after the asynchronous object read to reject an intervening deletion/replacement.

JPEG responses set `Content-Type:image/jpeg`, `X-Content-Type-Options:nosniff`, `Referrer-Policy:no-referrer` and a restrictive Content-Security-Policy; the existing exact-origin CORS policy applies. Replacing a photo on a linked device changes the same account's version without changing roles, progress or other players' photos. Simultaneous updates use the last committed metadata; they do not require the gameplay writer lease.

PUT and DELETE share a per-account limit of **10 attempts per real ten minutes**. Missing/invalid authentication returns 401; malformed image/body returns 400 `INVALID_AVATAR`; decoded oversize returns 413 `AVATAR_TOO_LARGE`; oversized JSON returns 413 `BODY_TOO_LARGE`; unavailable R2 returns 503 `AVATAR_STORAGE_UNAVAILABLE`; rate exhaustion returns 429 `RATE_LIMITED`. `node scripts/test-avatar-jpeg.mjs` covers the exact shipped parser with seven real JPEG profiles, including Chrome canvas output. `node scripts/test-avatars.mjs` covers the API, ownership, metadata stripping, storage races, failures, deletion, privacy and limits using local D1/R2 doubles. `node scripts/test-avatar-projections.mjs` exercises current-photo replacement/removal through linked devices, all participant surfaces and empty deltas, immutable saved records and BAN/unban projections without external requests.

## Device linking and identity recovery

| Method / path | Authentication and body | Result fields, in addition to `ok` |
|---|---|---|
| POST `/devices/pair-code` | Existing bearer token, `{}` | `code:string`, `expiresAt:ISO` |
| POST `/devices/link` | No bearer token, `{code,deviceName?}` | `token:string`, `user` |

Issue a code on a currently authenticated device and enter it on the second device. The code has 12 characters from a 32-character alphabet, generated with cryptographic randomness. Redemption accepts lowercase letters and optional spaces or hyphens. The code expires after ten minutes, and generating another code for the same identity replaces any prior outstanding code. At most five codes can be issued per identity per ten minutes.

The database stores a SHA-256 hash of the code with a domain-separation prefix, its owner and its expiry; it never stores the plaintext code. Redemption creates a distinct 256-bit bearer token in `user_sessions` and consumes the code in one D1 transaction. Concurrent redemption attempts can produce exactly one successful token. Expired, unknown or already-used codes return HTTP 410 `PAIR_CODE_EXPIRED`. Code-format errors return HTTP 400 `INVALID_PAIR_CODE`.

Link attempts are limited to 12 per 15 minutes per hashed Cloudflare source IP. A shared anonymous bucket is used if that trusted source-IP header is absent. The issuing device, original exported token and other linked devices remain authenticated after linking. The new token identifies the same user ID, so the account's cloud save, guild, friends, mail and server-owned operator role are available on the new device. No registration key is copied to the client or included in a code.

`deviceName` is optional and limited to 64 Unicode characters. Names are private to that identity's sync responses and are not published in the online list. Pairing codes and token exports are secrets intended for the account holder's own devices.

## Recovery of the original operator

| Method / path | Authentication and body | Result fields, in addition to `ok` |
|---|---|---|
| POST `/admin/recover` | No existing bearer required; `{key,requestId,deviceName?}` | `token:string`, `user`, `recovered:true` |

`key` is the exact original `SENGOKU_ADMIN_KEY` value, from 1 to 256 characters. It is compared using the same fixed-size digest comparison as initial registration. `requestId` is a UUIDv4 generated for this recovery attempt and retained across lost-response retries; UUID letter case is normalized. `deviceName` has the same optional 64-character limit as pairing. Unknown fields, including a target player ID or role flags, are rejected with 400 `INVALID_INPUT`.

This route resolves the target only from the existing `settings.adminUserId`, then inserts an additional token hash for that same user into `user_sessions`. It cannot create or change the primary operator, register a new player, change the user's name, update a game save, or invalidate an existing original/paired/recovered token. A fresh guard in the D1 transaction verifies the same primary identity at insertion. An ordinary or staff bearer token alone does not authorize recovery; the original registration key is required on every attempt.

The returned token is a purpose-separated HMAC-SHA256 of the original operator ID and request UUID, keyed by the server registration secret. The database stores only the returned token's SHA-256 hash. Repeating a verified request UUID returns the same token and creates at most one session, including concurrent requests. A new UUID creates a separate device token. A revoked matching session is never reactivated by a retry. The raw registration key, raw recovered token, and request bodies are not logged or stored in a database, URL, cookie or client bundle. Responses are `Cache-Control:no-store`.

Every well-formed attempt, including a successful or duplicate one, consumes a limit of five requests per ten minutes per hashed trusted Cloudflare source IP (or a shared fallback bucket if absent). After verifying the correct key and existing operator, a second limit permits thirty verified requests per real hour for that operator across all IPs. Invalid-key attempts from unrelated addresses cannot exhaust the rightful operator's cross-device allowance. Rejections return 429 `RATE_LIMITED` with `Retry-After`; these limits use real time rather than the game clock. An incorrect key, absent original operator, changed target, or revoked retry returns the same generic 403 `ADMIN_RECOVERY_FAILED` response. A missing configured server secret returns 503 `ADMIN_RECOVERY_UNAVAILABLE`. The public `/config` does not expose operator registration or recovery availability; an authenticated primary operator receives that capability through `/me.management.recoveryAvailable`.

By default, the frontend presents this under **交流 → 引き継ぎ → 運営登録キーで復旧**, using a password input, only on a connected device whose current primary operator role has been verified by the server and whose private management response confirms recovery is available. Ordinary players, staff, guests, unverified identities, and disconnected devices do not automatically receive the form markup. From v5.13.3, a deliberate recovery gesture in settings can temporarily reveal the form on a device whose local identity has been lost. This is only an interface entry: it does not authenticate the visitor, grant a role, disclose the original operator, or replace the server's key verification and rate limits. The reveal is kept only in memory and ends when the recovery screen closes or the account changes. Role loss or identity changes clear the mounted input; submissions without a current permitted entry are rejected before sending a request. Identity files and device linking remain available to all players.

The frontend clears the input immediately, sends the key only in the HTTPS JSON request, and keeps the returned identity in memory for the existing `/me` and `/sync` verification flow. It does not persist a new identity or start synchronization solely because this endpoint succeeds. If cloud progress exists, the user can connect to it; if no cloud game save exists, the user must add an old game save or explicitly confirm use of this device's current progress. Restoring the operator role does not reconstruct unsaved game progress. The existing `pendingRecovery` local transaction marker protects interrupted identity/game imports before sync starts.

This feature uses the existing `user_sessions` schema and requires no migration. Verify it with `node scripts/test-admin-recovery.mjs`; all tokens and keys in that suite are local test values.

## Primary-operator-assisted recovery of the current cloistered Emperor (5.84.3)

| Method / path | Authentication and body | Result fields, in addition to `ok` |
|---|---|---|
| GET `/admin/cloistered-recovery` | Existing primary operator bearer; no query parameters | `target:null\|RecoveryTarget`, `available:boolean`, `serverNow:ISO` |
| POST `/admin/cloistered-recovery` | Existing primary operator bearer; `{requestId:UUIDv4,confirmedPlayerId,confirmed:true}` | `target:RecoveryTarget`, `code:string`, `expiresAt:ISO`, `serverNow:ISO`, `idempotent:boolean` |

`RecoveryTarget` is `{id,name,title:"法皇",homeCastleName:"仙洞御所",hasCloudSave:boolean}`. The target is resolved from the canonical `court_retirement_holders` view with `kind="cloistered-emperor"`, covering both certified succession and interim abdication. Exactly one current, eligible holder must exist. Missing, ambiguous, banned or pending-expelled holders produce `target:null, available:false`. A missing configured server recovery secret makes issuance unavailable; `hasCloudSave` independently reports whether private cloud progress exists. The GET never returns save contents or login credentials.

Only the currently registered **primary** operator may use this feature. Secondary operators, deputy operators, staff, ordinary players and the cloistered Emperor cannot issue codes. A missing/invalid bearer returns 401; a non-primary actor returns 403 `PRIMARY_OPERATOR_REQUIRED`. Unlike `/admin/recover`, this route requires the primary operator's existing authenticated session and never asks the user to copy or send an operator key. Unknown fields, missing explicit confirmation, invalid request UUIDs, or query parameters return 400 `INVALID_INPUT`. Unsupported methods return 405 `METHOD_NOT_ALLOWED`.

`confirmedPlayerId` must equal the current canonical holder's exact ID. It confirms the displayed target rather than selecting an arbitrary account. A changed holder or account authority returns 409 `CLOISTERED_RECOVERY_CHANGED`. A missing configured server secret returns 503 `CLOISTERED_RECOVERY_UNAVAILABLE`. Issuance is limited to five valid attempts, including retries, per primary operator per real ten minutes, returning 429 `RATE_LIMITED` with `Retry-After` when exhausted.

The 12-character code uses the existing pairing alphabet and expires after ten real minutes. Redeem it through the unchanged `POST /devices/link` body `{code,deviceName?}` and the existing connection-code UI. Redemption creates a fresh device token for the same original user ID, preserving all previous tokens, roles, names, bases, inventory and save data. Issuing a new recovery request atomically replaces this target's outstanding unused pairing codes; it does not log out existing devices. Reissuing an ordinary pairing code for the target likewise supersedes the recovery code.

An append-only request receipt stores the primary actor, target, canonical succession/source/ordination, primary-registration timestamp, both accounts' moderation and expulsion generations, a purpose-separated code hash, issue/expiry timestamps and redemption timestamp. Issuance and redemption recheck this exact authority inside the D1 transaction. Actor demotion, changed holder tenure, BAN/unBAN, expulsion/readmission, or deletion invalidate an outstanding code. The private response path rechecks current authority before returning a code and does not run gameplay projection or save reconciliation.

The raw code is deterministically derived with HMAC-SHA256 under the existing server-only secret, bound to the receipt's actor, target, UUID and authority generations; only its normal `pair:v1:` SHA-256 hash is persisted. A lost-response retry using the same normalized UUID returns the same still-unused code and original expiry, with `idempotent:true`. Concurrent retries create one receipt and one active code. A consumed, expired, superseded or secret-rotation-invalidated request returns 410 `CLOISTERED_RECOVERY_EXPIRED` and cannot regenerate a code. Issuance then requires a new, explicitly confirmed UUID. Existing pairing redemption limits still apply, and concurrent redemption succeeds at most once.

Migration `0093_cloistered_account_recovery.sql` adds only the receipt table, index and a cleanup trigger. Permanent account deletion removes receipts owned by either actor or target; the trigger also removes corresponding pairing codes so an orphaned recovery code cannot fall through to ordinary linking. No migration updates player records or existing saves. Health readiness checks require both the new table and cleanup trigger; the public capability flag is `features.cloisteredAccountRecovery:true`. Responses are `Cache-Control:no-store`; raw secrets, codes, bearer tokens and request bodies are never logged. The local-only regression suite is `node server/test-cloistered-recovery.mjs`.

## Shared world clock and repeating calendar

All players, guests and linked devices use one server-owned clock. It continues to accumulate elapsed time while no players are connected. It is independent of any player's browser, identity, saved pause state or writer lease.

| Method / path | Authentication and body | Result fields, in addition to `ok` |
|---|---|---|
| GET `/world-clock` | Public, no body | `clock` |
| PATCH `/world-clock` | Operator bearer token, `{revision,running?:boolean,speed?:1\|2\|4}` | Updated `clock` |

```js
clock = {
  id: "world-v1",
  elapsedMs: 40320000, // cumulative simulated milliseconds; never calendar-wrapped
  running: true,
  speed: 1,
  revision: 0, // increments only when the operator changes the controls
  serverTime: "2026-11-21T00:00:00.000Z",
  calendar: {
    startYear: 1560, yearsPerCycle: 56, monthsPerCycle: 672,
    secondsPerMonth: 60,
    cycle: 2, year: 1560, month: 1
  }
}
```

The `world_clock` table has one row with the fixed primary key `world-v1`. The first clock/config/sync request initializes its real-time anchor, elapsed value zero, running state true and speed one. Concurrent first requests cannot create separate epochs. Initialization is a runtime insert, not migration data. Subsequent requests read the same persisted row, so Worker restarts do not restart the clock.

While running, elapsed time is `base_elapsed_ms + max(0, server_now - anchor_real_ms) × speed`; while paused it is `base_elapsed_ms`. `serverTime` identifies the server instant represented by that result. A client should poll about every five seconds and apply game simulation only through the latest confirmed server elapsed value. It may extrapolate that recent snapshot with a monotonic performance timer for a smooth clock display, but must not commit speculative simulation: a simultaneous operator pause or rate change can invalidate extrapolated time. A disconnected browser must not invent a different world clock. On reconnection, the client applies the difference from the saved checkpoint in bounded simulation batches before allowing new actions. The explicit standalone local mode is separate from this online shared world.

Only the operator can pause/resume the world or select speed 1, 2 or 4. Ordinary players receive HTTP 403 `ADMIN_REQUIRED` for clock controls. A control update first accounts for time accumulated under the old speed, then atomically stores the new base/anchor and increments the revision. This preserves cumulative time across pause/resume and speed changes. The request must include the observed revision and at least one control field. Unknown fields, including attempts to set `elapsedMs`, are rejected with HTTP 400 `INVALID_INPUT`. Concurrent or stale updates return HTTP 409 `CLOCK_REVISION_CONFLICT`. Valid control attempts are limited to 60 per operator per minute.

The displayed calendar repeats **1560 January → 1615 December → 1560 January**. One simulated month is 60 seconds. The display uses `absoluteTurn = floor(elapsedMs / 60000)`, `cycle = floor(absoluteTurn / 672) + 1`, and the month within the cycle. A cycle change keeps absolute time, officers, facilities, technology, stored resources and historical receipts. It settles captured territory, retains fully conquered regions, resets other non-home castles to the initial world and clears prior-cycle NPC/player diplomacy and scouting. The original chosen home is restored; the operator retains protected Edo and the reserved clan/U variant. Castle jobs in released territories are cancelled; jobs and branch defenses in retained regions continue alongside facility, research and home jobs. Internal turns remain absolute and are valid through 999,999,999; treaty/scouting expiry permits a further six turns.

`GET /config` and every successful sync response also include the current `clock`, allowing the first save load to receive the same authoritative time without waiting for a separate poll.

### Save checkpoints and legacy migration

The optional saved field is `state.worldClock = {id:"world-v1",elapsedMs:integer}`. It represents the common-clock instant already applied to that game state, not a second independent clock. `state.turn` must equal `floor(elapsedMs/60000)`, and `state.realtime.elapsed` must equal `(elapsedMs % 60000)/1000` within 0.00001 seconds. Unknown checkpoint authority fields are stripped. Writes normalize the legacy saved running/speed settings from the global clock; imported personal settings cannot control time. Reads preserve those stored fields so an operator clock change cannot change the save fingerprint at the same save revision. Clients use the separate authoritative response `clock` for current running/speed and apply it locally.

A new or imported legacy save without this field remains acceptable for its first migration. The client attaches it to the current common time, retimes relative treaty/scouting expiries and dated history, and keeps resources and jobs without granting rewards for time before that initial attachment. Later checkpoints can be old: the client must process the elapsed difference, including time spent disconnected. The server returns the current clock alongside an old checkpoint rather than silently moving the saved date without simulating its effects.

The server rejects a checkpoint more than 5,000 simulated milliseconds ahead of its current clock with HTTP 400 `CLOCK_AHEAD`. For an established campaign with an active branch ledger or a lord's seat, a prediction that crosses into a future CPU-turn month receives HTTP 409 `DEFENSE_CLOCK_PENDING`. The writer retains its save and revision and retries when that month begins. Predictions inside the current month retain the 5,000 ms tolerance. Invalid clock ID, integer range, turn or fractional phase returns HTTP 400 `INVALID_CLOCK_ANCHOR`. Once a cloud save has a checkpoint, a subsequent PUT without one returns HTTP 409 `CLOCK_ANCHOR_REQUIRED`; the check is part of the atomic save update, so a race cannot downgrade an anchored record to a legacy one. The original saved snapshot stays intact on any rejection.


## Territory settlement and achievement notices

Cycle rewards are **100 magatama + 1,000 gold + 1,000 rice for each non-home castle owned at the closing boundary**. The original chosen home never generates this reward. At each boundary, a region is fully conquered when the player owns every capturable castle listed for that region. Edo, Kyoto Gosho and Kagoshima are excluded from this completion test and do not gain any new ownership entitlement. The chosen home (Edo for the operator) and all castles in completed regions survive with their castle levels, garrisons, walls, durability and applicable castle/branch jobs. Other holdings return to their initial ownership and development. Completion is evaluated again at the next boundary: losing one required castle makes that region ineligible for the next inheritance. Retained castle IDs stay in `captureRewards`, preventing another first-capture payout for losing and recapturing them. Local treaties, scouting and player-field diplomacy from before the new boundary end. Account identity, roles, guild membership/treasury, officers, technology, resource balances, gift receipts and historical achievements persist. Normal resource caps still apply.

`state.cycle = {index, home, latestReward, retainedRegions}` is canonical server metadata. `retainedRegions` is a definition-ordered, unique list of Japanese region names inherited at the start of this cycle. It records that boundary; it does not restore later lost castles or permanently unlock a region. Legacy saves without the field normalize to an empty list. Same-campaign uploads must preserve the canonical list and receive `409 REGION_INHERITANCE_REQUIRED` if they omit or change an established inheritance. This prevents a pre-feature client from silently replacing the retained map with its old home-only reset. A new campaign clears the history. Voluntary Kyoto admission explicitly clears it and releases inherited holdings, while retired-campaign checks prevent the old campaign from restoring them. `index` is a zero-based internal epoch and is not shown as a numbered cycle in the UI. `home` remembers the original starting base even if the campaign temporarily relocates after losing it. `latestReward` is null or `{cycle,captured,gold,rice,magatama}`. Server `player_saves.cycle_index` and `cycle_home` govern subsequent uploads; clients cannot roll these back, supply a new grant, or replay a prior cycle's reward via an old snapshot. A deliberately fresh campaign may select a new eligible home within the same cycle. Existing client-authored/imported game saves remain the game's trust boundary; this is transaction-safe accounting, not a claim of comprehensive anti-cheat validation of every resource or conquest.

At rollout, `settings.cyclePolicyStart` anchors the current epoch on normal world-clock, sync or public field/ranking traffic. Older saves begin participating in the current epoch without retroactive rewards for previous loops. Legacy saves with fractional phases receive a consistent integer-millisecond clock anchor. Offline catch-up uses the exact deterministic client engine and officer data, including continuous income, construction and research completion, seeded CPU decisions and defeat. Work is bounded to 86,400 simulated seconds per settlement call and at most two newly closed cycles; a very old account continues across later calls. Each newly closed cycle rewards the non-home territory actually owned at that boundary, including inherited territory. The per-cycle receipt remains unique; retries do not pay the same cycle again. Territories outside completed regions disappear after their first reset.

The settlement batch checks the observed save revision, prior cycle, current clock-control revision, operator entitlement, and **the writer lease at commit time**. An explicitly authorized writer is bound to its device; lazy reads may commit only while no active writer owns the save. Taking over or acquiring a lease during calculation prevents the old operation from committing. The new save, per-cycle `cycle_receipts`, achievement rows and expired player relations commit atomically through one private nonce. A failed statement rolls everything back. Duplicate calls or lost-response retries return the already-settled snapshot without another grant.

Active writers stop at the boundary minus one millisecond, block mutations, persist/flush that final checkpoint, then call `refresh({settleCycle:true})`. The cloud coordinator flushes pending changes and sends POST `/sync/settle` with the current device/revision; this also handles an unchanged final checkpoint. Ordinary `/sync` and `/field/me` read polls do not settle an active writer's unflushed state. PUT `/sync` accepts a valid final pre-boundary checkpoint before settling it. All own-action routes check the caller's writer/revision before attempting settlement; another player's active writer is left to finish its own checkpoint. Public field actions wait while such a target is pending. Expired/offline accounts settle lazily. Public field, compact owner, evaluation and guild-rank projections retain completed regions from the committed ownership snapshot and omit other stale captured holdings, without simulating months or mutating the save. `CYCLE_SETTLEMENT_REQUIRED`, `CLOCK_REWIND`, `REVISION_CONFLICT` and `LEASE_REQUIRED` require refreshing the canonical snapshot. The settlement endpoint permits 60 attempts per account per real minute.

GET **`/achievements?limit=20&cursor=<opaque>`** is public. `limit` is 1–50, and the optional bounded opaque cursor uses newest-first keyset pagination. It returns:

```js
{
  ok:true,
  events:[{id,playerId,playerName,clan,kind,title,detail,targetId,targetName,value,occurredAt}],
  nextCursor:null,
  serverNow:"2026-11-21T00:00:00.000Z"
}
```

Events come from accepted saves or authoritative settlement transitions: first occupation of a particular castle in an epoch, 3/10/30/50/100 held castles, unification, facility levels 1/4/8/16/24/32, research levels, claimed goals, and nonzero territory settlement rewards. Server-side catch-up completions use the same event path. First imported/uploaded saves do not fabricate a historical stream. Event keys deduplicate replayed saves, recaptures of the same castle within an epoch and repeat milestones. Event insertion is in the same conditional transaction as the accepted state; rejected/conflicting writes cannot publish. Names/clans are projected from the current public identity. No last-login times, email, device, session, private resource totals, guild ledger or recipient-only mail is exposed. Treat all returned text as text content. The UI polls only while visible, roughly every thirty seconds, and can load older notices.

The checked-in `worker/game-engine.js` matches the frontend `engine.js` exactly; `worker/game-officers.js` differs only by replacing the browser `window.` global with `globalThis.`. After shared gameplay edits, run `node scripts/sync-game-runtime.mjs <absolute frontend dist>` and check parity. `node scripts/build.mjs` concatenates those modules and the API into a single Worker ESM; no Node APIs or packages are used at runtime. `node scripts/test-world-cycles.mjs` covers atomic settlement, dirty-writer/read races, takeover, offline projection, repeated cycles, old imports, fractional checkpoints, public events, rollback and operator/demotion restrictions using local fixtures only.

## Automatic cloud saves and writer lease

Every identity has one persistent game snapshot and a monotonically increasing numeric revision. Saves are isolated by the authenticated user ID; a client-supplied user ID cannot select another account's record. Before the first saved snapshot, `save` is `null`, `revision` is `0`, and `updatedAt` is `null`.

All four routes return this snapshot shape on success:

```js
{
  ok: true,
  user,
  save: {
    game: "sengoku-tento", version: 2, savedAt: "2026-11-21T00:00:00.000Z",
    state: { /* validated version-2 game state */ }
  }, // or null before the first save
  revision: 1,
  updatedAt: "2026-11-21T00:00:00.000Z", // server commit time, or null
  writerDeviceId: "document-device-id", // or null
  writerDeviceName: "パソコン", // or null
  leaseExpiresAt: "2026-11-21T00:00:30.000Z", // or null
  serverTime: "2026-11-21T00:00:00.000Z",
  writable: true,
  entitlements: {edo: false, ieyasuU: false, kagoshima: false, shimazuU: false},
  staffBase: null, // current staff receive the separate shared base DTO below
  maintenanceAuthority, // private troop totals and sealed timeline; see upkeep section
  clock // current shared world clock, as specified above
}
```

| Method / path | Body / query | Behavior |
|---|---|---|
| GET `/sync` | `?deviceId=…` (optional) | Reads the authenticated account's snapshot without acquiring or renewing a lease. |
| POST `/sync/lease` | `{deviceId,deviceName?,takeOver?:boolean}` | Claims an empty or expired lease, renews the same device's lease, or explicitly takes over when `takeOver:true`. |
| POST `/sync/release` | `{deviceId}` | Releases only the matching holder's lease. Another device's release is a harmless no-op. |
| PUT `/sync` | `{deviceId,revision,maintenanceRevision,save:object}` | Saves only when the save and private troop-ledger revisions match and this device still holds an unexpired lease; increments save revision and renews the lease. A boundary settlement can additionally increment revision. |
| POST `/sync/settle` | `{deviceId,revision}` | Active writer explicitly finalizes a cycle after flushing its last pre-boundary save; returns a full sync snapshot. |

Device IDs use ASCII letters, digits, `_` or `-`, with a maximum length of 90 characters. Use a fresh ID per browser document so two tabs are independent writers. A linked identity can have several connected devices, but only one device advances and writes the game at a time. `writable` is true only if the requested device is the current holder and the lease has not expired. Server timestamps allow a client to compute the remaining duration without trusting its local wall-clock offset.

A lease lasts 30 seconds. Successful lease acquisition/renewal and successful save writes extend it. Reading, online heartbeats and unrelated authenticated operations do not. A competing lease request returns HTTP 409 `LEASE_HELD` unless the user explicitly requests takeover. The client should read the latest snapshot after a conflict and offer an explicit “この端末でプレイ” action; background polling must not set `takeOver:true`.

Save writes use a single SQL `UPDATE … WHERE user_id=? AND revision=? AND writer_device_id=? AND lease_expires_at>? RETURNING …`. If its condition fails, the server does not change the stored snapshot. An absent, expired or displaced writer lease returns HTTP 409 `LEASE_REQUIRED`. A stale revision with a valid holder returns HTTP 409 `REVISION_CONFLICT`. Two writes of the same revision cannot both succeed. After an uncertain network result, read the current revision rather than blindly overwriting it. A release does not delete progress or reset its revision.

The client polls snapshots every five seconds while the document is visible, schedules a save about one second after local changes, renews its lease at least every ten seconds while active, and heartbeats presence every twenty seconds. It pauses progression when the lease or network is unavailable and preserves a local recovery copy before replacing conflicting local progress. These intervals describe the client integration; the server enforces the lease and revision checks independently. Synchronization is automatic polling, not a claim of instantaneous delivery or uninterrupted operation during network loss.

`PUT /sync` has a two-MiB streamed request-body limit, including its JSON wrapper. Other bodies remain limited to 16 KiB. The server validates the game's version-2 schema, including the 256 officer IDs, 129 castle records, 64 facilities, resource ranges, officer variants, jobs, armies, governors, timers, receipts and battle data. Only known fields survive normalization; imported `isAdmin`, `role` or other authority flags are not trusted. Invalid data returns HTTP 400 `INVALID_SAVE`. The returned save is the normalized canonical content, so clients must accept normalization without erasing actions made while a save request was in flight. Each identity is limited to 120 lease requests and 120 save writes per minute, with independent counters.

### 兵・施設の維持費と私有の外部兵台帳

維持費はゲーム内の月額で、通常の4資源の生産額から差し引きます。1倍速では60秒が1か月です。エンジンは経過秒数に比例して徴収し、端数を `realtime.incomeRemainders` に繰り越します。月の変わり目で同じ費用を重ねて引くことはありません。残高は0未満にならず、勾玉・威信は維持費の対象外です。

兵糧を理由とする減兵は、月次判定時の所持兵糧が0で、兵糧収支も赤字の場合だけ行います。所持兵糧が残っている間は、兵糧収支が赤字でも兵糧による兵数上限を適用しません。金銭収支の赤字による従来の減兵と、月初に1回だけ判定する時機は継続します。生産・費用、月次の出来事、到着処理を反映した後の残高で判定し、月途中に兵糧が0になっても次の月次判定まで兵糧を理由に減兵しません。通常の同期、旧形式の保存、オフライン経過の計算も同じエンジン規則を使います。すでに成立した月次の支拠点減兵記録は、その後に兵糧を補充しても取り消さず、再保存で二重に適用しません。`/health` は `features.riceStockUpkeep:true` を返します。新たなデータベース移行はありません。

| 項目 | 金銭／月 | 兵糧／月 | 木材／月 | 石材／月 |
|---|---:|---:|---:|---:|
| 現在の所有兵総数 `N` | `ceil(N × 0.04)` | `ceil(N × 0.12)` | 0 | 0 |
| 対象施設・城郭の完成レベル合計 `L` | `2 × L` | `L` | `L` | `L` |
| 従来の所有城の基礎維持費（城数 `C`） | 0 | `60 × C` | 0 | 0 |

兵数は本隊、非同盟集結の進軍兵、個人所有城の実守備兵、支拠点の実配置兵、帰還待機の兵、忍者・足軽の保有分、サーバー台帳にある外部保有分を合算します。支拠点や本城への派生した守備支援、同盟員から受け入れた兵、スタッフの共同京都御所の城兵を個人兵として重複加算しません。施設の完成レベルは城下の64施設・個人所有城郭・稼働中の支拠点本体と内部施設です。未完成の予約分を含めず、支施設の完成時刻も尊重します。城数分の既存兵糧費は施設費の内訳に1回だけ含めます。

外部所有兵の正本は、現在の戦役の `vacant_garrisons`、本人が送った保留中交易の兵と本人宛て未受取 `trade_deliveries`、本人の未受取・未引退 `alliance_units` です。取消や脱退だけで所有兵を無償維持へ切り替えません。大会用の `conquest_*` は通常戦役の個人兵とは別です。

追加移行 `0033_external_troop_upkeep` は `external_troop_current_counts`、`external_troop_accounts`、`external_troop_snapshots` を追加します。既存の本人兵は移行時の共通時間で初期記録を作り、それ以前の外部兵維持費は0です。空城・交易・同盟の増減は、元の資産・兵変更と同じ操作台帳の条件を使うトランザクション内で最終合計を記録します。同じ確定操作の再送は新たな増減を作りません。

本人の同期応答には次の私有メタデータを含めます。公開プロフィール、領主一覧、他プレイヤーの情報には含めません。

```js
maintenanceAuthority = {
  version: 1,
  campaignId: "現在の戦役ID",
  activatedElapsedMs: 100000,
  revision: 3,
  asOfElapsedMs: 180000,
  baseline: {elapsedMs:100000, vacant:500, trade:250, alliance:1000},
  changes: [{elapsedMs:150000, vacant:750, trade:0, alliance:1000}]
  // hasMore:true は履歴を分割して返した場合だけ存在
}
```

`baseline` は保存済み時刻以前の最後の合計、`changes` はそれ以後の変化です。同一時刻の複数確定は最後の版を使い、時刻順に返します。発行した `asOfElapsedMs` までを確定し、後続の変化で既確定区間を書き換えません。クライアントはこの時刻と共有時計の確認済み時刻のうち早い方まで進めます。通常の5秒同期で区間を延ばし、後日の通知で残高を巻き戻しません。長い履歴は最大10,000変化ずつ送り、`hasMore:true` の間は途中の保存と次の取得を続け、通常操作を待機させます。サーバーの履歴は切り捨てません。

`PUT /sync` の `maintenanceRevision` は、現在のエンジンへ適用済みの認証された台帳の版を指定します。初期保存で台帳がまだない場合を除き、欠落・不一致は409 `MAINTENANCE_REFRESH_REQUIRED` となります。最新の同期応答へ置き換えてから再試行し、旧クライアントでは画面の再読み込みを案内します。保存中に外部保有数や確定時刻が変わった場合も、古い前提のまま確定しません。ファイルの `maintenanceAuthority` や任意の外部兵数は信頼せず、サーバーは元の台帳から投影します。

すでに保存した時刻より古いチェックポイントは409 `CLOCK_REWIND`、発行済みの `asOfElapsedMs` より先の保存は409 `MAINTENANCE_REFRESH_REQUIRED` で拒否し、保存・資産・台帳を変更しません。接続中のファイル読込にも、その時点の本人・戦役に対する認証済み台帳を使用します。異なる戦役、履歴の対象外の古い保存、読込中のアカウントや権限変更では現在の保存を保持します。

### Operator assets and restoration

The sole authority is `settings.adminUserId`, established by the existing one-time `/admin/claim` flow. Every authenticated request resolves the current role from the server; the save file, device name, browser settings and request body cannot grant it. `entitlements.edo` and `entitlements.ieyasuU` are both true only for that identity.

General-player writes containing `home:"edo"`, ownership of Edo under their own clan, or the variant `of_b0616adde162:U` are rejected with HTTP 403 `ADMIN_ENTITLEMENT_REQUIRED`. Other ranks of that officer remain usable. A general player completes unification over 126 eligible castles; staff and the operator each have 127 available because the other reserved base is excluded.

For the operator, reading or writing a valid save idempotently includes Tokugawa Ieyasu (`of_b0616adde162`) and its U variant, fixes `state.clan` to the reserved `德川家`, and fixes the home at Edo (`home:"edo"`, `castles.edo.owner=state.clan`). Only castles owned by the save's previous clan are renamed; ordinary `徳川家` NPC holdings are not automatically added when the previous clan was different. An older operator save based elsewhere moves to Edo while retaining its former territory, resources and collection. On each authenticated read or write, all 64 town facilities and the Edo wall take level 256. Personal facility orders are retired at MAX. On that initial move only, each of Edo's troop, wall and castle levels becomes the maximum of its old value and the former home's value. A pending Edo castle job is adjusted to the next level, or completed/removed if Edo is already level 64. Research, branch and other castle jobs retain their remaining time. Edo is included once in `captureRewards`; repeated restoration never replenishes troops or duplicates rewards. Both the client and backend enforce this same deterministic migration, and the public field always locates an operator at Edo. No extra restore endpoint or second administrator-registration key is required on linked devices.

If an account has a previously stored operator save but is no longer the operator, reads remain recoverable: Ieyasu U becomes SSS; Edo ownership and its castle jobs are removed; Edo as the home is relocated to the clan's usual owned home or another owned castle. For an Edo-only campaign its castle level and garrison move to the clan's original home, preserving the rest of the progress. This read-time migration does not increment the stored revision or renew the lease. The next write is still subject to full general-player validation. There is no public role-reassignment endpoint.
When that legacy save has `clan:"德川家"`, read migration first neutralizes ordinary `徳川家` NPC holdings, then renames the old reserved holdings to ordinary `徳川家`. This preserves the old ownership set; it never grants the whole ordinary Tokugawa territory. Any now-self treaty is removed. A new ordinary save with the reserved clan is rejected with 403 `ADMIN_CLAN_REQUIRED`, regardless of imported role flags. The first-start UI excludes Edo, Kyoto Gosho, Nijo, Osaka and Nagoya, while existing ordinary saves at Nijo/Osaka/Nagoya remain valid; the sync API does not treat a historical imported home as proof of a new-start selection. Edo stays operator-only in every save and cannot be captured, but real-player reward battles are available on the shared field. Field summaries include `majorCity:boolean` for these five homes. `node scripts/test-clans.mjs` verifies the character distinction, migration, ordinary metropolitan save compatibility and Edo reward-battle invariants.

## Global online player list

| Method / path | Authentication and body / query | Result fields, in addition to `ok` |
|---|---|---|
| POST `/presence` | Bearer token, `{deviceId,deviceName?,online:boolean}` | `user`, `onlineWindowSeconds:90` |
| GET `/online` | Public, `?cursor=…&limit=…` | `players:user[]`, `total:number`, `nextCursor:string|null`, `onlineWindowSeconds:90` |

Send `online:true` every twenty seconds only while the game document is visible. Send `online:false` when hidden, leaving or disconnecting when possible. A player is online if any device for that identity has an explicit true heartbeat newer than ninety seconds. The boundary is strict: exactly ninety seconds old is expired. Closing a tab without a final heartbeat therefore clears naturally within that window. Multiple devices are deduplicated into one player; hiding one does not hide a second visible device.

`/online` returns public user ID, display name, clan and public guild information without management roles with `online:true`. It never returns tokens, pairing codes, IP addresses, device IDs/names or per-device activity times. It is sorted by user ID and paginated with an opaque user-ID cursor. The default page size is 50; `limit` accepts 1 through 100. `total` covers all currently online identities, and `/config.onlineCount` uses the same presence rule. Pagination is a current live view, so presence changes between pages can change the total.

`GET /me`, chat, sync reads and other background authenticated requests do not create presence. Foreground presence writes are limited to 180 per identity per minute. Per-device presence records older than 24 hours are removed on that identity's next presence update; this cleanup does not touch sessions or cloud saves.

## Shared player field, city battles and diplomacy

The shared field projects real cloud-saved players onto their home castles and their owned Nijo, Osaka and Nagoya holdings. A target belongs to a **player ID and castle ID**. Multiple players at the same historical castle remain separate selectable accounts; this API does not establish one exclusive worldwide owner for each historical castle. An identity without a cloud save has no field target. NPC campaigns remain separate from these player battles and alliances.

| Method / path | Authentication and body / query | Result |
|---|---|---|
| GET `/field` | Public; optional bearer token; `?cursor=…&limit=…` | `{ok,players,targets,total,nextCursor,clock,rules}` |
| GET `/field/me` | Bearer token; optional `?deviceId=…` | `{ok,self,revision,clock,rules,attack,relationships,battles}` |
| POST `/field/attack` | Bearer token; `{targetPlayerId,targetCastleId?,troops,tactic,requestId,deviceId,expectedRevision}` | Full current sync snapshot, plus `{battle,idempotent}` |
| POST `/field/diplomacy` | Bearer token; `{targetPlayerId,action,requestId,deviceId,expectedRevision}` | `{ok,relationship,idempotent,clock}` |

Both POSTs require the acting identity's unexpired writer lease and exact cloud-save `expectedRevision`. The client catches up to a confirmed world clock, flushes local changes, suspends local mutations during the request and applies the authoritative snapshot before reporting completion. A stale defender PUT cannot overwrite a raid or capture because its revision has changed. Unsent local edits are preserved as a recovery backup rather than silently resubmitted over an incoming battle.

### Public and private field objects

```js
fieldPlayer = {
  playerId:"u_…", name:"領主名", clan:"織田家",
  homeCastleId:"kiyosu", homeCastleName:"清洲城",
  targetCastleId:"nijo", targetCastleName:"二条城", isHome:false,
  battleMode:"capture", capturable:true, majorCity:true,
  level:48, keepLevel:32,
  defenseTroops:3750, defensePower:4600,
  armySummary:{officerCount:3,rankPower:1.08},
  self:false, online:false, evaluation, appearance,
  relationship:"neutral", // self | allied | incoming | outgoing | neutral
  protectedUntilElapsedMs:0, attackable:true, attackReason:""
};
attack = {
  ready:true, reason:"", availableTroops:5000, minTroops:300, maxTroops:5000,
  command:3, rice:50000, cooldownUntilElapsedMs:0, remainingCooldownMs:0
};
relationship = {
  targetPlayerId:"u_…", targetName:"相手の領主", status:"incoming",
  expiresElapsedMs:600000, remainingMs:600000,
  proposedBy:"u_…", revision:0
};
```

GET `/field` sorts and paginates **players** by an opaque player-ID cursor, with a limit from 1 to 100 (default 50). `players` remains one home entry per player and `total` remains the player count. `targets` expands the same page to each home plus owned Nijo/Osaka/Nagoya, without duplicating a home. Clients must key selections by `playerId` and `targetCastleId`, use the returned cursor, and not infer a player count from `targets.length`. At a cycle boundary, pending settlement projects the restored home plus fully conquered regions, including retained branch defenses; released holdings are not attackable. An active writer still has to complete settlement before attacks can resolve against that player.

Only public names, display clan, home/target, development levels, aggregate defense, current presence, evaluation and cosmetic appearance are exposed; site roles are omitted. There are no private balances, saves, devices, tokens, pairing codes or IPs. A guest sees neutral relationships, `self:false` and `attackable:false`. Optional authentication supplies the requester's relationships and eligibility. Internal combat permissions still come from server-owned operator and staff records. Protection from **capture** belongs to Edo and Kyoto Gosho; an operator's or staff member's other three metropolitan holdings can still be captured.

`level` is the target's castle level: Kyoto Gosho up to 128, Edo up to 64, Nijo/Osaka/Nagoya up to 48, other castles up to 32. Home artwork uses the independent completed `keepLevel` from personal `state.buildings.keep`, or authoritative shared `staff_base.buildings.keep` for Kyoto Gosho. The operator role takes precedence over staff membership. Missing or invalid home keep levels project as 1; ordinary keep levels are floored and bounded to 1–32. The operator home projects level 256. Sento and Muromachi project their respective private keep levels up to 200. A missing shared value never exposes personal keep development. Holdings use their castle development for artwork, bounded to the final stage 32. Facilities persist across territory cycles.

GET `/field/me` is private to the authenticated identity. `self` and `revision` can be null without a saved base. `attack` contains only that identity's available troops, commands and rice; another writer device makes `ready:false`. `relationships` includes only that identity's live proposals/alliances, and `battles` contains its newest 20 player battles. A query cannot select another identity's private history.

### Battle rules and result

All clients receive these capabilities and rules:

```js
rules = {
  minTroops:300, maxTroops:100000000, fullArmyAttacks:true, commandCost:1,
  foodBase:150, foodPerTroop:0.3,
  attackCooldownMs:60000, defenderProtectionMs:60000,
  proposalLifetimeMs:600000, allianceDurationMs:360000,
  maxLootPerResource:50000000, maxLootFraction:0.5,
  lootPolicy:"half-resources-v1", lootFraction:0.5,
  maxDefenderLossFraction:0.1,
  targetCastles:true, specialBaseBattles:true,
  captureCastles:["nijo","osaka","nagoya"],
  uncapturableCastles:["edo","kyoto_gosho","kagoshima"],
  victoryRewards:{gold:0,rice:0,wood:0,stone:0},
  tactics:[
    {id:"balanced",name:"正攻法",food:1,modifier:1,loss:1},
    {id:"assault",name:"総攻撃",food:1.25,modifier:1.18,loss:1.35},
    {id:"siege",name:"包囲戦",food:1.65,modifier:0.97,loss:0.8},
    {id:"ambush",name:"伏兵",food:1.1,modifier:1.06,loss:0.95}
  ]
};
```

An attack costs one command and `ceil(troops × 0.3 × tactic.food) + 150` rice. It needs a safe integer of at least 300 troops, up to the actor's entire available main army (the existing per-asset limit is 100,000,000), and a confirmed world-clock checkpoint at most 15 simulated seconds old. Self, active allies, unavailable targets, protected defenders and a paused world are blocked. Attack cooldown and defender protection each last 60 simulated seconds, including a repelled attack. Deadlines use monotonic world `elapsedMs`, so device clocks and calendar wrap cannot shorten them. Kyoto Gosho's protection is shared across its staff defenders. Offline opponents are eligible using their most recent persisted save.

Since v5.43.0, `attack.availableTroops` is the saved `state.troops`, and `attack.maxTroops` is that same amount bounded only by `GameEngine.ASSET_CAP`. Separate garrisons, dispatched units and already reserved marches are excluded. The client can select this exact count with **全兵投入**; insufficient rice rejects the request without silently reducing troops. The single-active-march lock, departure reservation, arrival loss/occupation allocation and idempotent cancellation/refund apply to the full amount. Migration `0079_field_full_army` preserves all existing reservations and receipts while allowing field/rally records through the asset limit; native campaign/roaming records retain their existing 1,000,000 schema bound. Health reports `features.fullArmyFieldAttacks:true` only after verifying the new schema.

The field military advisor compares the current selection, the policy recommendation and the best legal full-force tactic. It displays predicted chance/loss, rice and remaining reserves, includes verified inherited military effects, and revalidates an adopted plan before the separate departure confirmation. Enemy reinforcements, changes during travel and tactic-specific reductions to the published defense remain outside that approximate forecast.

The server derives combat strength from saved troops, morale, research, castle/wall development, tactics and equipped officers' strongest owned ranks. Rank multipliers for D/C/B/A/S/SS/SSS/U are 0.90/0.95/1/1.08/1.16/1.25/1.35/1.50, averaged over the army; an empty army uses 0.75. Home defense includes its garrison, 45% of mobile troops and a fixed 200-point base. A metropolitan holding uses its garrison, 18% of mobile troops and its own wall. Kyoto Gosho uses authoritative shared castle/wall levels. Siege reduces wall effectiveness. Win chance is bounded to 5–95% and resolved using server cryptographic randomness. Client-supplied results, strengths, rewards, losses and role flags are rejected.

| Mode | Target | On a victory |
|---|---|---|
| `reward` | Actual operator Edo, staff Kyoto Gosho or deputy Kagoshima | Transfer half of each defending player resource, limited by receiver capacity. The defender save/revision changes. Ownership, defending troops and facilities remain protected. |
| `capture` | Explicitly selected, player-owned Nijo/Osaka/Nagoya | Transfer that player's city into the winner's campaign and remove it from the defender's ownership. The winner retains its home. The same half-resource loot and ordinary bounded troop-loss rules apply. |
| `raid` | Other ordinary player home; legacy home-only requests | No ownership transfer. The same half-resource loot and bounded troop losses apply. |
| `branch` | Selected intact branch of a player base | Mark the branch fallen, cancel its unfinished work and transfer half of each owner resource. Parent ownership and troops remain protected. |

The attacker's loss is bounded to 35% of the sent force. For raid/capture, the defender loses at most 10% of mobile troops and 10% of the target garrison. For every player-target victory, each gold/rice/wood/stone transfer is `min(floor(defenderBalance * 0.5), 100000000 - attackerBalance)` after ordinary time settlement and expedition costs. Capacity overflow remains with the defender. The same amount is credited and debited atomically; losses transfer zero. Magatama is excluded. Combat power never discounts this reward. `loot` records the actual transfer, `rewards` contains four zero values for compatibility, and `lootCapacityLimited` indicates whether any half-share could not fit. CPU and event rewards retain their existing rules. Expedition rice is consumed. On a newly owned city capture, 15% of the surviving sent troops are assigned as its garrison and deducted from mobile troops; the remainder returns immediately. No extra troops are created.

If the captured city was the defender's home, it retreats to an ordinary castle and updates both the saved cycle home and database cycle-home anchor atomically. Officers, army, governors, buildings, research and other campaign progress survive. The lost city's castle upgrade is removed or carried to the fallback home when valid; unrelated jobs remain. A player who already owns that historical city retains its existing higher castle development and valid upgrades. Staff personal campaign backups are updated with committed capture progress so a later dismissal cannot restore the lost holding. A newly owned city becomes a public holding target and can be attacked again.

Omitting `targetCastleId` preserves the previous home-only **raid** semantics for the three capturable cities. Explicit selection is required for capture. The semantic request hash distinguishes the absence of a target castle from its explicit value. New clients require `targetCastles`, `specialBaseBattles` and an explicit `reward`/non-capturable DTO before offering Edo or Kyoto Gosho attacks; an older server response cannot be interpreted as permission.

```js
battle = {
  id:"fb_…", requestId:"client-uuid", attackerPlayerId:"u_…", attackerName:"…",
  defenderPlayerId:"u_…", defenderName:"…", castleId:"nijo", castleName:"二条城",
  battleMode:"capture", won:true, tactic:"balanced", troops:3000, attackerLost:300,
  defenderLost:{troops:120,garrison:150}, foodCost:1050,
  loot:{gold:25000,rice:20000,wood:15000,stone:10000},
  lootPolicy:"half-resources-v1", lootFraction:0.5, lootCapacityLimited:false,
  rewards:{gold:0,rice:0,wood:0,stone:0},
  capture:{captured:true,castleId:"nijo",castleName:"二条城",
    attackerPlayerId:"u_…",defenderPlayerId:"u_…",
    defenderHomeCastleId:"kiyosu",defenderHomeCastleName:"清洲城",
    newlyOwned:true,garrison:405},
  attackPower:4000, defensePower:3800, winChance:53,
  occurredElapsedMs:120000, createdAt:"2026-11-21T00:02:00.000Z",
  attackerRevision:5, defenderRevision:8,
  nextAttackElapsedMs:180000, defenderProtectedUntilElapsedMs:180000
};
```

`capture.captured` is false outside a confirmed capture victory; `newlyOwned:false` and `garrison:0` apply when no capture occurred. UI success must follow the committed `won` and capture fields, not merely the selected mode. Every player battle mode increments both save revisions once, retaining the defender's lease. Duplicate requests return the committed receipt without reapplying either side of the transfer, and stale save revisions are rejected. Normal time progression continues: for example, a staff actor's response snapshot may finish an already-due shared construction job. Defense projects that due job before combat, and the commit guards the observed shared revision; this natural completion is not battle damage or a battle grant. Battle records are private to the two participants. Campaign resources and upgrades still originate in validated client saves; this service is authoritative over player battle authorization, resolution and atomic settlement, not every campaign transition.

### Mutual diplomacy

`action` is `propose`, `accept`, `reject` or `cancel`. Only the recipient of a live incoming proposal may accept/reject it. Only its sender may cancel an outgoing proposal. A proposal lasts 600,000 simulated milliseconds. Acceptance establishes a 360,000-millisecond alliance (six game months), during which both directions of attack are blocked. Accepted alliances run to their expiry or the next shared cycle boundary and cannot be cancelled early by either player. Rejected, cancelled and expired relationships return `relationship:null`; the history row remains for concurrency checking. Re-proposing after expiry is allowed. At most 20 live proposals/alliances may involve either participant; this limit is also checked inside the committing transaction.

Diplomacy changes separate relationship records and does not alter either game save or save revision. It can be performed while the world is paused, but its elapsed-time expiry remains paused with the common clock. No player can forge another player's approval by sending an alternate proposer ID or action.

### Idempotence, atomicity and errors

Retain a fresh UUID `requestId` across retries of each distinct action. IDs are scoped to the acting identity and shared across attack/diplomacy operations. A semantic hash binds the kind, target player, optional target castle (including its absence), and troops/tactic or diplomatic action. Reusing an ID for different content returns HTTP 409 `REQUEST_ID_REUSED`. Retrying the same completed raid returns the identical battle record and the **latest** attacker sync snapshot with `idempotent:true`, never an old save that could rewind later progress. A diplomacy retry returns the current relationship without repeating the action. Identity/device recovery does not make a completed operation execute again.

The server reads and validates both saves, then uses a conditional insert into `field_requests` as the gate for one D1 batch transaction. The gate atomically checks the acting lease/revision, defending revision, world-clock revision, current alliance, attack cooldown and protection, plus current roles/staff terms and the shared Kyoto Gosho base revision when relevant. Only statements matching the newly generated private commit nonce can update the applicable saves and insert the battle. Capture also updates the cycle-home anchor and applicable personal staff backup in that transaction; reward battles omit defender writes. A duplicate request or failed condition changes neither save. An exception in any statement rolls back the complete batch. Diplomacy uses the same request gate with relation-revision comparison and consent rules. Consequently, a concurrent alliance acceptance and attack cannot both commit from the same observed state.

Requests are limited to 30 new raid attempts and 20 new diplomatic attempts per identity per real minute. Successful replays do not consume another battle/cooldown or rate-limit allowance. Bodies use the general 16-KiB limit; IDs follow the normal 90-character identifier rule. Public lists are read-only and never renew a lease or foreground presence.

| HTTP | Field error | Meaning |
|---|---|---|
| 400 | `INVALID_INPUT`, `INVALID_TARGET` | Invalid amount/tactic/action/extra authority field, or self-target |
| 404 | `FIELD_PLAYER_NOT_FOUND` | Missing player or unsaved target base |
| 409 | `SAVE_REQUIRED`, `BASE_UNAVAILABLE` | No usable cloud base |
| 409 | `LEASE_REQUIRED`, `REVISION_CONFLICT` | Acting device must acquire/refresh synchronization |
| 409 | `CLOCK_ANCHOR_REQUIRED`, `CLOCK_STALE`, `WORLD_PAUSED`, `WORLD_CLOCK_CHANGED` | Confirm and apply the common clock before attacking |
| 409 | `INSUFFICIENT_FORCE` | Not enough troops, command or rice |
| 409 | `ALLIED_TARGET`, `ATTACK_COOLDOWN`, `TARGET_PROTECTED` | Active alliance, attack wait or defender protection |
| 409 | `DIPLOMACY_STATE`, `DIPLOMACY_LIMIT` | Consent state changed, action not permitted, or active relationship limit |
| 409 | `FIELD_CHANGED`, `FIELD_TARGET_CHANGED`, `REQUEST_ID_REUSED` | Concurrent target/relation update, or an ID reused for a different operation |

## Chat

| Method / path | Body / query | Result |
|---|---|---|
| GET `/chat` | `?channel=world|guild|friend|admin&target=…&after=…` | `{messages:message[],channel,nextAfter:number,hasMore:boolean,playerEvaluations}` |
| POST `/chat` | `{channel,target?,text,replyToId?:number|null,mentionIds?:string[]}` | `{message,contentRevision}` |

Messages are limited to 300 Unicode characters. Sending is limited to one message per player per five seconds across channels. Reads return at most 100 messages.
Without `after`, GET returns the newest 100 in chronological order; `after` is the numeric message ID returned in `nextAfter`.
`world` is shared across all authenticated players.
`guild` requires current membership; `target` is optional and, if supplied, must be the current guild ID.
`friend` requires `target` to be a mutually accepted friend's user ID. The server derives the pair room in a consistent order.
`admin` is restricted to the single primary operator and currently appointed support staff. Staff membership is checked from the database on each request and again in the actual private-message read/insert SQL. A dismissal that commits after authentication but before that SQL prevents both reads and sends with HTTP 403 `STAFF_CHAT_REQUIRED`. The client cannot choose the sender or supply operator/staff flags. Message role badges reflect each author's current server-owned role.

### Replies and mentions

`features.chatReplies` and `features.chatMentions` advertise support. Both additions are optional; old clients keep sending `{channel,target?,text}` and receive their existing message fields plus `replyToId:null`, `replyTo:null` and `mentions:[]`. Migration `0036_chat_replies_mentions` adds only `messages.reply_to_id` and `messages.mentions_json`; pre-existing rows and old Worker INSERTs that omit the columns keep those defaults.

`replyToId` must be a positive safe-integer message ID or `null`. The parent must still exist in the exact same server-derived room and be readable by the sender. A message in another guild, another friend pair, or another channel cannot be quoted, even if its ID is known or the sender can independently access that room. The response includes one level of preview:

```js
{
  replyToId: 123,
  replyTo: {id:123,userId:"u_…",name:"領主名",text:"引用する本文",createdAt:"…",truncated:false},
  mentions: [{userId:"u_…",name:"領主名",avatarVersion:null}]
}
```

Preview text is at most 120 Unicode codepoints, with `truncated:true` when shortened. Names and photos are current server projections. Parent text is read from the original row on each request and is never copied into a reply or moderation record. After removal, existing replies retain `replyToId` and expose only `replyTo:{id:123,unavailable:true}`; they cannot restore the deleted body. A parent author's subsequent departure from a guild does not invalidate historical readable conversation. Replying does not automatically mention that author.

`mentionIds` must be an array of at most eight distinct player IDs. The server verifies that each player exists and is not currently banned. Guild recipients must be current members of that guild; friend recipients are limited to the two participants; operator-room recipients must currently be the operator or staff. World mentions can name any existing available player. IDs are stored separately from message text, and names/avatars are resolved by the server, so client-supplied names, role flags and quote bodies are not trusted. A plain `@name` in text has no addressing effect without an explicit ID. There are no character offsets: the established honorific conversion can change text before storage. This metadata identifies recipients in the conversation; it does not send an external or push notification.

Validation runs before submission and again in the guarded INSERT. Every private read and write verifies current room access, including mutual friendship; access and moderation content revision are checked again immediately before the response is returned. Errors are HTTP 400 `INVALID_REPLY`, `INVALID_MENTIONS`, `CHAT_REPLY_UNAVAILABLE` or `CHAT_MENTION_UNAVAILABLE`; a parent/recipient change during submission is 409 `CHAT_CONTEXT_CHANGED`. Revoked room access retains the existing 403 room error. A moderation purge after the read snapshot returns 409 `CONTENT_CHANGED` with no message payload; refresh the page and its `contentRevision` before retrying. The original 300-character and five-second limits still apply. The ordinary chat endpoint does not add request-ID deduplication in this change.

## Guilds

| Method / path | Body | Result |
|---|---|---|
| GET `/guilds` | — | `{guilds:guild[]}` (at most 50) |
| GET `/guild` | — | `{user,guild:guild|null,members:user[]}` |
| POST `/guild` | `{name}` | `{guild,user}` |
| POST `/guild/join` | `{guildId}` | `{user}` |
| POST `/guild/leave` | `{guildId?}` | `{user}` |

One guild per player, 50 members per guild, unique guild names up to 24 characters.
Guild roles are `owner` (盟主), `officer` (副盟主) and `member` (メンバー), independent of operator/support-staff roles. Public safe user objects use `guildRole` for this value. Appointing a deputy never grants `isAdmin`, `isStaff`, privileged Edo/Ieyasu assets, private staff access or operator powers.

### Guild roles and membership removal

| Method / path | Body | Response in addition to `ok` |
|---|---|---|
| POST `/guild/members/role` | `{guildId,targetPlayerId,role:"officer"|"member",requestId}` | `user,guild,members,idempotent` |
| POST `/guild/members/remove` | `{guildId,targetPlayerId,requestId}` | `user,guild,members,idempotent` |

The owner can appoint/demote deputies and remove other members, including deputies. A deputy can remove an ordinary member but cannot appoint roles, remove an owner or remove another deputy. Self-management through these endpoints is rejected; use `/guild/leave` to depart. The target must still belong to the explicitly supplied `guildId`, and the actor must currently belong to that same guild with the required role. This prevents a delayed operation from silently targeting a new guild after an account changes membership.

Every intended management operation needs a stable `requestId`, retained across retries. The same actor/request ID with the same guild/target/action does not repeat an appointment, demotion or removal. An old appointment replayed after demotion does not reappoint; an old removal replayed after the target rejoins does not remove the target again. Different content under that ID returns 409 `REQUEST_ID_REUSED`. A fresh private commit nonce guards both the operation record and the exact role/membership write in one D1 transaction; the SQL verifies current actor/target membership and permissions again. New operations allow 30 per actor per real minute; completed-ID retries do not consume that allowance.

On owner departure, ownership transfers to the earliest-joined remaining deputy, or the earliest remaining member if there is no deputy; user ID breaks timestamp ties. Existing shared funds stay with the guild. The final member can leave and delete the guild only when all five treasury balances are zero. A nonempty final treasury returns 409 `GUILD_TREASURY_NOT_EMPTY`, preserving both membership and funds. Successful receipt/idempotency history is retained after an empty guild dissolves. Officer records automatically disappear when their membership is removed. Guild membership lists, private treasury history and guild chat re-check current membership inside their SQL read/write, so a revocation between authentication and execution cannot disclose the former group's private information or post a message.

### Shared treasury

All current members, including ordinary members, can contribute and withdraw shared **gold, rice, wood, stone, magatama and troops**. There is no role-based withdrawal limit beyond the common amount/balance bounds and rate limit below. Treasury balances and transaction history are visible only to current members.

`GET /guild/treasury?limit=50&cursor=…` returns:

```js
{
  ok:true, guildId:"g_…",
  treasury:{gold:0,rice:0,wood:0,stone:0,magatama:0,revision:0},
  ledger:[{
    id:"gt_…", requestId:"operation-uuid", guildId:"g_…",
    playerId:"u_…", name:"領主名", direction:"deposit", resource:"gold", amount:100,
    createdAt:"2026-11-21T00:00:00.000Z", worldElapsedMs:60000,
    playerRevision:4, treasuryRevision:2
  }],
  nextCursor:null, serverNow:"2026-11-21T00:00:00.000Z"
}
```

The default/maximum page size is 50; valid limits are integers 1–50. History uses newest `created_at DESC,id DESC` keyset order and a bounded opaque cursor. Its `name` is the player's display name when the operation committed. It exposes no tokens, request hashes, private commit nonces or raw saves. An older guild without a treasury row receives a zero row lazily, without migration backfills.

`POST /guild/treasury/transfer` requires exactly:

```js
{
  guildId:"g_…", direction:"deposit", // or "withdraw"
  resource:"gold", // gold | rice | wood | stone | magatama
  amount:100,       // integer 1..1_000_000
  requestId:"operation-uuid", deviceId:"current-writer", expectedRevision:3
}
```

The response combines the full current `/sync` snapshot with `{guildId,receipt,treasury,idempotent}`. `receipt` has the same shape as a ledger entry above. Gold/rice/wood/stone modify `state.resources`; magatama modifies `state.magatama`. Each successful transfer increments both the player's save revision and the treasury revision exactly once, retains its prior common-clock checkpoint, renews the writer lease and adds a game log entry. A player needs a valid cloud save, an unexpired current writer lease, the expected save revision and a common-clock checkpoint no more than 15 simulated seconds behind the server. Transfers remain available when the shared clock is paused. Each personal/shared balance remains between zero and 999,999,999; an operation cannot mint funds through a negative, fractional, unknown-resource or out-of-range amount.

The operation digest covers caller ID, explicit guild ID, direction, resource and amount. A successful `(actorId,requestId)` record has no TTL. Replaying the same content returns the original receipt with `idempotent:true` and the current account snapshot, even if the expected save revision or device ID has changed; it never reapplies the amount. The account must still belong to the requested guild to see its private balance. If membership has changed, the old operation cannot target a new guild and returns `GUILD_REQUIRED`. A changed semantic payload under a used ID returns `REQUEST_ID_REUSED`. Successful request records survive guild dissolution, preventing reuse in a replacement guild.

New transfers are limited to 30 attempts per account per real minute. The conditional operation insert verifies current guild membership, exact player revision/writer/lease, treasury revision, shared clock revision and current operator status in one D1 transaction. A per-attempt private nonce gates both balance/save updates and the identity-clan projection; a competing duplicate cannot borrow the first attempt's operation record. Concurrent withdrawals cannot spend the same treasury balance twice. Any statement failure rolls back the receipt, save and treasury together. A lost response after commit is resolved by retrying the same ID. The client must flush local gameplay first, pause local mutations during the request, retain the same request ID across retries/reloads, and refresh/apply the authoritative sync snapshot afterward. It must not call a separate local gift-application function for treasury withdrawals.

Errors include 401 authentication, 403 `GUILD_REQUIRED` for absent/mismatched current membership, 403 `GUILD_ROLE_REQUIRED` for management permission, 404 `GUILD_MEMBER_NOT_FOUND`, 400 invalid input/cursor, 409 `INSUFFICIENT_ASSETS`, `ASSET_LIMIT`, `SAVE_REQUIRED`, `LEASE_REQUIRED`, `REVISION_CONFLICT`, `CLOCK_ANCHOR_REQUIRED`, `CLOCK_STALE`, `WORLD_CLOCK_CHANGED`, `AUTHORITY_CHANGED`, `TREASURY_CONFLICT`, `GUILD_CHANGED`, `REQUEST_ID_REUSED` and `GUILD_TREASURY_NOT_EMPTY`. A conflict requires refreshing the relevant snapshot; it never authorizes a client-side adjustment of balances.

### Public guild rankings

`GET /guild/rankings?limit=50&cursor=…` is public and returns `{ok,guilds,total,nextCursor,serverNow}`. Each entry includes the normal guild summary plus `totalPrestige`, `ownedCastles` and one-based `rank`. The primary order is total saved prestige descending, with guild ID ascending for ties. Each member contributes their latest cloud save once; a member without a cloud save contributes zero prestige and zero owned castles. The castle total counts member campaign holdings, including separate players at the same historical castle, and follows the deterministic operator-Edo/read-migration ownership projection. A member/JSON castle cross-product never multiplies prestige or member count.

Default/maximum page size is 50. The opaque cursor stores the last prestige total and guild ID. Rankings are a live view, so member/save changes can move entries between pages; clients should deduplicate and refresh from the first page. Only guild names, owner identity, member count, public prestige/castle totals and rank are returned. Private treasury balances, receipts, individual resources and save data are never included.

## Player trades: exports, imports and escrow

Trade is private to its two authenticated player IDs. Clan names, home castle IDs and guild membership do not select a wallet or grant access. A participant may offer any combination of **gold, rice, wood, stone, magatama and troops** in exchange for another combination. An empty requested bundle is a free export. Trade charges no command or additional fee and remains available while the common clock is paused.

The server holds the sender's offered assets as escrow when a proposal is created. Acceptance subtracts the recipient's requested payment and credits the offered assets to that recipient in the same transaction. The sender's proceeds are recorded as an unclaimed delivery. Cancellation or rejection instead records the original offered bundle as a refund delivery. Only the delivery owner can explicitly claim it into their own current save. The other player's save, revision and writer lease are never changed by any trade operation, so a trader who is online with unsaved gameplay is not forced to replace that gameplay when the other participant accepts or rejects a proposal.

### Routes and exact input

| Method / path | Input | Result |
|---|---|---|
| GET `/trades?box=incoming&limit=20&cursor=…` | `box` is `incoming`, `outgoing`, `history` or `claimable`; limit 1–50 | `{ok,trades,nextCursor,summary,rules}` |
| GET `/trades/recipient?playerId=u_…` | Another player's public ID | `{ok,player}` using the normal public player DTO; target must have a saved base |
| GET `/trades/:tradeId` | A `tr_` ID followed by 32 lowercase hexadecimal characters | `{ok,trade}` for either participant |
| POST `/trades` | Proposal shown below | Full sync snapshot plus `{trade,receipt,idempotent}` |
| POST `/trades/:tradeId/accept` | Writer envelope shown below | Same response; recipient pays and receives, sender gains a pending delivery |
| POST `/trades/:tradeId/cancel` | Writer envelope | Same response; sender cancels a pending proposal |
| POST `/trades/:tradeId/reject` | Writer envelope | Same response; recipient rejects a pending proposal |
| POST `/trades/:tradeId/claim` | Writer envelope | Same response; delivery owner receives the whole pending bundle |

```js
// POST /trades
{
  targetPlayerId:"u_…",
  offer:{gold:1000,wood:200},
  want:{rice:600}, // {} (or omitted) means no payment is required
  requestId:"operation-uuid",deviceId:"current-document",expectedRevision:12
}

// Writer envelope for accept, cancel, reject and claim
{requestId:"operation-uuid",deviceId:"current-document",expectedRevision:13}
```

Only the listed fields are accepted. Every specified bundle value must be a safe integer from 0 to 1,000,000; strings, fractions, negative values, nulls and unknown asset names are rejected. Missing asset fields are normalized to zero, in the fixed order `gold,rice,wood,stone,magatama`. The offered bundle must contain at least one positive value. A requested bundle may be all zero. Gold, rice, wood and stone use `state.resources`; magatama uses `state.magatama`. The payer must own the full outgoing bundle before receiving the incoming bundle, including when the same asset appears on both sides.

Incoming and outgoing lists contain all states in their respective direction; history contains both directions. The `claimable` box contains only deliveries owned by the authenticated player whose `claimed_at` is null, including old proceeds and refunds beyond the first history page. A claimed delivery disappears from this box on the next read. Lists use immutable `created_at DESC,id DESC` keyset order, with a bounded cursor tied to the selected box. The default page size is 20 and the maximum is 50; `summary` and `rules` retain the same shape for every box. These reads do not claim a delivery, change a trade, apply world progression or modify a game save. A missing trade and a trade belonging to other people both return `TRADE_NOT_FOUND`.

### Trade, receipt and list DTOs

```js
{
  id:"tr_…",revision:2,status:"accepted", // pending | accepted | cancelled | rejected
  sender:{playerId:"u_sender",name:"提案時の送り主名"},
  recipient:{playerId:"u_recipient",name:"提案時の相手名"},
  offer:{gold:1000,rice:0,wood:200,stone:0,magatama:0},
  want:{gold:0,rice:600,wood:0,stone:0,magatama:0},
  createdAt:"2026-11-21T00:00:00.000Z",updatedAt:"2026-11-21T00:01:00.000Z",
  delivery:{
    kind:"proceeds", // or refund
    recipientPlayerId:"u_sender",
    assets:{gold:0,rice:600,wood:0,stone:0,magatama:0},
    claimedAt:null // ISO timestamp after the owner claims
  }, // null while pending, or after a free export is accepted
  canAccept:false,canReject:false,canCancel:false,canClaim:true
}

// Receipt is immutable evidence of one successful request, not a fresh quote.
{
  id:"tx_…",requestId:"operation-uuid",tradeId:"tr_…",action:"accept",
  playerId:"u_recipient",playerRevision:14,tradeRevision:2,
  createdAt:"2026-11-21T00:01:00.000Z"
}

// Extra fields on the list response
{
  summary:{incomingPending:1,outgoingPending:2,claimable:1},
  rules:{assets:["gold","rice","wood","stone","magatama","troops"],maxAmount:1000000,
    balanceLimit:100000000,troopBalanceLimit:100000000,maxPending:20}
}
```

The capability flags are relative to the authenticated viewer. `canAccept` and `canReject` belong only to the recipient of a pending proposal; `canCancel` belongs only to its sender. `canClaim` means this viewer owns an unclaimed delivery. It does not pre-approve current wallet space or the device's writer lease. Both participants may see the agreed terms and delivery status, but neither receives the other participant's wallet, raw save, devices or credentials. Names are snapshots from proposal creation. `receipt.action` is one of `propose`, `accept`, `cancel`, `reject`, `claim`.

Proposal creation, acceptance and claiming each increment the acting player's save revision exactly once and renew that player's writer lease. Cancellation and rejection update trade/delivery state without modifying either save or lease. Every successful state transition, including a delivery claim, increments the trade revision. A free export creates no proceeds delivery and no unnecessary sender claim action. Every successful mutation returns the full current sync snapshot; `receipt.playerRevision` and `receipt.tradeRevision` remain the values at the original commit even when a replay returns newer save/trade state.

### Atomicity, limits and recovery

All five mutations require the actor's exact save revision, current writer device, unexpired lease and common-clock checkpoint no more than 15 simulated seconds behind the server. The client must update common time, durably save and flush local gameplay, pause local mutations for the request, then refresh/apply the canonical server snapshot. It must not add imports with `applyGift` or a separate local balance adjustment. The account's current operator/staff term, save revision/writer/lease, clock revision, proposal state/revision, permitted side and unclaimed-delivery state are checked in the conditional operation insert inside the same D1 batch. The private per-attempt commit nonce gates all subsequent trade, save and delivery changes. No update is authorized merely because another concurrent attempt used the same public request ID.

There can be at most 20 pending outgoing proposals per player, checked again at commit. Proposals have no automatic expiry; the sender can cancel them. New attempts share a limit of 30 per account per real minute. A proposal's offered funds cannot be spent in another proposal or ordinary save action after its committed deduction. Competing accept/cancel/reject operations permit exactly one transition from pending. Concurrent claims cannot credit the same delivery twice. Any statement failure rolls back the entire operation, including the receipt and any earlier save update.

Persist each request ID and semantic payload before transport. The unique `(actor_id,request_id)` receipt has no TTL. Replaying identical semantics returns the original receipt and current trade/sync snapshot before checking the old device/revision; reusing an ID for another action, target or bundle returns `REQUEST_ID_REUSED`. Device and expected-save revision are transport context and are not part of the semantic hash. Canonical zero-filled bundles make omitted/explicit zero fields equivalent. After an uncertain response, retry the same request ID and terms with the current device/revision. Clear the client pending record only after the canonical save revision is at least `receipt.playerRevision` and the transaction can be read at or above `receipt.tradeRevision`.

Every resulting resource wallet balance must be at most 100,000,000. Acceptance or claim that would overflow any asset fails as a whole with `ASSET_LIMIT`; no truncation, partial delivery, deletion or payment occurs. In particular, a full wallet does not discard a refund: it remains claimable until the owner makes space. Escrow, request receipts and deliveries live outside imported saves and survive new campaigns, world cycles, guild changes and staff transitions under the same player ID. Restoring an old game save does not reopen a claimed delivery. Existing deliberate save-import semantics still apply to wallet balances; this system does not attest every locally authored gameplay balance.

Troop receipts in v4.9.10 use an independent transport allowance: `troopTransportCapacity() = max(0,100000000-reservedTroops())`. Acceptance, proceeds claims and refund claims that increase the field army compare the final troop balance against this ceiling, never against barracks, buildings, governors, normal castle capacity or shared-base capacity. Outgoing troops are deducted before checking a net incoming amount. A pure export or net reduction is permitted even when the existing field army exceeds its normal recruitment capacity. Each trade bundle still limits each asset to 1,000,000 per operation. Accepted stock above recruitment capacity remains ordinary saved `state.troops`; it is never truncated to recruitment capacity on reload, cycle projection or role changes. Returning active non-rally marches retain their reserved space under the 100-million stock limit. At that actual limit `TROOP_LIMIT` rejects the entire receipt and leaves pending deliveries/escrow intact. Recruitment and internal branch-to-army capacity rules are unchanged.

Other errors include `INVALID_INPUT`, `INVALID_CURSOR`, `INVALID_TARGET`, `PLAYER_NOT_FOUND`, `TRADE_NOT_FOUND`, `TRADE_FORBIDDEN`, `TRADE_CLOSED`, `TRADE_NOT_CLAIMABLE`, `TRADE_ALREADY_CLAIMED`, `TRADE_PENDING_LIMIT`, `TRADE_CHANGED`, `INSUFFICIENT_ASSETS`, `SAVE_REQUIRED`, `LEASE_REQUIRED`, `REVISION_CONFLICT`, `CLOCK_ANCHOR_REQUIRED`, `CLOCK_STALE`, `WORLD_CLOCK_CHANGED`, `AUTHORITY_CHANGED`, and `RATE_LIMITED`. A failed operation is never permission to adjust balances locally.

## Friends

| Method / path | Body | Result |
|---|---|---|
| POST `/friends/request` | `{userId}` | `{status:"pending"|"accepted",direction:"incoming"|"outgoing"}` |
| POST `/friends/respond` | `{userId,accept:boolean}` | `{status:"accepted"|"declined"}` |
| DELETE `/friends` | `{userId}` | `{deleted:true}` |

For respond, `userId` is the requester. Only the recipient can approve a pending request. Deleting also cancels a pending request. Friend requests are limited to 20 new requests per ten minutes.

## First administrator registration and announcements

| Method / path | Body | Result |
|---|---|---|
| POST `/admin/claim` | `{key}` | `{user,alreadyAdmin:boolean}` |
| POST `/admin/announcement` | `{text}` | `{announcement:string}` |

The registration key comes only from the server runtime secret `SENGOKU_ADMIN_KEY`; it is not present in any source file or client asset.
Comparison hashes both strings and compares fixed-size hash strings without early exit.
Registration attempts are limited to five per ten minutes per identity and per hashed Cloudflare source IP where available.
The first successful claim atomically reserves the single `adminUserId` setting. Concurrent correct claims can produce only one admin.
After registration another identity cannot claim, even with the key. The already registered identity can retry using its own bearer token. Use the separate `/admin/recover` flow to authenticate as the original identity after losing its local token; never retry `/admin/claim` on a replacement account as a recovery method.
Never advertise management enrollment to ordinary players. Public `/config` does not expose registration or recovery capabilities. Only the authenticated admin receives `/me.management.recoveryAvailable`; bind it to that same `/me.user.id` and clear it on identity or role changes. Use the private `/me.user.isAdmin` to show authorized admin tools.
Announcements are plain text, at most 300 characters; an empty string clears the announcement.

### Global BGM broadcast

Only the primary operator may use the management routes; support staff and normal
players receive 403. All players, including unregistered title-screen visitors,
receive the same public `musicBroadcast` in `GET /config`. This object contains
only `{enabled:boolean,mode:"loop"|"continuous",revision:number,startedAt:ISO|null,
updatedAt:ISO|null}`. `serverNow` is the server's real UTC time, independent of
the shared game calendar, speed, pause state or the client's time zone. The
initial state is OFF, loop mode, revision 0, and null timestamps. No user IDs,
tokens, uploaded paths or arbitrary media URLs are exposed by this public state.

`GET /music` returns only `{ok:true,musicBroadcast,serverNow}` with `no-store` and
the same CORS allowlist. It does not authenticate, initialize the game clock,
settle marches, send notifications or record activity; clients may poll this
lightweight endpoint every five seconds while visible. Suspend polling while
hidden, refresh on return, and back off after failures. Keep the existing slower
`/config` polling interval for general public configuration.

| Method / path | Body | Result fields, in addition to `ok` |
|---|---|---|
| GET `/admin/music` | none | `musicBroadcast`, `serverNow` |
| POST `/admin/music` | `{enabled:boolean,mode:"loop"|"continuous",expectedRevision:nonnegativeInteger,requestId:UUID}` | `musicBroadcast`, `serverNow`, `requestId`, `appliedRevision`, `changed:boolean`, `idempotent:boolean` |

Every field is required and unknown fields are rejected. In particular, clients
cannot supply the real start time or a media URL. The request UUID is normalized
to lowercase. A new accepted setting increments the shared revision and sets
`updatedAt`. Enabling or changing the mode while enabled sets `startedAt` to the
server time; disabling sets it to null. Saving an identical setting with the
current revision does not change the revision, start time or update time.

`loop` repeatedly plays the supplied 00004 recording. `continuous` starts with
00004 and then follows the existing music catalogue in order, looping the
playlist. The client uses `startedAt` and `serverNow` to join the current position
when it connects or becomes visible. A global OFF restores normal local BGM
selection. This control does not override a player's mute, volume, voice-call
audio focus or the browser's gesture requirement.

New operations use optimistic concurrency: a stale `expectedRevision` returns
409 `MUSIC_REVISION_CONFLICT`. Read the current state before a new command.
Retry an uncertain request with its unchanged UUID and body; the receipt and
state update are committed in one D1 transaction. Reusing a UUID with different
contents returns 409 `REQUEST_ID_REUSED`. A successful retry returns
`idempotent:true` and the original `appliedRevision`, but `musicBroadcast` is the
current shared state so a late retry cannot re-enable an already stopped
broadcast. Clients must also ignore state snapshots older than their current
revision. New valid commands are limited to 60 per minute per operator; an
existing receipt can still be reconciled when that budget has been exhausted.

Migration `0042_admin_music_broadcast` adds a singleton state and immutable
operation receipts without changing existing player rows. The operator role and
account access epoch are rechecked in the atomic write and before the response;
an in-flight role removal or ban cannot modify the transport state. `/health`
checks both tables before advertising this release as ready.

## Support staff appointment and removal

### Recent authenticated connections

`GET /staff/recent-logins?limit=50&cursor=…` is restricted to the current primary operator or appointed support staff. It returns:

```js
{
  ok: true,
  players: [{...user, lastSeen: "2026-11-21T00:00:00.000Z"}],
  total: 1,
  serverNow: "2026-11-21T00:01:00.000Z",
  windowStart: "2026-11-20T00:01:00.000Z",
  nextCursor: null // or an opaque string
}
```

The list represents each identity's **last authenticated connection**, using `users.last_seen`; it is not a login-event audit trail or a count of device sessions. Authentication refreshes this value at most once every 60 seconds, including authenticated background sync/presence and a subsequently denied operation. Creating/linking a token alone does not establish a separate login event. The usual following `/me` or sync request records authenticated use. `online` remains the separate foreground-presence signal with its existing 90-second window.

The server includes rows whose final connection is between its current `serverNow - 24h` and the first page's server time, inclusively. Future timestamps and rows older than the current rolling window are always excluded. Default and maximum page size are 50; callers may request an integer from 1 to 50. Results sort by `last_seen DESC, id ASC`, and return each user once regardless of additional tokens or presence rows. `total` counts the eligible users before the cursor-position filter.

The opaque keyset cursor carries the first page's upper time bound and the last returned `(last_seen,id)` position. Its version, bounded encoding, integer timestamps and safe identity syntax are validated; a future or more-than-24-hour-old upper bound is rejected with 400 `INVALID_CURSOR`. The lower bound always comes from the server's current clock, so a caller cannot use a cursor to request older history. The records remain live: later authenticated use can move an identity above the original page bound. Clients should deduplicate appended pages by user ID and refresh from the first page to pick up such changes. The supplied `serverNow` and `windowStart` are ISO strings for the current request.

Missing/invalid bearer authentication returns 401. An ordinary or dismissed staff member receives 403 `STAFF_REQUIRED`. Role authorization and the SELECT/COUNT queries use one D1 transaction, with an authoritative membership check in every data query, preventing a revocation between authentication and the read from disclosing rows. The response contains only the usual safe user fields plus `lastSeen`; no token hashes, device names/IDs, IP addresses or raw database rows are returned. `lastSeen` is added only to this private endpoint and never to generic `mapUser`, `/online`, `/players`, field or chat responses. All responses are `Cache-Control:no-store`.

The existing `users_last_seen_idx` supplies the time range scan; no schema migration is needed for this list. `node scripts/test-recent-logins.mjs` verifies authorization, revocation races, boundaries, ordering, cursors, privacy and throttled timestamp semantics with local data only.

### Role management

The primary operator can appoint existing player identities as support staff. The additional role grants access to the `admin` chat room, the private recent-connections list and the protected shared Kyoto Gosho base described below. It does not grant Edo, Ieyasu U, world-clock control, announcement editing, system mail/gift sending, staff management or another primary-operator registration. Those checks continue to require `isAdmin`.

| Method / path | Authentication and body | Result |
|---|---|---|
| GET `/admin/staff` | Primary operator bearer token | `{ok,staff:[staffMember]}` |
| POST `/admin/staff` | Primary operator bearer token; `{targetPlayerId,action:"appoint"\|"dismiss",requestId}` | `{ok,user,staff:[staffMember],action,idempotent}` |

`staffMember` contains the user presentation fields plus private `isAdmin`/`isStaff`, `appointedAt:ISO` and `appointedBy:operatorPlayerId` on this authorized management route. The roster is sorted by appointment time and player ID. The POST response's `user` is the **target** player's current public identity, not the operator who made the request. A client must not replace its logged-in identity with this object. Resolve candidates using the existing authenticated `GET /players?q=…` search (2–24 characters), then submit the exact returned ID.

The operator cannot appoint/dismiss itself. A target must already exist, and unknown action/authority fields are rejected. The initial operator registration remains single-owner; staff cannot appoint others, dismiss themselves through this endpoint or become the primary operator by submitting the registration key after a claim exists. Staff appointments do not require a game save or a writer lease because they first change server identity permissions; the next authoritative synchronization safely migrates or restores the campaign.

The account's own `user` on `/me`, `/sync` and linked-device results retains `isStaff:boolean` and `isAdmin:boolean`; authorized management results retain them as well. General `/players`, `/online`, field, guild and chat identities omit both fields. The primary operator's private identity is represented with `isAdmin:true,isStaff:false`. Imported save flags, profile changes and request-body flags cannot set either role.

A stable `requestId` is required; supply and retain a UUID for each intended role change and reuse it on retries. Omitting it returns HTTP 400 `INVALID_INPUT` without changing membership. The server atomically records the acting operator, target and action with the membership mutation. The same ID and content never repeat an action: an old appointment retried after a later dismissal returns the current `isStaff:false` and `idempotent:true`, without reappointing the player. Reusing that ID with a different target/action returns HTTP 409 `REQUEST_ID_REUSED`. A new request ID represents a new intended operation. Appointing an existing staff member or dismissing a nonmember is a safe no-op and reports `idempotent:true`; these no-ops do not reset appointment timestamps.

The membership change and request ledger use one D1 transaction, gated by a fresh private commit nonce. The conditional operation insert checks that the actor still equals the primary `adminUserId`; a stale cached operator flag cannot grant roles. A partial failure rolls back both the ledger entry and membership change. Distinct concurrent appointment/removal requests serialize at the database; a duplicated request changes membership at most once. New operations are limited to 30 per operator per real minute. Completed-ID retries do not consume another allowance.

Removal takes effect for every token and paired device on its next authoritative request. `/me` and `/sync` immediately report `isStaff:false`; both admin-chat reads and sends return 403. Clients must remove the restricted channel selection and clear its cached messages when the role disappears. Ordinary world/friend/guild chat and the player's personal save remain available. There is no token rotation or game reset on appointment/removal, and no production role assignments are part of deployment.

Errors include HTTP 401 for missing authentication, 403 `ADMIN_REQUIRED` for any non-primary operator attempting staff management, 400 `INVALID_TARGET` for self-role changes, 404 `PLAYER_NOT_FOUND` for an unknown target and 409 `REQUEST_ID_REUSED` for a conflicting retry ID. Private-chat rejection uses 403 `STAFF_CHAT_REQUIRED`.

## Account moderation and irreversible post removal

Only the identity currently named by `settings.adminUserId` can inspect moderation records or ban/unban a player. Support staff, ordinary players and role flags supplied in JSON cannot use these routes. The authenticated operator and the currently protected operator identity cannot be targeted. The operator should search, inspect the exact public ID/name and affected counts, then explicitly confirm the action. The server rechecks the operator and target at commit time.

| Method / path | Input | Response |
|---|---|---|
| GET `/admin/moderation/players?q=…` | Name or complete public player ID, 2–90 characters | `{ok,players}`; public player fields plus `banned` and `moderationRevision`, at most 30 |
| GET `/admin/moderation/target?playerId=u_…` | Exact player ID | Target preview below |
| GET `/admin/moderation/bans?limit=20&cursor=…` | Limit 1–50; bounded keyset cursor | `{ok,bans:[{player,ban}],nextCursor,contentRevision}`; active bans only |
| POST `/admin/moderation` | `{targetPlayerId,action:"ban"|"unban",reason?,requestId,expectedRevision}` | Current target preview plus `{receipt,idempotent}` |

`reason` is an optional private operator memo of at most 300 Unicode characters. It is never included in public player, chat, letter or error DTOs. `expectedRevision` is the target's `ban.revision`, **not** a save revision. It is 0 before the first moderation action and increases on each successful ban or unban. A fresh operation whose expected revision is stale, or whose requested status is already current, returns `409 MODERATION_CHANGED` without changing anything. This prevents an old confirmation from acting after an intervening ban/unban cycle.

```js
// Target preview, also returned after a mutation with the latest current state.
{
  ok:true,player:{id:"u_…",name:"確認する領主名", /* normal public player fields */},
  ban:{active:false,revision:0,reason:"",bannedAt:null,bannedBy:null,updatedAt:null},
  counts:{chatMessages:12,letterMessages:3,pendingTrades:2},
  canBan:true,canUnban:false,contentRevision:0
}

// Immutable receipt from a committed ban.
{
  id:"mod_…",requestId:"operation-uuid",action:"ban",
  targetPlayerId:"u_…",targetName:"実行時の領主名",actorPlayerId:"u_operator",
  reason:"運営の非公開メモ",moderationRevision:1,contentRevision:1,
  deleted:{chatMessages:12,letterMessages:3},cancelledTrades:2,
  createdAt:"2026-11-21T00:00:00.000Z"
}
```

The active-ban roster is ordered by `updated_at DESC,user_id DESC`. Its cursor retains that pair; unbanned identities disappear on the next read. Every private moderation SELECT independently verifies the live operator condition in its database snapshot. The request receipt stores operation IDs, parties, timestamps, memo, revisions and counts computed at commit, never deleted message text. The original chat and letter bodies are physically deleted, not copied to a moderation archive. Sender-scoped letter request hashes and message IDs remain so a delayed replay cannot reinsert an erased message; after unban, replaying such an old letter returns `LETTER_NOT_FOUND`.

### What a ban changes atomically

One nonce-gated D1 batch records the moderation request and new account status, increments the global content revision, deletes **only messages authored by the target** from every world/guild/friend/operator chat and private/guild correspondence thread, recalculates affected letter thread heads, invalidates its pairing codes, releases its game writer lease and marks every presence row offline. It closes active walking sessions and clears the active-session pointer while retaining the already settled step count, walking receipts and save. It also cancels every still-pending trade involving that player and records the original offer as a full refund delivery for each trade's sender. Any failing statement rolls back all of these effects, including the audit receipt.

Other people's text in the same conversation remains. Game saves, wallet balances, guild membership/roles, shared treasury balances, trade receipts, completed deliveries and other financial history are preserved. The operator does not acquire the banned player's assets or guild leadership. A non-banned sender can claim its resulting trade refund even while the counterpart remains banned. A banned sender's pending refunds/proceeds remain available under the same account after unban. New letters and new trade proposals cannot select a currently banned destination; proposal commits also recheck the target's access generation. Existing conversations remain readable by their other authorized participants, who may continue posting their own text.

### Account access and unban

All of the account's original and linked-device tokens return `403 ACCOUNT_BANNED` from authenticated routes while the ban is active. Tokens and player IDs are retained, allowing the same account to reconnect after an explicit unban. Old pairing codes remain invalid and new codes must be issued after restoration. No game writer lease is automatically restored. Walking must start a new measurement session; a session stopped by the ban cannot claim a new step delta after unban. Replaying an already settled walking receipt retains the ordinary exactly-once behavior.

The moderation revision is also an authentication generation. A request retains the generation observed during authentication; mutation SQL checks it again alongside the account's active status. Chat, new/reply letter batches, saves, writer leases, presence, pairing, profile, guild/friend/mail actions, shared construction and other guarded commands cannot commit using a generation from before a ban. A ban followed immediately by unban therefore cannot revive an older in-flight request: it returns `409 ACCOUNT_ACCESS_CHANGED`. A final response check also prevents a private read started under an earlier generation from returning account data after that transition. A currently banned account always receives `ACCOUNT_BANNED`.

Public online counts/listings, player search, field targets, achievement listings and avatar retrieval omit currently banned players. Avatar objects and achievement records are retained and may become visible again after unban. The removed chat and letter text is never restored by unban. Account suspension does not delete a locally stored offline game or claim to prevent someone from creating a different identity.

Persist the exact action payload and request ID before sending. Successful `(actor_id,request_id)` records have no TTL; same-content retries return the original receipt and current target preview without repeating the action. The semantic digest includes target, action, memo and original expected moderation revision. Changed content under a used ID returns `REQUEST_ID_REUSED`. Replaying an old ban after unban does not ban the player again, and replaying an old unban after a new ban does not lift it. New operations are limited to 30 per operator per real minute. Other errors include `ADMIN_REQUIRED`, `INVALID_TARGET`, `PLAYER_NOT_FOUND`, `INVALID_INPUT`, `INVALID_CURSOR`, `MODERATION_CHANGED` and `RATE_LIMITED`.

### Removing stale client copies

Each committed ban increases a global integer `contentRevision`; unban does not restore content or increment it. Chat GET responses and letter summary/inbox/thread/message responses include this revision. Chat GET, letter inbox GET and letter thread GET accept `?contentRevision=<last-observed>`; omission is equivalent to 0 for existing clients. If that value differs from the database snapshot, the response sets `reset:true`, ignores the old delta/older-page cursor and returns the latest page. Chat returns up to 100 messages in chronological order; a letter thread uses its normal latest-page limit and resets `hasOlder`, `nextBefore`, `hasNewer`, `nextAfter` and `readCursor` to that page. No removed body is returned. The revision and the selected page are read in the same D1 transaction, so an old body cannot be labeled with a later purge revision.

Clients must replace cached content on `reset:true`, clear cached chat/thread/inbox pages when a newer global revision is observed, and request fresh pages. They must not merge the replacement page into the old ID map. Responses older than an already observed content revision are stale and must not repopulate caches. Ordinary pagination/delta merging continues when revisions match. Letter summary provides the revision even if a thread receives no new messages, allowing an open conversation's deleted content to disappear on the next refresh.

## Mail and gifts

| Method / path | Body | Result |
|---|---|---|
| POST `/admin/mail` | `{target:"all"|userId,title,body,gift:null|gift,requestId}` | `{mailId,alreadySent:boolean}` |
| GET `/mail` | — | `{mail:[{id,title,body,gift,read,claimed,createdAt,source,event,participants?}]}` (newest 200) |
| POST `/mail/read` | `{mailId}` | `{read:true}` |
| POST `/mail/claim` | `{mailId,requestId}` | `{gift,receiptId,alreadyClaimed:boolean}` |

Only the primary operator can manually send mail. Subject limit 60 characters, body limit 2,000. The server also creates the automatic battle notices described below; triggering a game action does not grant permission to send arbitrary mail or gifts.
`target:"all"` is a broadcast campaign visible to current and future identities; it does not fan out rows for every player. Individual mail is visible only to its target.
Gifts accept only integer `gold`, `rice`, `wood`, `stone` and optional `magatama` fields between 0 and 1,000,000 per field. Missing fields mean zero; all-zero gifts become null. A positive `magatama` amount is preserved in the mail and claim response, so magatama-only gifts are valid. Missing/zero `magatama` is omitted from canonical gift JSON to preserve the exact representation and send-idempotency hash of existing four-resource gifts. Clients read it as `gift.magatama ?? 0`; old resource-only mail and receipts remain compatible. The existing JSON columns store the added field without a schema migration. Sending any gift, including magatama, remains restricted to the primary operator; support staff cannot manually send system mail or gifts.
Use a fresh UUID `requestId` for each new send or claim and retain it across retries. Reusing a send ID with different content returns 409.
Claim is atomic with a unique `(mailId,userId)` receipt. A second claim with the same request ID returns the same gift and receipt with `alreadyClaimed:true`; a new request ID after claim returns 409 `GIFT_ALREADY_CLAIMED`.

**Frontend receipt requirement:** persist pending claim request IDs before the fetch. On success, pass `gift,receiptId` to the game's save-backed gift application function. It must check and persist an applied-receipts ledger atomically with the local gift change: the four resources go to `state.resources`, while magatama goes to `state.magatama`. Replayed identical receipts must never add resources or magatama twice. A failed network response should retry with the same request ID. Mail claims cannot independently make an offline editable game save authoritative.

### Automatic shared-field battle notices

Each newly committed shared-field battle creates exactly two private messages in the existing **郵便** inbox: one for the attacker and one for the defending player. This includes raid, capture and reward battles, on both victory and defeat. The recipient's perspective determines the win/loss wording. The defender's notice explicitly reports being attacked. Neither party needs to be online, and each notice remains unread until that recipient calls `/mail/read`; reading the list or replaying the battle does not mark it read. `/me.unreadMail` includes these notices. The existing newest-200 inbox limit applies; stored notices are not deleted when they leave that list.

The title and body record the opponent and castle, battle type, actual troop/resource losses, actual credited loot or rewards, and the ownership result. If a captured home moves to an ordinary castle, the same notice names the previous and replacement homes and explains retained facilities, army, governors, officers, research, surviving troops/resources, applicable construction progress and the replacement cycle home. An outpost loss does not claim that the home moved. Edo/Kyoto Gosho/Kagoshima notices report the actual resource transfer. Defending ownership, troops, facilities and formation stay protected; ordinary time progression and shared construction continue.

Automatic notices have `source:"system"` and `event:{kind:"field-battle",battleId:"fb_…",side:"attacker"|"defender"}`. Existing and newly sent operator messages have `source:"operator"` and `event:null`, regardless of their title/body or extra input fields. Older clients can ignore these additive fields and display the same notices through the existing inbox. Notices have `gift:null`, cannot be replied to through mail, and return `NO_GIFT` from `/mail/claim`: all reported rewards were already credited by the battle and must not be granted again.

Both notice inserts share the exact private commit-nonce gate and D1 transaction as the battle, receipt and applicable saves. A failed condition inserts no messages; failure of either notice insert rolls back the whole battle, including any previously inserted notice. Concurrent duplicates and lost-response retries return the existing receipt without sending again, and previously read notices stay read. Each ID is derived from the server-generated battle ID and recipient side. A reserved `system:field:<battleId>:<side>` request namespace identifies this source positively; public request identifiers reject `:`, so `/admin/mail` cannot create this namespace. The existing `sender_id` stores the battle's initiating player as the internal actor reference; it does not identify a human author or grant mail-sending rights. No schema migration or synthetic user is required.

Battles committed before this feature are not retroactively mailed. Personal-map NPC battles, CPU invasions and CPU-driven home moves currently remain in their existing local battle report/game log; they have no durable per-event identifier or server battle command and are not inferred from an uploaded save to create these notices.

## Shared staff base and protected metropolitan castles (v3.7)

Every authenticated support staff member has a fixed, protected home at **京都御所 (`kyoto_gosho`)**. Their active house is **德川家**, while their original ordinary clan is preserved in the authoritative personal campaign backup. Their individual resources, officers, research, governors, army, gifts and guild balances remain separate. New staff games also start as 德川家 at Kyoto Gosho; their displayed leader is the ordinary **徳川家康**, and ordinary officer-rank restrictions still apply. The primary operator takes precedence over staff membership: it remains **德川家 at 江戸城**, with the exclusive 德川家康 U. Kyoto Gosho is unavailable to ordinary players and the operator for initial selection, capture or relocation; ordinary players may attack a staff member's Kyoto Gosho in a non-capturing reward battle on the shared field. Ordinary unification covers 127 eligible castles, while a staff member and the operator each cover 128. Public field and guild ranking projections apply current roles even before the player's next save.

The five major cities are Edo, Kyoto Gosho, Nijo, Osaka and Nagoya. The Edo lord’s castle is fixed at Lv.256. Muromachi-dono and Sento Gosho are fixed at Lv.200 for their holders. Kyoto Gosho can reach Lv.128, Nijo/Osaka/Nagoya Lv.48, and ordinary castles Lv.32. The operator’s 64 Edo town facilities are fixed at 256. The eight private Muromachi facilities and twelve private Sento facilities can reach 200. Ordinary town facilities are limited to 32. The starting selector excludes all five cities (124 ordinary choices). Existing ordinary Nijo/Osaka/Nagoya campaigns remain valid. Artwork retains its final stage after level 32.

Version 3.9.6 reads former Nijo/Osaka/Nagoya levels 49–64 by lowering only those castle levels to 48. It validates the former level and next-level job before removing an over-cap castle job; unrelated jobs, army, governors, officers, facilities and resources survive. A level-48 castle with a valid legacy level-49 job is handled the same way. Invalid former levels above 64 or malformed jobs remain invalid. New sync writes must satisfy the 48 cap. Personal staff backup projections follow the same normalization without changing shared Kyoto Gosho development.

### Source and commands

| Method / path | Authorization | Result |
|---|---|---|
| GET `/staff/base` | Current staff or primary operator | `{ok,staffBase,clock}` |
| POST `/staff/base/upgrade` | Current non-operator staff; own active writer | Full sync snapshot, `staffBase`, `receipt`, `idempotent` |

Every normal sync snapshot also includes `staffBase` for current non-operator staff, otherwise `null`. Shared progress has its **own revision**. A completion or another staff member's construction does not increment an uninvolved player's personal save revision. The client must apply shared updates as an overlay while preserving locally dirty personal gameplay and its current screen.

```js
staffBase = {
  id:"kyoto_gosho", revision:12, protected:true,
  castleLevel:4,
  buildings:{ /* all 64 known facility IDs, server-owned levels */ },
  initial:{castleLevel:1,buildings:{ /* server-owned initial levels */ }},
  history:[{
    jobId:"sb_…",kind:"building",id:"farm",level:3,effectiveElapsedMs:123000
  }],
  jobs:[{
    jobId:"sb_…",kind:"castle",id:"kyoto_gosho",targetLevel:5,totalSeconds:60,
    queuedAtElapsedMs:140000,startedElapsedMs:140000,completesElapsedMs:200000,
    startedBy:{id:"u_…",name:"担当スタッフ"}
  }],
  createdElapsedMs:0,updatedElapsedMs:140000,
  accessSinceElapsedMs:30000,clanSinceElapsedMs:40000,
  // Personalized timeline metadata; never included in public field summaries.
  personalClan:"織田家",personalHome:"himeji",personalCycleHome:"himeji",
  personalHomeCastle:{owner:"織田家",troops:1200,wall:1,level:12},
  personalBaseCastle:{owner:"朝廷",troops:3000,wall:4,level:1}
}
// POST /staff/base/upgrade
{
  kind:"building",id:"farm", // or kind:"castle",id:"kyoto_gosho"
  requestId:"stable-uuid",deviceId:"current-document-id",
  expectedRevision:18,baseRevision:12
}
receipt = {
  requestId:"stable-uuid",jobId:"sb_…",kind:"building",id:"farm",targetLevel:4,
  cost:{gold:0,rice:0,wood:0,stone:0}, // actual individual cost
  queued:false,queuePosition:0,queuedAtElapsedMs:200000,
  startedElapsedMs:200000,completesElapsedMs:260000,
  baseRevision:13,playerRevision:19
}
```

The singleton starts from the engine's fixed initial facilities and castle level 1, independently of imported or existing personal saves. It is created lazily, without editing existing saves in a migration. No request accepts shared levels, resources, arbitrary job deadlines or history. A shared construction consumes the initiating staff member's individual resources and one command. The command checks the shared facility unlock, shared capacity (`2 + floor(sharedKeep / 8)`) and next target level. Since v3.8, a facility already under construction accepts a reservation for its next level: that facility's complete chain occupies one shared slot. A second castle-upgrade job for Kyoto Gosho still returns `STAFF_BUILDING_BUSY`. Castle jobs and facility chains compete for the same shared slots; other castles and pre-appointment personal jobs remain individual. Shared facility jobs do not use another member's resources or individual job slots.

A conditional request insert checks, in the same D1 batch, the current staff membership **term**, absence of operator priority, exact personal revision, active device lease, shared base revision, and running shared-clock revision. Its unique per-attempt nonce gates the personal debit/save update and shared job update. Only one request based on a particular shared revision can succeed; rejected races cause no debit or receipt. A subsequent intentional request must refresh first and reserves the next available stage. SQL failure rolls back every part. Each staff account keeps its own writer lease; there is no single global staff writer.

Persist a request ID and the **original `baseRevision`** before sending. After an uncertain response, retry the same kind, target, ID and original base revision, using the current device and flushed personal revision. A completed request is found before save/lease/base revision checks, but only after current staff authorization. Replaying returns the same receipt and current snapshot without another payment. Reusing an ID with a different target or base revision returns `REQUEST_ID_REUSED`. A dismissed member cannot read the shared source or replay a staff construction response. Completed jobs remain part of the shared base after their initiator leaves.

New construction attempts are limited to 30 per real minute per player. Common errors are 403 `STAFF_BASE_REQUIRED`, 409 `STAFF_BASE_CHANGED`, `STAFF_BUILDING_BUSY`, `STAFF_BUILDING_SLOTS`, `BUILDING_LOCKED`, `BUILDING_MAX`, `COMMAND_REQUIRED`, `INSUFFICIENT_ASSETS`, `WORLD_PAUSED`, `CLOCK_STALE`, `LEASE_REQUIRED`, `REVISION_CONFLICT`, and 400 `INVALID_INPUT`. After success, refresh until both personal and shared revisions are at least the receipt revisions before clearing the pending operation. On source failure, disable shared commands; do not invent an offline shared job.

### Historical progression and individual campaign restoration

Shared jobs use the monotonic world elapsed time. Pause/resume and speed changes therefore affect every staff member consistently. Completed jobs append immutable effective-time level changes; pending authoritative deadlines may be projected locally at the same instant. Bounded history (at most the finite facility/castle upgrades, under 2,200 entries) is delivered separately from the two-MiB personal save. Offline progression integrates the old level up to each effective time and the new level afterward, including exact monthly boundaries. It also uses personal facilities, home, ownership and clan bonuses before admission. The one-time `settings.staffClanPolicyStart` records the shared elapsed time at the first shared-source request after the family update. Between admission and `clanSinceElapsedMs=max(admission,policyStart)`, legacy staff use shared Kyoto Gosho facilities with their original clan bonuses; thereafter they use 德川家. This prevents the new family from retroactively changing previously unprocessed v3.7 income. Latest shared levels are never applied retroactively to an entire offline period.

The engine receives roles only through trusted `fromSave`/constructor options `{isAdmin,isStaff,staffBase}` or atomic `setRoleAccess({isAdmin,isStaff})`. UI metadata is separate: `data.staffClan` has `{name:"德川家",home:"kyoto_gosho",leader:"徳川家康",…}`, while `data.adminClan` keeps Edo and the special leader spelling. `applyStaffBase(base)` returns `{ok,changed}`; older or identical shared revisions cannot rewind the overlay. `exportSave()` writes personal facility/Kyoto Gosho development, not projected shared levels/history. `state.staffService={baseId:"kyoto_gosho"}` is a compatibility marker for old personal jobs and cleanup, never an entitlement. Forged `isStaff`, `isAdmin`, `role` and `staffBase` save fields cannot grant protected castles or alter shared progress.

On the first authoritative save read after appointment, a guarded transaction preserves a full canonical personal campaign, the membership term and its admission time, then fixes the live home at Kyoto Gosho. Before capture reset and after accepted personal castle progress, the preserved original home's development is updated in the same successful save transaction. Personal construction started before appointment continues to complete into the personal facility copy. A shared completion cannot overwrite it.

Dismissal records the world elapsed time atomically with the role change. Restoration advances the staff period only up to that exact time using historical shared levels, then returns to the original personal **clan and home** with retained development. Ownership is renamed using the exact previously owned set in both directions. NPC castles already carrying the destination family name are neutralized before the rename, so neither ordinary Tokugawa land nor a former family's NPC land is accidentally acquired. Current-role identity, field, online, search, friend and achievement projections use the normalized family immediately (general public displays use `徳川家`); dismissal can project the original family from its private backup before the first restoration sync. Current individual currencies, officers, research, jobs, gifts and remaining territory are retained; invalid governors are removed and command capacity is clamped to the restored personal keep. Shared-only castle ownership is removed. Reappointment has a new unique term even in the same real millisecond, preventing a previous term's delayed requests from committing into it. Operator promotion restores the personal campaign before applying operator Edo/德川家 assets. A staff period that spans world cycles keeps exactly-once cycle receipts and the shared base's growth.

Long disconnected departures are processed in bounded chunks of at most 86,400 world seconds per sync request. A saved intermediate checkpoint returns 409 `STAFF_TRANSITION_PENDING`; visible automatic sync continues from that checkpoint without replaying rewards. Shared permission is already revoked. No unbounded simulation or synthetic retroactive cycle grants occur in one request.

Version 3.22 adds `kyoto_gosho` as the 129th canonical castle and moves only the staff protected-base role from `sunpu`. Migration `0019_kyoto_gosho_court` moves the shared singleton, current jobs, history and receipts without resetting growth or payments. Legacy 128-castle personal saves acquire the canonical Kyoto Gosho record. A legacy staff service marker at Sunpu moves the protected home and its jobs to Kyoto Gosho while restoring ordinary Sunpu. Current `personalBaseCastle` metadata accepts the former `personalSunpu` alias on reads for compatibility. Sunpu remains a normal, selectable, capturable castle with the ordinary level-32 cap; an ordinary Sunpu campaign is never relabeled as Kyoto Gosho. Existing staff campaign backups and dismissal restoration retain their original personal home and development.

Public achievements are emitted once per authoritative shared-job completion, naming the initiating staff member, the Kyoto Gosho facility/castle and achieved level. Completion history, private campaign backups, costs and resource totals are not public. The shared source is private to staff and the operator.

## Consecutive facility construction

Ordinary facilities and the shared Kyoto Gosho facilities may reserve consecutive upgrade stages through level 32. Each action reserves exactly one level, immediately pays that level's resource cost and consumes one command. `costs(id)` quotes the next level after the existing queue tail; `costs(id,fromLevel)` explicitly quotes a given starting level. A queued level has no production or unlock benefit before its own completion. Castle upgrades remain single-stage operations and retain the ordinary/capturable-metropolitan/Edo/Kyoto Gosho limits of 32/48/64/128.

Capacity counts distinct non-research `kind:id` chains, not the number of reserved stages. Extending an existing facility chain is allowed when all slots are occupied; starting a new chain still requires a slot. A facility chain advances only its first unfinished stage. On completion, the following stage starts immediately, with costs already paid. Saved private jobs retain the existing fields `{kind,id,remaining,total,remainingSeconds,totalSeconds,targetLevel}`. Their targets must be contiguous from the completed level, and every future stage must have its full own duration remaining. At most 192 private construction stages plus one research job are accepted. Unknown presentation fields such as `shared`, `queued` or `startedBy` are stripped from personal saves.

For shared jobs, the server computes `startedElapsedMs=max(currentElapsedMs,previousStage.completesElapsedMs)` and `completesElapsedMs=startedElapsedMs+totalSeconds*1000`, using the price at the previous tail's target level. The receipt adds `queued`, `queuedAtElapsedMs`, and `queuePosition` (the number of preceding stages when reserved, starting at zero). Each job also records its reservation time. The shared source accepts at most 192 pending stages, grouped within the same shared-slot limit. Existing role, lease, revision and request-replay guards apply to each reservation; a lost response cannot reserve or charge a second stage.

`constructionJobs()` provides derived display fields for both personal and shared work: `queued`, `startsInSeconds`, `finishesInSeconds`, `remainingSeconds`, and `queuePosition` (the currently displayed chain position, starting at one). Waiting time is separate from a stage's own duration; future stages therefore show zero elapsed work. Personal jobs always receive `shared:false` from the engine. Progress is integrated at each stage completion, including offline catch-up and exact monthly boundaries. Pre-appointment personal chains continue in the private campaign through staff service and dismissal. Shared chains and their history survive cycle changes. Old saves containing only single-stage jobs remain valid without a schema migration.

## Tactical operation planner

The operation planner is a deterministic, game-specific tactical evaluator. It accepts Japanese instructions for conserving troops, prioritizing weak castles, expanding rapidly, a target castle or region, excluded castles/regions/families, minimum win chance, reserve troops/rice and a battle limit. Explicit zero battles and global attack prohibitions stop the operation. Target exclusions take precedence; conflicting, unsupported or unrecognized instructions return an error and cannot start. The UI presents the interpreted summary before an explicit start. No external language model receives the text and there is no new backend attack route.

The engine contract is:

| Method | Result and behavior |
|---|---|
| `compileStrategy(text)` | `{ok,policy,summary,recognized,warnings,message}`; compiles at most 500 characters without modifying the game |
| `planStrategy(policy)` | Read-only `{ok,action:"attack"|"wait"|"stop",code,reason,progress,alternatives,…}`; consumes neither resources nor RNG |
| `executeStrategy(policy,decision)` | Re-evaluates current state, validates the exact decision token and calls the existing battle action at most once; returns `battle`, `shouldStop`, `stopReason` and the next decision |

An attack decision contains `castleId`, `castleName`, `tactic`, `tacticName`, `troops`, `foodCost`, `winChance`, `estimatedLoss`, `reserveAfter:{troops,rice}`, and a private in-memory `token`. `reserveAfter.troops` is the uncommitted reserve, while `estimatedLoss` is a probability-weighted estimate, not a guaranteed casualty count. Up to three castle alternatives are included. The planner evaluates the existing tactics and several deployment sizes with `previewBattle`, respecting minimum win chance, deployment cost and reserve budgets. Weak-castle priority uses a consistent defense measure across tactics, then compares tactic scores for that castle. A distant target can be attacked directly. The planner selects eligible castles in the requested region or explicit target set without requiring an adjacent route. Travel still uses the distance from the closest owned castle.

Eligible CPU castles nationwide on the personal world map are candidates, regardless of adjacency or distance. Edo and Kyoto Gosho are always excluded, including for their privileged owners. Current ownership, treaties, excluded targets, troop counts, rice, command availability, game outcome and shared-staff source readiness are checked again before execution. The policy is bound to the campaign, cycle, clan, home, role, world and starting battle count. The token covers the complete current game state and policy; another action, manual battle, time advance or replayed decision requires a fresh plan. Manual battles also count toward the operation's configured maximum (default five, maximum twenty).

The app owns the active run and its eight-real-second interval. Before every step it checks visibility, current linked writer permission, current campaign/role, shared-clock readiness and a running clock; it applies current time, flushes, rechecks and obtains a fresh decision. One successful battle is durably saved before continuing. It stops on defeat, target completion, battle limit, hidden page, lost write permission, identity/campaign/role/cycle change or a paused clock. Insufficient resources or commands cause a wait, and short-lived conflicting UI transactions can defer a step. Automatic attacks are never replayed during offline catch-up or performed while the page is closed. A stopped run requires an explicit new start. Linked results continue through the existing save revision/lease contract; the planner does not claim server attestation or general anti-cheat protection for client-authored battles.

## Walking rewards

All player roles may explicitly start foreground walking detection. A detected step awards **2 gold, 2 rice, 2 wood, 2 stone and 2 magatama**, subject to each existing balance limit of 999,999,999. This uses real elapsed time and does not consume commands, advance the game clock, require an undefeated campaign, or change with world pause or speed. Device motion is an estimate supplied by the client; the server does not attest physical walking. No location, raw accelerometer samples, health history or background activity is sent to these routes.

| Method / path | JSON body | Additional result fields |
|---|---|---|
| POST `/walking/start` | `{requestId,deviceId,expectedRevision,campaignId}` | Full sync snapshot, `walkingSession`, `walkingRules`, `idempotent` |
| POST `/walking/claim` | `{sessionId,sessionToken,seq,totalSteps,activeMs,finish?,deviceId,expectedRevision}` | Full sync snapshot, `walkingSession`, `walkingRules`, `receipt`, `idempotent` |

```js
walkingSession = {
  id:"walk_…",token:"HMAC-SHA256-base64url",campaignId:"campaign-uuid",
  startedAt:"2026-11-21T00:00:00.000Z",lastSeenAt:"…",expiresAt:"…",
  lastSeq:0,totalSteps:0,activeMs:0,closed:false
}
walkingRules = {
  rewardPerStep:2,maxStepsPerSecond:4,heartbeatMs:5000,windowMs:30000,
  jitterSteps:2,deliveryToleranceMs:1000
}
receipt = {
  id:"walk_…:1",sessionId:"walk_…",seq:1,totalSteps:10,deltaSteps:10,
  activeMs:5000,rewards:{gold:20,rice:20,wood:20,stone:20,magatama:20},
  revision:19,closed:false
}
state.walking = {
  version:1,campaignId:"campaign-uuid",localSteps:0,serverSteps:10,
  localSession:null // or {id:"local-session-uuid",totalSteps:12,closed:false}
}
```

The client flushes its current game save before starting or claiming. Start requires its exact campaign ID, save revision and current writer lease. The start request ID is durable and scoped to the authenticated player: retrying it returns the same session and token without extending its original window. A different start cannot replace a live session for that campaign (`WALKING_ACTIVE`). A finished, expired or former-campaign session may be replaced. The token signs the player ID, session ID, campaign ID and immutable start time with a purpose-separated HMAC key generated once in private server settings. No additional environment secret is required. Never place this token in a URL, public response or log.

Claims use cumulative foreground `activeMs` and cumulative `totalSteps`, starting with sequence 1 and increasing exactly by one per newly accepted report. The unique `(sessionId,seq)` receipt stores a hash of sequence, total steps, active duration and finish flag. Persist that exact payload before transport. A lost response is retried with unchanged payload and the latest device ID/revision. A previously accepted payload returns the same receipt before checking expiry or the old save revision; it never grants again. An altered payload for an already accepted sequence returns `WALKING_SEQUENCE_REUSED`. Reloads may create a new document device ID: the same authenticated player can resume with its signed session and **current** writer lease. The prior device cannot mutate after takeover. A different account cannot use the token, and a new campaign cannot receive an old session's uncredited steps.

New claims credit only `totalSteps - serverSession.totalSteps`. A single conditional receipt insert checks the current personal save revision, writer device and unexpired lease, campaign ID, current operator/staff membership term, current active session, its prior sequence/totals, and account-ledger revision. Its unique attempt nonce gates the personal resource/save update, cumulative account counter, session heartbeat and close flag in the same D1 batch. A statement failure rolls everything back. A positive step delta increases the personal save revision once; zero-step heartbeats and a zero-step finish update only the walking ledger/session. Simultaneous identical reports share one receipt; competing totals cannot both commit.

Recommended heartbeats are every five real seconds. The 30-second `expiresAt` is the inactivity window after which another explicit start may replace a session; inactivity alone does not close it. A same-session claim may renew the window later when it is still the account's active session and the caller holds the current writer lease. `activeMs` cannot exceed the real server time since session start, and session-wide credited steps cannot exceed `floor(4 * min(activeMs, realElapsedMs) / 1000)`. The cumulative limit has **no** free jitter allowance, so repeatedly starting and finishing cannot produce free steps. A newly credited report requires at least 250 real milliseconds since the previous report and positive additional active duration. Individual delivery intervals permit at most one second of network-timing variation and two steps of delivery jitter, still subject to the strict cumulative limit and a 30-second active-duration bound. These are rate and transport checks, not proof that the device moved. There is no daily reward cap.

Closing the walking panel or navigating inside the game keeps the same counting session. Only the explicit finish control sets `finish:true`. Backgrounding, permission loss, a sensor gap or an unavailable writer/network suspends capture without closing the session. Preserve the signed session, cumulative totals, pending exact payload and continuation intent; resume the same record after access returns. Active duration is measured only from valid, closely spaced sensor readings. Time away from the page never generates duration or steps. Stop accumulating before the unsent active-duration tail reaches 30 seconds, reconcile its exact receipt, then resume capture. An authenticated claim after a long gap may settle this bounded tail without finishing when no session or campaign has replaced it. Session replacement and a resumed claim race on the account ledger revision, so only one can commit. Explicit finish and accepted-receipt replays retain the same cumulative and idempotency rules. A closed or replaced session cannot resume.

A persisted finish request stays finished after reload. A persisted running record may resume after restoration and permission checks; platforms requiring a fresh user gesture display a reconnect control. The brief `reason:applying` interval of a verified writer with a valid lease permits sensor counting but continues to block new claims until canonical-save application completes. Role confirmation, identity/campaign changes and actual writer-lease loss never grant counting authority.

`rewards` contains the actual amount added after applying each balance cap. `deltaSteps` records all newly credited steps even if an asset is already capped. The account ledger is independent of game-save imports and gift receipts. PUT `/sync` normalizes `walking.serverSteps` to the authoritative account total; importing an old counter never rewinds the ledger and never tops up previously spent/restored currency. Ordinary CAS rejects a save written with the revision from before a walking award. An intentional old-save import with a current revision retains the existing game's restore semantics; this client-authored game does not provide general anti-cheat verification of imported wallet balances.

Unlinked local mode uses `beginLocalWalkingSession(id)`, `applyLocalWalkingProgress(id,totalSteps)` and `endLocalWalkingSession(id)`. These return `{ok,changed,deltaSteps,totalSteps,rewards,closed,message}` on success. A currently active local session cannot be replaced without finishing; repeated/lower cumulative totals do not grant again, and a delayed old session cannot mutate a newer one. Save/export preserves the local ledger. A new game creates a fresh random campaign ID. Pre-feature saves load a stable `legacy_v1` campaign and zero counters. Linking a guest uploads its already-awarded assets normally; its `localSteps` are **never** reported again as server walking claims. The client partitions pending records by account and campaign and stops/isolate them on identity or campaign changes.

Common failures are 400 `INVALID_INPUT`, `WALKING_RATE_EXCEEDED`, `WALKING_TOTAL_EXCEEDED`; 403 `WALKING_SESSION_INVALID`; and 409 `WALKING_ACTIVE`, `WALKING_CAMPAIGN_CHANGED`, `WALKING_SESSION_CLOSED`, `WALKING_SEQUENCE_REUSED`, `WALKING_SEQUENCE_CONFLICT`, `WALKING_CHANGED`, `LEASE_REQUIRED`, `REVISION_CONFLICT`, or an existing bounded cycle/staff transition error. New start attempts are limited to 30 per real minute and new claim attempts to 120 per real minute per account; accepted receipt replays do not consume those limits.

## Private correspondence from player bases

Selecting another player's base can open a private conversation with that player or an external correspondence thread with their currently selected guild. Every route is authenticated. These communication operations do not require the gameplay writer lease or a running world clock and do not modify game assets.

| Method / path | Body / query | Result fields |
|---|---|---|
| GET `/letters/recipient` | `?playerId=u_…` | Current safe `player` projection, including current guild |
| GET `/letters/summary` | none | `unreadCount`, `unreadThreads` |
| GET `/letters` | `?limit=30&cursor=…` (max 50) | `threads`, `unreadCount`, `unreadThreads`, `nextCursor`, `playerEvaluations` |
| POST `/letters` | `{requestId,targetPlayerId,destination:"player"|"guild",guildId?,text}` | `thread`, `message`, `idempotent` |
| GET `/letters/:threadId` | `?before=seq&limit=40` or `?after=seq&limit=40` (exclusive cursors; max 100) | `thread`, chronological `messages`, `hasOlder`, `nextBefore`, `hasNewer`, `nextAfter`, `readCursor`, `playerEvaluations` |
| POST `/letters/:threadId/messages` | `{requestId,text}` | `thread`, `message`, `idempotent` |
| POST `/letters/:threadId/read` | `{through:seq}` | Accepted `through`, `unreadCount`, `unreadThreads` |

Thread IDs are opaque `lt_` identifiers. A thread projection includes `id`, `kind`, `title`, `peer` or `guild`/`sender`, `contextPlayer`, an explicit `visibility` explanation, `unreadCount`, `lastSeq`, `updatedAt`, `canReply`, and a last-message preview. Messages contain only `{id,seq,threadId,authorId,authorName,text,createdAt}`. Treat all names and bodies as plain text. A body must contain 1–1,000 Unicode characters after normalization/trimming; forbidden controls and unrecognized body fields are rejected. New messages share a limit of 20 per real minute per sender.

A player conversation is shared only by its exact two participants. A guild correspondence thread is shared by its external sender and the **current** guild members. It never grants access to internal guild chat and does not copy posts from that chat. The initial guild request must include the guild ID shown during recipient selection; the transaction checks that the selected player is still a member of that guild. A changed target membership returns `LETTER_TARGET_CHANGED`, with no thread/message/receipt written. Replies remain bound to the original thread's guild, with membership checked again at commit. A former member loses access; a current member can see the shared guild correspondence. Operator/staff role alone does not bypass private correspondence permissions.

Initial sends and replies persist a sender-scoped request ID and a hash of exact destination/text. The atomic receipt insert gates thread creation, message insertion and thread-head update. Retrying a lost response returns the same message without resending; an ID reused for different content returns `LETTER_REQUEST_REUSED`. Read and replay responses verify current access, including after membership changes. Read cursors advance monotonically and only up to that thread's current head; loading history does not itself mark new messages read. `before` pages older history, while `after` fetches new messages in increasing sequence order and returns a continuation when more than one page arrived; they cannot be supplied together. Unread counts exclude the viewer's own messages. There is no automatic sending to other users merely from selecting a base.

## Deployment

Use a dependency-free Cloudflare Worker ESM with `env.DB` and private `env.BUCKET`. Required manifest bindings: `d1:"DB"`, `r2:"BUCKET"`, no `static` field. Sites provisions the R2 bucket; no public object bucket URL is required.
After any frontend engine change, run `node scripts/sync-game-runtime.mjs <absolute frontend dist>` and verify exact engine parity. Run `node scripts/build.mjs` to combine `worker/game-officers.js`, `worker/game-engine.js`, `worker/letters.js`, `worker/trade.js`, `worker/moderation.js`, `worker/premium.js` and `worker/index.js` into one deployable `dist/server/index.js` Worker ESM; `worker/game-runtime.js` remains the source/test import adapter. Do not deploy a raw copy of `worker/index.js` without its modules; preserve `drizzle/` in source so Sites packages and applies the schema migrations. Apply `0000_social` through `0020_branch_states` using the append-only journal. The previously recorded migration files and journal entries are unchanged. `0001_cloud_sync` creates the device session and cloud-save tables; `0002_world_clock` adds the singleton clock; `0003_shared_field` adds field operations, relations and battles; `0004_staff_roles` adds support membership and its operation ledger; `0005_user_avatars` adds image metadata; `0006_guild_assets` adds guild roles, pooled balances and ledgers; `0007_world_cycles` adds save cycle markers, settlement receipts and public achievements; `0008_staff_base` adds staff membership terms, the historical shared staff base and private campaign backups; `0009_walking_rewards` adds independent walking accounts, signed-session metadata and cumulative receipts; `0010_base_letters` adds private/guild correspondence threads, messages, sender request receipts and per-reader cursors; `0011_player_trades` adds escrowed proposals, operation receipts and unclaimed proceeds/refunds; `0012_player_moderation` adds account access generations, private operator receipts and the initial global content-revision row. These migrations do not change existing player data. No table creation or schema alterations occur inside request handling.

Default CORS origins: the API's own origin, `https://www.kasai-solutions-inc.com`, the previous `https://uni-tadayasu.github.io` origin, `http://127.0.0.1:4173`, and the literal `null` origin for offline file HTML. No credentials/cookies are allowed. The custom-domain allowance is an exact HTTPS origin match, not a suffix or wildcard. Keeping the previous origin allows an existing signed-in device there to issue its own pairing code during migration.
For a different hosted frontend, set `SENGOKU_ALLOWED_ORIGINS` to its exact origin, or comma-separated exact origins. Do not include paths or wildcards.

Every response sets `Cache-Control:no-store` and `X-Content-Type-Options:nosniff`. CORS preflight permits GET, POST, PUT, PATCH, DELETE and OPTIONS with Authorization and Content-Type headers. Bodies are stream-limited to 16 KiB except the two-MiB sync-save endpoint and 70-KiB avatar JSON endpoint. SQL values are bound parameters; treasury column names come only from the fixed five-resource allowlist.
No environment values, plaintext keys, or bearer tokens are logged. Admin state is server-owned; client flags and sender fields are ignored.

The Worker uses D1 `prepare`, `bind`, `first`, `run`, `all` and `batch` APIs. It does not issue manual `BEGIN`/`COMMIT` statements or rely on Node APIs at runtime. D1 batches execute their prepared statements in order as one transaction and roll back on a statement failure; this is the basis of atomic pairing-code consumption. The Worker uses the ordinary D1 binding without read-replication sessions, so reads and writes address the primary database. See the [official D1 database API documentation](https://developers.cloudflare.com/d1/worker-api/d1-database/#batch).

## Premium cosmetics and Stripe snapshots (3.15.0)

Migration `0013_premium_purchases.sql` adds opaque purchase references, verified
event receipts, normalized checkout/invoice/payment/charge facts, risk holds,
subscription end times, cosmetic selections and operator review receipts.
`premium_grants` is a database view over those facts. It is not supplied by the
browser or by a game save. Cosmetic purchases do not change game resources,
magatama or combat. Version 5.10.0 additionally offers the separately described
reroll pass, which changes obtainable officer outcomes through server summons.

### Configuration and deployment

The public GitHub `server/` folder remains a reference copy. The actual Worker
is deployed from the dedicated Sites API project, with `worker/premium.js`
included in its build and migration 0013 applied through the existing journal.
Do not expose secrets in either repository or the browser configuration.

Runtime environment settings:

- `STRIPE_WEBHOOK_SECRET`: the signing secret of this exact **live** endpoint.
- `SENGOKU_PREMIUM_ENABLED`: only the literal string `true` enables new checkout
  links. Missing/other values keep purchases unavailable.
- `SENGOKU_STRIPE_PORTAL_URL`: an operator-configured HTTPS Stripe hosted login
  page under `https://billing.stripe.com/p/login/`. No game bearer token or
  identity file is sent to this page. A valid portal URL is required before a
  monthly purchase link can be issued.

The Worker does not hold a Stripe API secret key or call Stripe at runtime. It
uses signed snapshot events for fulfillment. Setting a catalog URL alone does
not make the service ready or grant ownership. Financial notifications continue
to be processed while the sale switch is off and while a player is banned.

Register a **snapshot** endpoint with API version `2026-09-30.endive` at:

`https://sengoku-tento.hisa-0128-1996.chatgpt.site/api/v1/premium/stripe/webhook`

Subscribe to these event types:

```text
checkout.session.completed
checkout.session.async_payment_succeeded
checkout.session.async_payment_failed
charge.succeeded
charge.captured
charge.updated
charge.refunded
invoice.paid
invoice.payment_failed
invoice_payment.paid
customer.subscription.updated
customer.subscription.deleted
refund.created
refund.updated
refund.failed
charge.refund.updated
charge.dispute.created
charge.dispute.updated
charge.dispute.closed
charge.dispute.funds_withdrawn
charge.dispute.funds_reinstated
radar.early_fraud_warning.created
radar.early_fraud_warning.updated
```

The eight existing Payment Links, Prices, Products, JPY amounts and modes are
fixed in `worker/premium.js`; the ninth, `reroll-pass-30d`, uses the four explicit
environment mappings above. The tenth, `castle-heritage`, uses its fixed identifiers
with the optional environment overrides described in the v5.16.0 contract.
The original products include `gold-banner`
(480 JPY, payment), `moonlit-castle` (980 JPY, payment) and `supporter`
(780 JPY, subscription). Links must retain fixed quantity 1, exact tax-inclusive JPY
totals and the corresponding product/price. Additional items, quantity changes,
discounts or currency conversion do not satisfy this fulfillment contract.
Changes to Stripe settings require matching server validation and tests before
sales continue.

### Player API

All player routes require the existing game bearer token and reject banned
accounts. Caller-supplied player IDs, ownership, prices or redirects are not
accepted. Each mutating SQL operation rechecks the account-access generation.

`GET /premium` returns:

```js
{
  ok: true,
  ready: false,
  player: {id: "u_…", name: "領主名", avatarVersion: null, evaluation},
  products: [{
    id: "gold-banner",
    owned: false,
    equipped: false,
    expiresAt: null, // ISO timestamp for monthly coverage, or null
    canPurchase: false,
    purchaseBlockReason: "preparing" // owned / subscription_exists /
                                    // portal_unavailable / null
  }],
  appearance: {nameplate: null, town: null, badge: null, ownedProducts: []},
  portalUrl: null,
  serverNow: "2026-11-21T00:00:00.000Z"
}
```

`player.evaluation` uses the same current public rank projection as other player screens, and `player.avatarVersion` resolves the current photo. Both fields are presentation data and do not grant payment rights.

`products` always contains the three catalog IDs. Expired monthly coverage may
retain its past `expiresAt`, but `owned` and the displayed badge become false.
An existing subscription whose actual end has not been confirmed blocks a
second monthly checkout even after paid coverage expires. This directs failed
renewals and delayed notifications to the portal instead of a duplicate plan.

`POST /premium/checkout` accepts only `{productId}` and returns
`{ok:true,productId,url}`. It inserts or reuses an unpredictable 256-bit reference
bound permanently to the authenticated player and product. The reference is
passed as `client_reference_id` to the exact permitted Payment Link. It is not a
bearer credential and contains no player name or token. References are retained
indefinitely so an older link does not produce an unassignable payment merely
because a local reference expired. Completed payments use unique Stripe IDs.

Checkout errors include `PREMIUM_NOT_READY` (503), `ALREADY_OWNED` (409),
`SUBSCRIPTION_EXISTS` (409), and `INVALID_PRODUCT` (400). A successful redirect,
email address, screenshot, imported save or query parameter alone never proves
payment. The issue endpoint is rate-limited to 20 calls per player per minute.

**Payment Link limitation:** an already-issued hosted URL is reusable outside
the game. Rejecting a second issuance prevents accidental repeat purchases in
the UI, but cannot revoke a browser's existing link or prevent every additional
Stripe subscription. Reconciliation/support must handle duplicate paid orders;
strict one-checkout enforcement would require server-created Checkout Sessions
or an equivalent provider-side restriction. No duplicate grant creates game
assets or transfers ownership between players.

`PUT /premium/appearance` accepts only `{slot,productId}`. Valid pairings are
`nameplate` / `gold-banner`, `vermilion-banner`, `silver-banner` or an earned seasonal
supporter choice; `town` / `moonlit-castle`, `sakura-town`, `snow-town` or
`castle-heritage`; and `badge` / `supporter` or `phoenix-medallion`.
`productId:null` removes that slot. The SQL statement verifies the current
server-derived ownership and account epoch at commit time. Missing ownership is
`PREMIUM_NOT_OWNED` (403). The response is the same snapshot as `GET /premium`.
Selections are not stored in the importable save, and a revoked or expired
selection is suppressed when read. `appearance.ownedProducts` is a duplicate-free
array of currently valid cosmetic rights, including earned seasonal choices;
clients must not depend on its order. It is independent of equipment selection: an
unequipped purchase remains visible, including before a selection row exists.
An account without current rights has `[]`. Holds, confirmed refunds, bans and
exact monthly expiry suppress the corresponding marks. A ban suppresses all
marks; after an unban only the rights still valid at read time return. Site
privileges never grant these purchase marks. New product constraints are applied
by the versioned migrations, including `0052_castle_heritage.sql`.

Public identity DTOs receive only presentation data; no customer, invoice,
charge, subscription, order reference, price, email or other private billing
details are exposed. The current-value fields are:

| Identity location | Appearance field |
| --- | --- |
| Profile, search/online list, friends, guild members, map players, trade sender/recipient, letter peer/sender/context player, mail participants | `appearance` |
| Chat message and guild asset ledger row | `appearance` |
| Authorized shared construction `startedBy` | `appearance` |
| Guild list or ranking owner | `ownerAppearance` |
| Letter message or thread `lastMessage` | `authorAppearance` |
| Field relationship target | `targetAppearance` |
| Battle result, replay or history participant | `attackerAppearance`, `defenderAppearance` |
| Achievement event player | `playerAppearance` |
| Chat/letter `playerEvaluations` update entry | `appearance` |
| Public profile's current home owner | `homeCastleAppearance` |
| Residency's current `lord` | `lord.appearance` |
| Event garrison `opponent` | `castleAppearance` |

Read-time projection updates historical names without rewriting stored posts,
battle/financial receipts or saves. An empty chat/letter message delta still
returns the current appearance for its authorized recent participants in
`playerEvaluations`; clients merge that value into cached names. Normal private
room and letter authorization remains in force.

### Public identity and private site permissions (3.15.0)

General player DTOs, including chat, field and guild displays, omit site role
fields (`isAdmin`, `isStaff` and site role labels). Public `clan` display maps the
reserved variant `德川家` to `徳川家`. Historical `staff-building` achievement
events are projected as ordinary `building` notices with neutral text. Public
field rules omit `operatorProtected` and `staffProtected`; combat target IDs,
actual combat modes, protection/capture rules and rewards remain available.
User-authored names, message bodies and arbitrary text are not rewritten.

The authenticated account's own top-level `user` retains its private permissions
on `/me`, `/sync`, profile updates, presence, session creation and device linking
or recovery. Already-authorized `/admin/*` and `/staff/*` management routes retain
the roles needed for management. Authorization, private saves, entitlements,
shared-base progression and database role records are unchanged. Public absence
of a role field is not an authorization signal. No endpoint grants management
access based on a client-supplied role or appearance.

### Notification validation and fulfillment

`POST /premium/stripe/webhook` is handled before game authentication. It accepts
JSON with a stream-enforced 512 KiB bound and verifies Stripe's HMAC-SHA256 over
the **exact raw bytes**, using the `Stripe-Signature` header and a five-minute
timestamp tolerance. It accepts live snapshots only, from the fixed API version
and the direct account endpoint; connected-account events are not fulfilled.
Invalid signatures return `STRIPE_SIGNATURE_INVALID` (400). Missing signing
configuration returns 503. No key, bearer token or complete payment payload is
logged or persisted.

Successfully verified notifications return
`{ok:true,received:true,duplicate,disposition}`. Supported, valid facts are
`accepted`; unrelated types are `ignored`; incomplete or mismatched data is
`quarantined`. The event ID, type, object ID, body hash, reason and server receipt
time are stored. Invalid financial snapshots can create a fail-closed hold on
the known object. Event receipt and all corresponding facts/holds are committed
in one D1 batch with an event-specific nonce. Duplicate IDs cannot apply twice;
the same ID with different content is `STRIPE_EVENT_CONFLICT` (409).

- One-time ownership requires a paid, completed Session tied to an issued
  reference, the exact allowed Payment Link/mode/currency/total, and a matching
  paid, captured Charge. Expanded Session line items, when present, must also
  match the allowed price and quantity. The normal unexpanded snapshot is
  checked through its exact Payment Link and total. An unpaid completion alone
  does not grant; a later valid async success can advance the same Session.
- Monthly ownership requires that subscription's Session/customer association,
  a paid invoice with the allowed Price/Product and one complete non-proration
  subscription line, an `invoice_payment.paid` allocation of the exact amount
  to a PaymentIntent, and its paid captured Charge. An invoice marked paid
  outside Stripe, or an invoice lacking its actual payment allocation, is
  insufficient. Both `quantity` and `quantity_decimal` are checked. The service
  period comes from the line, not the invoice's general accounting window.
- Monthly coverage starts and ends at that paid service period, using real
  server time. A reversible period-end cancellation request does not shorten
  coverage. Actual subscription termination caps it. A late earlier snapshot
  cannot reverse a confirmed end. Failed-payment events record status only and
  do not extend coverage.
- Refunds, disputes and fraud warnings can arrive before their payment facts.
  Holds are retained and joined after correlations become known, preventing a
  delayed success from restoring blocked ownership. Successful refunds,
  `charge.refunded`, lost disputes and conflicting or unverifiable financial
  facts cannot be cleared through the operator review API. Pending/failed/
  canceled refund notifications and unresolved or won disputes/fraud warnings
  remain conservative review holds; their later status does not automatically
  restore access.

No event timestamp is used as a universal ordering version. Facts, unique
resource IDs, real service periods and irreversible holds/end times determine
the result. A missing required snapshot leaves the purchase unfulfilled until
the corresponding verified event arrives. Operators must monitor quarantined
events and reconcile incomplete deliveries; this keyless Worker cannot fetch
missing Stripe objects by itself.

### Operator review of soft holds

Only the current `settings.adminUserId` identity may use these routes. Staff and
ordinary players are denied. Access generation and the current operator role
are checked in the committing SQL. This operation is for a human who has
verified the actual Stripe payment, refund/dispute and risk state; it does not
replace that investigation or create payment facts.

`GET /admin/premium/reviews?limit=20&cursor=…` returns active holds:

```js
{ok:true,holds:[{
  scope:"charge",objectId:"ch_…",revision:1,eventId:"evt_…",
  reason:"fraud_review",createdAt:"…",updatedAt:"…",canRelease:true,
  players:[{id:"u_…",name:"領主名",avatarVersion:null,evaluation}]
}],nextCursor:null,serverNow:"…"}
```

The players attached to each hold carry current `evaluation`, `avatarVersion` and safe `appearance` projections. Reading their rank or icon does not change a hold or entitlement.

The maximum page size is 50. `POST /admin/premium/reviews` accepts
`{scope,objectId,expectedRevision,expectedEventId,reason,requestId}`. `reason` is
the operator's Stripe verification explanation (8–500 characters); it must not
contain payment-card data, secrets or authentication tokens. Only `refund_review`,
`dispute_review` and `fraud_review` can be released. All other reasons return
`PREMIUM_REVIEW_FORBIDDEN` (403). Changed holds return `PREMIUM_REVIEW_CHANGED`
(409). The response is `{ok:true,review:{id,scope,objectId,revision,eventId,reason,
createdAt},idempotent}`.

The operator audit receipt and the release of exactly the observed hold
revision commit atomically. Every new risk event advances the hold revision and
re-blocks it. An older page or replayed review request cannot clear that new
event. A hard reason is never weakened by a later soft notification. Where both
Charge and PaymentIntent holds exist, each must be reviewed before derived
ownership returns. The underlying signed paid facts remain mandatory after
release; a review cannot grant an unpaid item, revive a refunded purchase, alter
a service period, or confer operator/staff privileges.

The independent `scripts/test-premium.mjs` suite uses only local signed fixtures,
blocks external fetches, and checks ownership binding, raw signatures, strict
product/quantity checks, event ordering, replay, rollback, paid periods,
subscription duplication guards, risk review, cross-surface ownership marks, public privacy, bans and save
independence. `scripts/test-public-identity.mjs` verifies role-free general DTOs,
neutral historical notices and unchanged self/management authorization. It does not make real payments or modify production customers.

## Timed battle events

The `timedEvents:true` health feature exposes a separate event system. The current primary operator selects a battle from the catalogue and a duration of 1–7 days, reviews the generated draft, and explicitly publishes it. Staff membership does not grant event administration. The planner is the built-in, bounded `game-ai-v1` game AI: it selects and evaluates fixed battle templates and tactics. It does not contact an external language model, interpret executable prompts, or accept client-supplied enemy strengths, scores, reward bundles or plans.

### Routes and visibility

All routes are under `/api/v1`. Event list/detail GETs accept optional authentication. Other routes require authentication, and `/admin/events` routes additionally require the current primary operator.

| Method/path | Body | Success response |
| --- | --- | --- |
| GET `/events` | — | `{ok,serverNow,events:[event]}` |
| GET `/events/catalog` | — | `{ok,version,battles:[{id,name,category,themeId,unificationEligible,description}]}` |
| GET `/events/:eventId` | — | `{ok,serverNow,event,progress,leaderboard}` |
| GET `/admin/events` | — | `{ok,serverNow,events:[event]}` |
| POST `/admin/events/generate` | `{battleId,durationDays,requestId}` | `{ok,serverNow,event,idempotent}` |
| POST `/admin/events/:eventId/publish` | `{requestId}` | `{ok,serverNow,event,idempotent}` |
| POST `/admin/events/:eventId/end` | `{requestId}` | `{ok,serverNow,event,idempotent}` |
| POST `/admin/events/:eventId/discard` | `{requestId}` | `{ok,serverNow,event,idempotent}` |
| POST `/events/:eventId/battle` | `{stageId,tactic,requestId,deviceId,expectedRevision}` | Full sync snapshot plus `{serverNow,event,progress,battle,rewardMailIds,idempotent}` |

`eventId` is `ev_` followed by 32 lowercase hexadecimal characters. New drafts require a catalogue `battleId`. The former `{name,durationDays,requestId}` body can replay a corresponding older receipt. `durationDays` must be an integer, not a numeric string. Extra body fields are rejected. An operator may retain up to 30 unpublished drafts; `discard` frees a slot and can only act on an unpublished draft. Draft generation is limited to 20 requests per minute per operator, management mutations to 30 per minute, and new battle requests to 30 per minute per identity. Successful replays bypass these new-operation budgets.

Public lists contain at most 20 published events with the currently active event first. Drafts and discarded plans return `EVENT_NOT_FOUND` (404) through public details, including when the viewer is the operator. The operator list contains at most 50 rows, prioritizes active events and drafts, and omits discarded plans. A stored discard receipt remains replayable and returns the current discarded DTO. A second publish request cannot restart or modify a published plan.

```js
event = {
  id:"ev_…", name:"桶狭間の戦い", durationDays:2,
  status:"draft" | "active" | "ended" | "discarded",
  startsAt:null | "ISO-8601", endsAt:null | "ISO-8601",
  endedAt:null | "ISO-8601", createdAt:"ISO-8601",
  plan:{
    schemaVersion:1, generator:"game-ai-v1", name:"桶狭間の戦い", durationDays:2,
    theme:{id,label,description}, synopsis, rules:[string], commandCost:1,
    tactics:[{id,name,description}],
    stages:[{id,name,description,enemyName,enemyPower,basePoints,
      recommendedTactic,tacticHint,tacticMultipliers}],
    milestones:[{id,title,points,gift:{gold,rice,wood,stone,magatama}}]
  }
}
```

Every plan has three immediately selectable stages (`stage-1` through `stage-3`), five allowed tactics (`balanced`, `charge`, `raid`, `siege`, `defend`), and three milestone rewards (`milestone-1` through `milestone-3`). Names, descriptions and battle logs are ordinary text and must be escaped when rendered. Publication fixes the stage templates, fallback enemies, tactic modifiers and rewards. Existing Ver.3.17.0 plans with `dailyAttempts:3` are normalized at the response/battle boundary to `commandCost:1`, with only the old participation rule replaced. Their stored plan, enemies, reward thresholds and gift amounts are not regenerated or rewritten. The seed and creator identity are private; event DTOs do not disclose operator/staff identities, roles, generation internals or request hashes.

Public event details and event management action responses resolve the selected battle's castle and return `event.opponent`, either `null` or `{castleId,castleName,lordName,defenseTroops,defensePower}`. Event lists carry the stored plan only. Each castle scenario and the historical scenarios mapped to a specific castle use that castle's current defender. Older plans without a catalogue ID use the title only when it identifies one mapped castle unambiguously. Ordinary castles use their current resident lord. Edo uses its designated defender, and Nijo, Osaka, Nagoya and Kyoto Gosho require a single eligible defender. An empty castle, an ambiguous defender, a field battle without a mapped castle, or a roaming encounter uses the plan's stage-specific enemy.

When an opponent is present, all three stages use its field `defensePower` as the enemy strength, including eligible alliance troops already stationed at that castle. Adviser predictions and battle resolution compare that strength with the participant's saved field attack power adjusted by the chosen stage's tactic multiplier. The server resolves the garrison again for a new sortie and checks it at commit. The battle response records the opponent at that sortie in `battle.opponent`, while `event.opponent` reports the current preview. A replay preserves the original battle, including its recorded strength and opponent. Earlier receipts may omit `battle.opponent`. Event combat leaves the defender's troops, resources and castle ownership intact.

### Personalized defense adviser

Active-event details and battle responses may include `progress.defenseAdviser` for the authenticated current sole lord of the target castle. Ownership is matched by user ID, never by display name. Visitors, other players, retainers, ambiguous defenders, ended events, and plans without an occupied target receive no private advice. Public event and leaderboard DTOs never contain this profile.

```js
defenseAdviser = null | {
  castleId, castleName, defenseTroops, defensePower, reinforcementTroops,
  headline, summary,
  measures:[{id,priority,title,detail}],
  stages:[{stageId,stageName,attackTactic,attackTacticName,defensePlan,reason}]
}
```

`priority` is 1–3, with 1 first. The bounded game adviser uses the same current field-defense projection as event combat: the castle's garrison and home/mobile troop contribution, castle and wall levels, completed discipline research, equipped army ranks, and eligible stationed alliance aid. It proposes six concrete preparation measures and a counterplan for each stage's most favorable attacking tactic. Attacker armies and choices are unknown, so it supplies no fabricated attacker strength or defense win percentage. These are read-only suggestions; they do not move troops, spend resources, change formations, or grant a defense bonus.

Before sending personalized advice, the response rechecks the observed defender ownership, save and role, event, common clock, shared development and aid conditions. If the observations changed, it clears `progress.defenseAdviser` to `null` and sets the private `battleEligibility` projection to `{canAttack:false,reason:"refresh_required"}`. A committed battle still returns its successful receipt and current synchronization snapshot; a later retry cannot spend a second command. Clients also clear the panel after identity changes or a null/mismatched adviser projection.

### Own-target battle eligibility (v4.9.9)

Authenticated progress includes `battleEligibility:{canAttack:boolean,reason:null|"own_castle"|"refresh_required"}`. It describes only the current viewer's target-ownership eligibility; normal event duration, writer, save, command and account requirements still apply. Guest details retain `progress:null`. The eligibility field is private and is never added to the public event, opponent or leaderboard DTOs. Clients must not infer attack permission from the presence or absence of `defenseAdviser`, which can be null for an ambiguous or changing defense.

The current actual lord of an ordinary target castle cannot start a new event attack against it. The same rule covers every eligible holder of a metropolitan target, including all claimants when the public opponent is ambiguous, and current fixed-residence defenders. Ownership uses authenticated user IDs and the current resident-lord/field-holder predicates; a matching display name or being a retainer is not ownership. Own-target progress returns `{canAttack:false,reason:"own_castle"}` and an empty attacking `advisers` array. The interface shows the defensive explanation, retains the private defense adviser when a single current lord can be resolved, and disables attack submission and attack-tactic application.

A new own-target battle returns HTTP 403 `EVENT_OWN_CASTLE` before writer/cycle settlement or any command, save, score or reward mutation. The target is checked again before resolution and in the atomic commit guard, including succession and role changes. A previously committed receipt is looked up first: becoming the target's lord later never invalidates that earlier battle or makes its replay spend another command. Missing or stale eligibility must keep new attacks disabled until a fresh authenticated response arrives.

### Clock, progress and battle results

Publishing starts the event at the server's real UTC epoch time. Its scheduled end is exactly `durationDays * 86,400,000` milliseconds later. The virtual world clock, pause, speed settings and world cycles do not affect event duration. Only one non-ended, unexpired event may be active, enforced in the publishing transaction. Expiry is derived on reads and writes, so an event ends on time without a scheduled job or an open browser. The operator may end it early; scheduled `endsAt` remains unchanged and `endedAt` records the early stop. An event which expires naturally reports `endedAt` equal to `endsAt`.

Every new sortie spends exactly one of the normal campaign commands, including a defeat. There is no daily event quota or separate event recovery timer. Normal commands recover once per 20 seconds of game time, up to `GameEngine.commandMax()` (`3 + floor(keepLevel / 8)`, maximum 7); world speed affects that normal recovery and pausing stops recovery. Remaining commands can still be spent while the world clock is paused. The existing `realtime.commandProgress` is preserved when spending a command.

Anonymous details return `progress:null`; signed-in players receive zero-valued progress before their first battle. `progress.command` reports the saved command count and normal capacity, or `null` when no usable campaign save exists. Staff capacity uses the shared keep level while commands remain personal. Clients should display the current game engine's live command state when available, using this saved projection only as a fallback. The former `attemptsToday`, `attemptsLeft`, `dayIndex` and `nextResetAt` progress fields are removed.

```js
progress = {
  points:0, wins:0, battles:0,
  command:null | {available:3,max:3,cost:1},
  defenseAdviser:null, // personalized object above, when available
  battleEligibility:{canAttack:true,reason:null}, // target ownership only
  rewards:[{milestoneId:"milestone-1",mailId:"m_ev_…",awardedAt:"ISO-8601"}]
}
battle = {
  id:"eb_…", requestId:"client-operation-id", createdAt:"ISO-8601",
  commandCost:1, commandBefore:3, commandAfter:2, playerRevision:42,
  won:true, points:120, stageId:"stage-3", stageName, tactic, tacticName,
  enemyName, playerPower, enemyPower, winChance:52, summary, log:[string]
}
```

`winChance` is an integer percentage. `commandBefore`, `commandAfter` and `playerRevision` describe the original committed battle; the top-level sync snapshot always reports current state. The server reads the synchronized saved army and morale and computes `GameEngine.armyStats()` using the shared officer runtime. A missing save returns `SAVE_REQUIRED` (409); a game-over campaign returns `BASE_UNAVAILABLE` (409); zero commands return `INSUFFICIENT_COMMAND` (409). The client cannot supply army abilities, remaining commands, a command cost or a random roll. The server generates the roll and saves the complete outcome in the operation receipt. Losing still earns the plan's small defeat award. All stages are available from the first sortie.

Event battles use the existing current-writer save workflow. `deviceId` and a nonnegative integer `expectedRevision` are required. `settleWriterCycle` validates ownership/revision and handles the normal role/cycle synchronization boundary. The saved common-clock anchor must be present and no more than 15 seconds behind the current common clock. At commit, the same transaction rechecks the writer lease, expected save revision, command availability, world-clock revision and live account/role access. On success it decrements `state.command`, increments the save revision and renews the same writer's lease. Event combat does not consume food or troops, capture castles or alter main campaign statistics. It never takes a lease from another device.

The response includes the standard top-level `user`, `save`, `revision`, `updatedAt`, `clock`, `staffBase`, `writerDeviceId`, `writerDeviceName`, `leaseExpiresAt`, `serverTime`, `writable` and `entitlements` fields. These self-only sync fields follow the existing identity privacy rules; general event/leaderboard DTOs remain role-free. The client must use the shared authoritative-operation gate: bring the game to the common clock, flush local changes, prevent competing local actions, POST the current writer/revision, then adopt or refresh the authoritative snapshot through at least the returned revision before permitting another mutation. A save based on the pre-battle revision is rejected, so an old local command count cannot overwrite the consumed command. Do not locally decrement a second time.

The leaderboard contains at most 20 players, ordered by points descending, wins descending, update time and stable identity. Entries are `{rank,playerId,name,points,wins,battles,evaluation,avatarVersion,appearance?}`. Active BANs are excluded. Current names, rank evaluations, photos and safe premium appearances are resolved by the existing common response projection; no operator or staff permissions are exposed.

### Atomic rewards and retry behavior

Migration `0014_timed_events` adds `timed_events`, `timed_event_requests`, `timed_event_participants` and `timed_event_rewards`; the command change needs no additional migration. Event points, cumulative battle counts and rewards remain in these tables. A shared `(actor_id,request_id)` ledger covers generation, publishing, ending, discarding and battles. The request hash includes the canonical action, event and stage/tactic choices, but deliberately excludes `deviceId` and `expectedRevision`. Reusing a request ID for different choices returns `REQUEST_ID_REUSED` (409). A valid retry returns the original battle and reward mail IDs with `idempotent:true`, plus the latest sync snapshot and current event/progress, even when commands are now zero, another device owns the lease or the event has ended. It never returns an old saved command count as the current state. Ver.3.17.0 receipts also remain replayable and do not acquire a retroactive command debit. The same request ID must be retained after an unknown network outcome.

For battles, one atomic D1 batch checks the active event and current command/save ownership; inserts a private commit receipt; writes the command debit and new save revision; adds points/wins/battles; and creates any newly earned reward mail. Every write is gated by the newly inserted commit nonce. Competing requests or an ordinary auto-save based on the same revision cannot both commit. Each `(event,player,milestone)` still has at most one award. A failing mail or award insert rolls back the whole battle, including the command debit and save revision. A lost response can be retried without rerolling, spending another command or issuing duplicate rewards.

Milestone gifts are delivered through the existing personal system inbox as `source:"system"` and `event:{kind:"timed-event",eventId,milestoneId}`. They use the reserved server-only `system:event:<eventId>:<milestoneId>` request namespace. The internal sender is the participating identity, which is not exposed as a human author or given mail-sending permissions. Battle responses list only the mail IDs first awarded by that battle. Event gifts remain receivable through ordinary `/mail/claim` after the event ends; the existing pending claim and save-backed `giftReceipts` rules still apply. This feature guarantees durable single issuance of the reward mail, and does not change the existing client-side gift application contract.

Other relevant conflicts are `EVENT_ALREADY_ACTIVE`, `EVENT_ALREADY_PUBLISHED`, `EVENT_DRAFT_LIMIT`, `EVENT_CHANGED`, `EVENT_ENDED` and `EVENT_STATE_CHANGED` (409). Existing `LEASE_REQUIRED`, `REVISION_CONFLICT`, `CLOCK_ANCHOR_REQUIRED`, `CLOCK_STALE`, `WORLD_CLOCK_CHANGED`, `CYCLE_SETTLEMENT_REQUIRED`, `ACCOUNT_ACCESS_CHANGED` (409), `ADMIN_REQUIRED` (403) and `ACCOUNT_BANNED` (403) apply. Rejected event transactions spend no command and create no battle, score, award or mail; normal prerequisite cycle/role synchronization may independently complete before the caller retries with the new revision.

`server/test-event-planner.mjs` checks bounded deterministic plans, legacy rule normalization and combat resolution without network calls. `server/test-events.mjs` exercises real Worker routes on local SQLite: authority, draft privacy and discard, single-active publication races, ordinary command spending/recovery, fourth and later sorties, stale-save and auto-save races, partial recovery progress, shared staff capacity, legacy plans, event-duration independence, reward delivery, replay, lost responses, command/revision rollback, expiry/end races, writer/clock/role/BAN guards, current avatars/ranks and leaderboard exclusions. These tests create no production events or accounts.

## Local verification (existing systems)

Run the `scripts/test-*.mjs` suites (excluding the `test-support.mjs` harness) using Node 24 or a Node version providing `node:sqlite`. In addition to social/sync/field/guild/avatar/staff/cycle coverage, `test-walking.mjs` verifies cumulative grants, real-time envelopes, delayed network delivery, simultaneous reports, response loss, reloads, account/campaign isolation, import handling and atomic rollback. `test-letters.mjs` verifies private/guild correspondence permissions, current membership, retry receipts and message/read cursors. `test-trade.mjs` exercises escrowed bundles, free exports, actor-only save updates, pending refunds/proceeds, authorization, limits, replay, races and rollback. `test-moderation.mjs` verifies sole-operator authorization, author-only text removal, bans and unbans using existing tokens, private access generations, in-flight operation races, atomic rollback, content-cache invalidation and trade refunds without touching production players. `test-construction-queues.mjs` verifies shared reservations, per-stage charging, conflicting requests, lost responses, caps, stage deadlines and personal staff-transition progress. Run the syntax checks for all Worker modules and the built Worker. Frontend `tests/test-walking-engine.cjs` verifies durable local grants and save migration separately from browser motion/controller tests; `tests/test-construction-queue-engine.cjs` verifies head-only progress and save/reload timing; `tests/test-strategy-engine.cjs` and the independent `tests/test-strategy-contract.cjs` cover parsing, exclusions, resources, decision replay, scope changes and stop conditions.

The avatar parser fixtures include baseline/progressive RGB/grayscale, restart markers and the actual Chrome canvas output; API tests use an isolated R2 map to cover cleanup races and uncertain DB responses. Recent-connection tests verify current-role SQL guards and rolling-window privacy. Clan tests verify reserved/ordinary character variants and deterministic migration. Guild suites inject mid-transaction SQL failures and post-commit response loss, concurrent duplicate/competing transfers, competing users' withdrawals, stale writers/revisions, membership/role revocation, promoted targets, protected private chat/history, preserved final funds and safe public ranking aggregation. All tests use local fixtures and do not modify production accounts, roles, saves, photos or messages.

The suites create an in-memory SQLite database, apply every journaled migration in order, generate a random test-only admin key in memory, and exercise the actual Worker. The D1 adapter runs each batch as an ordered SQLite transaction, matching D1's batch atomicity contract. Promise-based concurrent calls check revision conflicts, single-use pairing redemption, the single-operator claim, clock controls, repeated field requests, competing raids and consent-versus-attack races. The field suite injects a failing statement into an attack batch and verifies that both saves, the battle and the request record roll back, followed by a safe retry. The staff suite checks role separation, paired-device removal, appointment replay after dismissal, concurrent role operations and revocation between authentication and private chat SQL; it also tests transaction rollback and the primary-operator guard at commit time. A controlled server clock verifies disconnected elapsed time, equal time for different identities, pause/resume, speed changes, cooldown/alliance expiry and calendar wrap without resetting absolute time. The tests do not simulate network latency, a browser's lifecycle or the production deployment; those are separate integration checks. They do not contact a deployed service or send production messages.


## CPU roaming battles (3.18.0)

Authenticated `POST /roaming/battle` accepts `{encounterId,tactic,troops,requestId,campaignId,sequence,deviceId,expectedRevision,unitId,castleId,deploymentRevision}`. New battles require a current map unit. Historical pre-map requests without the final three fields can only replay an existing matching receipt; they cannot start a new template-only battle. No other fields are accepted. `campaignId` is the current `state.walking.campaignId`; `sequence` is `state.roaming.sequence`. Troops are safe integers from300 through the smaller of actual current troops, calculated troop capacity and1,000,000. At least one army officer, sufficient rice and one command are required. Paused common time stops command recovery but still permits spending already available commands.

The response includes the full authoritative sync snapshot plus `{battle,idempotent}`. The battle contains its matching request/campaign/sequence and encounter/tactic, deployed/lost/surviving troops, enemy losses, attack/enemy power, food/command costs, actual capped reward increments, prestige gain and game turn. The common engine computes six CPU archetypes with four tactics, using the exact enemy troop count in the server-owned deployment; castles, garrisons, conquest quest counters and automatic campaign counters do not change.

`0015_roaming_battles` stores one immutable receipt per actor/request and per actor/campaign/sequence. Receipt creation and personal save revision increment are conditional parts of one batch. Account access, writer lease, save revision, common clock revision, role term, shared-base revision, deployment revision and target availability must still match at commit. Retry returns the prior receipt with current sync data and never reapplies costs or rewards. `GET /roaming/history` returns the authenticated player's latest20 durable reports; it cannot select another player. Local-only play uses the identical engine and rolls the full mutation back when local saving fails.

For soldier trades, positive `troops` values participate in the existing escrow/proceeds/refund transaction. They debit or credit `state.troops`, never a castle garrison. Troops0 are omitted from canonical vectors and request hashes for historical retry compatibility. Net incoming troops must fit the authoritative dynamic capacity and1,000,000 hard limit. Already-over-capacity exports and trades with no net troop increase remain permitted. Unreceivable imports/refunds remain wholly pending; no soldier is silently discarded.

## Private dispatch forces (3.19.0)

All `/covert` endpoints require the current player's bearer token. There is no player selector for reading another player's force ledger, reports or incidents.

| Method / path | Additional body or query | Behavior |
|---|---|---|
| GET `/covert` | Optional `deviceId`, `cursor`, `limit` (client uses 100) | Own sync snapshot and `covert:{version,campaignId,sequence,rules,sources,targets,stations,reports,incidents,history,targetCursor,playerTargetTotal,online}`. Returns all 129 campaign castles plus one page of current field targets. Follow `targetCursor` to complete the player list. |
| POST `/covert/hire` | `sourceCastleId,count` | Pay the displayed gold/rice and one command; add units to the source reserve. |
| POST `/covert/dispatch` | `sourceCastleId,count,mode,target` | `mode` is `scout` or `station`. Pay rice and one command; privately report the destination's game state. Scouts return to reserve; station units remain deployed. |
| POST `/covert/recall` | `stationId` | Return surviving units to reserve without resource or command cost, including after the source is lost. |
| POST `/covert/retaliate` | `stationId,incidentId` | Spend one eligible, unconsumed source-attack incident, rice and one command. Resolve the stationed force's attack without capture. Player-target victories transfer half of each defending resource under the same capacity rule as field battles. CPU-target rewards are unchanged. Survivors remain stationed. |

Every POST also requires `{requestId,deviceId,expectedRevision,campaignId,sequence}`. `campaignId` is the current `state.walking.campaignId`; `sequence` is the canonical dispatch sequence. Reject unknown body fields, non-integer counts and invalid targets. A target is `{kind:"castle",castleId}` or `{kind:"player",castleId,playerId}`. Display labels, target intelligence, incident eligibility and battle results are always server-derived. A successful write returns the current sync snapshot, `covert`, `result`, and `idempotent`.

Source ownership and applicable capabilities are checked against current authenticated roles and the saved campaign. The public player projection does not expose these capabilities. Per-source reserve plus deployed population is limited to one quarter of calculated normal troop capacity, capped at 20,000. Ninja recruitment costs 3 gold and 2 rice per unit; ashigaru and Sento kuge cost 1 of each. Scouting rice is `20 + ceil(count * .2)`, stationing `30 + ceil(count * .3)`, retaliation `50 + ceil(count * .4)`. The current rules are included in the private snapshot so clients can show costs before confirmation.

Version 5.36.0 adds `sento_gosho` to the dispatch-source allowlist without adding it to the general major-city classification or changing destination/capture protection. The current Sento holder receives `unitType:"kuge"` and `unitName:"公家"` for this source. Hiring and new dispatches require both current authoritative Sento access and ownership; a client-supplied role or imported force ledger cannot grant access. Kuge reuse the ashigaru capacity, costs, movement, scouting, stationing, recall and retaliation rules, including the original per-source incident conditions. `features.sentoKugeDispatch:true` advertises support. The existing canonical force ledger and request receipts persist the new source; no new database table is required.

`0016_covert_dispatch` adds canonical `covert_states`, immutable `covert_requests`, `covert_battles`, server-generated `covert_incidents`, and `field_battles.defender_campaign_id`. PUT `/sync` strips the submitted dispatch section before save validation and restores canonical state. GET sync also restores canonical state. Imported or older saves cannot mint dispatch units, revive losses, fabricate reports, or rewind consumed incidents. This authority applies to dispatch state; it does not change the existing trust model for the rest of the campaign economy.

A retaliation incident must belong to the actor's current campaign and source, and occur after that particular station was committed. Field incidents use immutable incoming battle rows with a campaign binding and monotonic row cursor; station commit also compares the current cursor to close the read/commit race. CPU incidents are created only while existing server-side campaign advancement runs and are inserted under that save transaction's gate; the station sequence cutoff excludes later deployments even at the same game timestamp. Client-only CPU claims in sync uploads are ignored. The returned `stationIds` is the eligibility list for each incident. One incident can fund at most one retaliation across all stations and imported saves.

One D1 transaction gates the request receipt, actor save/revision, canonical force state, any defender loss and generic defender mail. It rechecks account access, actor writer lease, revisions, source roles, target roles/ownership, common clock, alliances and attack protection. Player-target results and private `covert.rules` expose `lootPolicy:"half-resources-v1"` and `lootFraction:0.5`; `result.battle.loot` and durable history record the actual four-resource transfer, with `lootCapacityLimited` when capacity limits the share. Protected reward-battle targets retain ownership, troops and facilities while paying this resource loot. Successful spying sends no target notification and performs no target mutation. Intelligence contains only numeric game resources, troop/garrison counts, castle/wall level, defensive power and aggregate army statistics; no credentials, private correspondence or site roles are returned. Retaliation uses generic battle mail and does not publish the actor's unit type or private station list.

Both the UI controller and shared mutation bridge keep the original request ID when a reply is lost. A temporary synchronization preflight, authentication interruption, rate limit or network error must preserve that pending operation for later result confirmation. A definite server semantic rejection may retire its own operation. Replays return the original receipt and fresh current snapshot without applying costs or losses again. Account/campaign/role changes invalidate the displayed context and cannot redirect an old request to a different player.


## National roaming deployments and approval (3.20.0)

`0017_roaming_deployment` adds a singleton deployment revision, immutable proposal payloads, durable management request receipts and per-unit victory cooldowns. Public deployment data contains no manager, staff, proposer or reviewer identities. All manager-only data stays in authenticated `/staff/roaming` and `/admin/roaming/*` responses.

| Method / path | Body or query | Result |
|---|---|---|
| GET `/roaming/deployment` | None; public | `{deployment,castles,serverNow}`. Deployment has `revision,totalTroops,squadSize,respawnSeconds,totalSquads`. Every one of the 129 castle summaries has `castleId,squads,troops`. |
| GET `/roaming/map` | `castleId` required; public | `{deployment,castleId,units,serverNow}`. Each unit has `unitId,encounterId,castleId,troops,slot,deploymentRevision,available,respawnAt`. `respawnAt` is epoch milliseconds or null. |
| GET `/staff/roaming` | Current admin or staff token | Current deployment, `{canApply,canApprove,canPropose}` capabilities and up to100 proposals, pending first. Admin sees all; staff sees only their own. |
| POST `/staff/roaming/proposals` | Staff only; `{requestId,expectedRevision,totalTroops,squadSize,respawnSeconds,note?}` | Save one immutable pending configuration. Does not alter the live deployment. |
| POST `/staff/roaming/proposals/:id/cancel` | Owning staff; `{requestId,expectedRevision}` | Cancel their own pending proposal. |
| POST `/admin/roaming/deployment` | Admin only; same flat configuration fields as proposal | Apply immediately without a staff proposal. |
| POST `/admin/roaming/proposals/:id/approve` | Admin only; `{requestId,expectedRevision}` | Apply exactly the stored proposal; no configuration edits are accepted. |
| POST `/admin/roaming/proposals/:id/reject` | Admin only; `{requestId,expectedRevision}` | Reject the pending proposal without changing deployment. |

Deployment totals are integer soldier counts from0 through20,000,000. Squad size is300–20,000; the last squad may be smaller. `ceil(totalTroops/squadSize)` must not exceed4096. Respawn delay is60–3600 real seconds, independent of the game clock's pause/speed. Defaults are384,000 soldiers in384 squads of1,000, respawning300 seconds after defeat. Squads are assigned round-robin to the129 canonical castle IDs; totals remain exact rather than being multiplied by local difficulty. Enemy power may reflect difficulty, while reported soldier counts remain the configured counts. Small squads have their rewards scaled down against their archetype baseline, so a tiny remainder cannot pay a full elite reward.

A proposal's ID is `rdp_` plus32 lowercase hexadecimal characters. Its DTO includes `id,status,expectedRevision,config,requestedAt,note,requester:{id,name},reviewedAt,appliedRevision,canApprove,canCancel`. Status is `pending`, `approved`, `rejected`, `cancelled` or `superseded`. A changed deployment, dismissal, changed staff appointment term, ban or promotion invalidates an older pending proposal. Approval is a one-plan decision; it does not grant continuing permission for later staff changes. At most10 proposals per staff member and100 across the current revision may be pending. Notes are limited to300 characters.

Every mutation has an immutable actor/request receipt with `{requestId,action,proposalId,appliedRevision}`. Action is `apply`, `propose`, `approve`, `reject` or `cancel`; `proposalId` is null for direct apply and `appliedRevision` is null for non-applying actions. Success returns the current management DTO plus `receipt,proposal,idempotent`. A matching replay returns the original receipt and current state without applying again. Request-ID reuse with different action, proposal, revision, configuration or note returns409. Uncertain outcomes must reuse the same request ID.

Application and approval increase deployment revision once and supersede other pending plans. The immutable proposal data, source revision, staff term, current admin identity and account-access guards are rechecked inside the same D1 batch as the request receipt and configuration changes. Cancel/reject versus approval and simultaneous competing changes have one winner. An expired staff appointment cannot be reauthorized by simply appointing the same account again.

A battle resolves the exact selected unit from the current deployment; submitted enemy troops or rewards are not accepted. The victory receipt, player costs/rewards and the unit's global cooldown commit atomically. A unit already defeated by another player rejects a new battle with409 `ROAMING_UNIT_UNAVAILABLE`; concurrent wins cannot both receive rewards. A defeat does not remove the unit. A replacement deployment invalidates previous unit identities; old battle receipts still replay safely. `battle` and saved history include `unitId,castleId,deploymentRevision,respawnAt` for map battles.

Errors include400 `ROAMING_MAP_REQUIRED` for new template-only battles,400 `INVALID_DEPLOYMENT`,409 `ROAMING_DEPLOYMENT_CHANGED`,409 `ROAMING_PROPOSAL_CHANGED`,409 `ROAMING_PROPOSAL_LIMIT`,409 `ROAMING_UNIT_CHANGED` and409 `ROAMING_UNIT_UNAVAILABLE`. Permission, identity and ban changes are checked again before returning private management data.

`node server/test-roaming-deployment.mjs` uses the real Worker and in-memory SQLite to verify public privacy, exact counts, immutable approval, cancellation/rejection, current-role/ban checks, concurrent winners, stale deployment/proposals, rollback, lost-response replay, zero deployment, canonical unit validation, shared cooldown and legacy receipt compatibility. No production accounts, configuration or battles are changed by these tests.


## Kyoto Gosho court (v3.22)

All paths are below `/api/v1`, require an authenticated, non-banned account, and return the current global `contentRevision`. An ordinary player's **current** evaluation must reach `court-7` / 従五位 / 35,000 points. Current staff, the operator and the active Regent are admitted by their current server authority. Evaluation and authority are rechecked against the same account/save/role generation before private results or writes are committed. A stale tab or imported role flag cannot retain access after demotion, BAN, a staff-term change or evaluation loss.

| Method and path | Body or visibility | Result |
|---|---|---|
| GET `/court` | Any authenticated player may check qualification | `eligible,requirement,evaluation,accessStamp,self,palace,features,thresholds,contentRevision` |
| GET `/court/chat` | Admitted players | Current public court conversation |
| POST `/court/chat` | `{requestId,text}`; text ≤300 characters | Committed message and idempotent replay |
| GET `/court/audiences` | Requester's own threads; current staff/operator/Regent can respond | Visible audience threads |
| POST `/court/audiences` | `{requestId,title,text}`; title ≤80, text ≤1,000 | New private audience thread |
| GET `/court/audiences/:id` | Requester or current court responder | Authorized thread and replies |
| POST `/court/audiences/:id/replies` | `{requestId,text}`; text ≤1,000 | Reply within the authorized thread |
| GET `/staff/court` | Current staff/operator/Regent only | Actual private roster, titles, contribution and leader |
| POST `/admin/court/leader` | Operator only; `{requestId,targetPlayerId}`; null clears appointment | Current leader appointment |

`self` carries the requesting player's own `title,merit,canRespond,canAppoint,canAppointOffices,isCourtEmperor`. `canAppoint` remains operator-only; `canAppointOffices` also admits the current verified 法皇. An optional current `appointedOffice` is independent of the primary `title`. Public staff/operator conversation authors are represented by the alias **朝廷**, without a public management roster or actual administrative account IDs. Only authorized formal members, the current Regent and operator can read the private court roster. Court messages do not grant currency, evaluation or contribution.

A completed shared construction contributes its `targetLevel` once to its initiator. The unique completed job ID and current staff or retained-membership term tie the ledger to real shared progress. New formal terms count only their own jobs; established pre-v5.25 staff terms retain their existing historical merit. Offices are 参議 at 0, 中納言 at 50, 大納言 at 200, 内大臣 at 500, 右大臣 at 1,000, and 左大臣 at 2,000 contribution points. The operator's 太政大臣 is fixed. An operator-appointed active staff leader becomes 天皇; the appointment token and staff term are checked again at combat commit. Dismissal or BAN invalidates the appointment, and reappointment as staff does not revive an old emperor appointment.

**Kyoto Gosho → Edo attacks require the currently appointed 天皇 or 摂政**, including attacks against an Edo branch and covert retaliation. The same gate is checked after all asynchronous reads and within the combat transaction. It does not affect ordinary attacks originating from another home. Kyoto Gosho remains an attackable, uncapturable reward base with castle level 128 and facility level 32.

Court writes use immutable per-player request IDs and a per-attempt commit nonce in the same D1 transaction as their data write. Same-intent retries return the committed result without duplicate messages or appointments. Existing moderation removes the targeted author's court text, scrubs their audience titles, preserves other participants' replies and durable request receipts, and increments the global content revision. Clients clear cached private views immediately on access loss and must not restore late responses from an earlier access stamp or content revision.

## Metropolitan branches and mandatory siege order (v3.22)

| Parent city | Maximum branches | Maximum branch level |
|---|---:|---:|
| `edo` | 4 | 8 |
| `nijo`, `osaka`, `nagoya` | 2 each | 24 |
| `kyoto_gosho` and ordinary castles | 0 | — |

A branch is attached to its owned parent city and uses one unique `north`, `east`, `south` or `west` placement. Edo permits one in each of the four directions, and the total record limit across all eligible cities is ten. It is not an additional castle, territory, roaming deployment site or cycle reward. The personal state shape is `{id:"edo_north",parentCastleId:"edo",direction:"north",level:0,fallen:false}`. Level 0 reserves the location during first construction. Jobs use `kind:"branch"` and ordinary resource/command/construction-slot rules. Repair uses `repair:true`, retains the completed level and restores defense only at completion.

| Method and path | Input | Result |
|---|---|---|
| GET `/branches` | Optional `deviceId` | Current full sync snapshot plus `campaignId,sequence,branchResolvedElapsedMs,branchState,parents` |
| POST `/branches/build` | Common fields plus `parentCastleId,direction` | Full snapshot, authoritative branch state, result and `idempotent` |
| POST `/branches/upgrade` | Common fields plus `branchId` | Same response shape |
| POST `/branches/repair` | Common fields plus `branchId` | Same response shape |
| POST `/branches/build-facility` | Common fields plus `branchId,facilityId` | Same response shape; creates facility Lv.1 after its paid job completes |
| POST `/branches/upgrade-facility` | Common fields plus `branchId,facilityId` | Same response shape; reserves the next facility level after its build or prior upgrades |
| POST `/branches/transfer-troops` | Common fields plus `from,to,troops` | Full snapshot, updated troop/branch projections, exact movement result and `idempotent` |
| POST `/branches/dismiss-troops` | Common fields plus `troops,confirmationKey` | Full snapshot, exact dismissed count and refunded resources, and `idempotent` |
| POST `/branches/assign-commander` | Common fields plus `branchId,officerId` | Same snapshot; result includes `branchId,officerId,commanders` |
| POST `/branches/remove-commander` | Common fields plus `branchId,officerId` | Same snapshot; result includes the remaining `commanders` |

Common fields are `{requestId,deviceId,expectedRevision,campaignId,sequence}`. Preserve the original campaign, sequence, action and target across an uncertain-response retry. The current writer device and personal revision may refresh after syncing. Use a distinct request ID for each new order. An exact retry returns its original receipt without a second charge. A reused request ID with a different semantic intent is rejected. Successful construction debits resources and one command at acceptance, writes the player save, the branch ledger and the receipt in one transaction. The commit gate compares the current role/access epoch, running world-clock revision, personal save revision, writer lease, campaign and authoritative branch sequence. Staff operations also compare the shared-base revision and retain personal construction progress.

Each Edo branch has six fixed facility slots; each Nijo, Osaka and Nagoya branch has twelve. `branchRules.parents[].facilitySlots` and `SENGOKU_DATA.branchFacilities` define the shared catalogue. All six core types are `farm,market,lumber,quarry,barracks,watchtower`. The other major cities additionally accept `granary,trade_port,sawmill,stoneworks,drill_ground,moat`. Unknown types and types outside a parent's catalogue fail. A completed facility cannot exceed its branch’s completed level. For a new reservation, the limit is the branch level projected after all earlier orders, bounded by the caps of 8 for Edo and 24 for the other eligible cities. Old branches without `facilities` have no built facilities; no levels or assets are automatically granted. Persisted `facilities` is an object from allowed IDs to integer levels. A missing key means zero.

Each branch owns one FIFO queue for branch construction, branch upgrades and all of its facilities. One nonempty branch queue occupies one ordinary construction slot. Additional orders on that queue consume resources and one command each, and other branch queues can progress concurrently within the available slots. The head advances first. A first-time branch build reserves its site at level 0 and permits later upgrades and facility orders that its scheduled levels support. Use the facility build route for level 1 and the upgrade route for each subsequent level, including when the first build is still pending.

Facility jobs use `kind:"branch",id:branchId,facilityId`. For a facility order, `L` is the level reached after its earlier reservations. Each resource charge is the catalogue base cost multiplied by `1 + 0.35L + 0.02L²` and rounded to an integer. Rice cost is zero. The duration is 60 seconds for `L<8`, 120 seconds for `8≤L<16` and 180 seconds thereafter. The personal save must own the eligible parent. A fallen branch accepts only one repair, and further construction orders can be placed once that repair completes. Paused clocks, stale writers, revisions, campaigns, sequences and commit-time role changes retain their existing guards.

For successful construction and upgrade orders, `result.branchId` and optional `result.facilityId` identify the target. `targetLevel` is the level after the order completes. `queuePosition` counts from 1, `queued` distinguishes a waiting order from the head, and `startsInSeconds` is the simulated wait at acceptance. The immutable receipt table keeps the existing `build/upgrade/repair` categories. Facility requests bind the exact route and facility ID to the request hash. The full snapshot exposes all active and waiting orders in `branchState.jobs`. Filter by branch ID to obtain their execution order. Each order has its own immutable absolute `completesElapsedMs` on the shared world clock. Appending an order preserves earlier deadlines.

The engine’s `branchFacilityStatus(branchId)` exposes completed `maxLevel` and projected `queuedLevel` for the branch, plus its first `job` and all `jobs` in order. Each facility entry exposes its completed `level`, first matching `job`, matching `jobs`, `quote`, `effectText` and `nextEffectText`. The facility quote includes completed `level`, projected facility `queuedLevel`, `targetLevel`, projected branch limit `maxLevel`, `cost`, `commandCost` and the queue position and wait. Quotes do not mutate game state. The display helper `constructionJobs()` adds `queuePosition,queued,startsInSeconds,finishesInSeconds`. Facility jobs also expose display names and retain their canonical IDs in storage.

Bonuses are `{income:{gold,rice,wood,stone},capacity,defense,siegeDefense}`; defense fields are decimal proportions. Only completed facilities on active owned branches contribute production and capacity. Flat monthly increments per level are farm100 rice, market45 gold, lumber40 wood, quarry35 stone, granary75 rice, trade_port35 gold, sawmill30 wood and stoneworks25 stone. They are added after main-town technology modifiers. Barracks adds150 and drill_ground100 to troop capacity per level, without granting troops. Watchtower adds0.01 per level and moat0.0075 per level to that branch's defense multiplier; moat is multiplied by the existing siege/tactic wall factor. Other branches and parent-city defense receive no facility defense multiplier.

Completed facility levels retain `facilityCompletedAt:{facilityId:[elapsedMs,...]}`, one integer timestamp per level in ascending order. The engine uses those boundaries during catch-up so a remote battle's projection of a completed facility cannot retroactively create production. The maps, timestamps and jobs are validated together and always reconciled from the authoritative branch ledger on ordinary uploads. The branch keeps completed facility levels when fallen, with effects disabled until paid repair completes; a siege cancels all unfinished orders at that branch, including waiting upgrades and facility work. Already-paid resources and commands are not refunded. Parent loss and role/cycle pruning remove attached construction and jobs, while finite stationed troops retain the withdrawal-only record described below. Imports cannot add levels, reset dates, accelerate work or revive effects.

`branch_states` stores the authoritative condition and immutable absolute `completesElapsedMs` for each started or waiting job. Uploads cannot create a branch, remove an intact defense, finish an upgrade early or revive a fallen branch. Server projections use the actual world clock, including pause/speed behavior; the ordinary save-clock tolerance does not shorten a branch deadline. A parent lost through capture, a role change or cycle settlement loses its attached buildings and jobs. The next owner receives no old branch buildings or stationed troops. Only branches of the retained home remain active after a cycle reset; other branches with stationed troops retain a private withdrawal-only record until those troops are moved.

The server-owned `resolved_elapsed_ms` cursor tracks branch progression across ordinary sync, field battles and repairs. Cursor-only progress does not change the semantic branch `sequence`, but transactions compare both values internally. Normal uploads derive CPU branch damage from the previous trusted checkpoint and ledger; imported branch conditions, RNG flags or removed parent ownership do not prove a defeat. A conflicting CPU prediction is corrected only at the branched parent: a parent still owned in the trusted replay retains its owner and defenses, while a parent still owned in the incoming save after a proved CPU capture retains the exact fallen branches and surviving paid jobs observed immediately before that capture. Unrelated incoming resources and progression are preserved, and repeated saves converge without a permanent conflict loop. Imported ownership alone never erases defenses; a loss without the required server proof still returns `BRANCH_PARENT_CHANGED`. Field captures, access revocation and cycle settlement retain their authoritative ownership rules. The private full snapshot exposes `branchResolvedElapsedMs`, which the verified sync bridge applies through `setBranchAuthority({resolvedElapsedMs})` before clock catch-up. That capability lives outside exported save state. It prevents an older defender checkpoint from replaying a historical CPU assault against defenses already changed by a later authoritative battle. The cursor is campaign-wide: historical assaults against any recorded branched parent at or before it are not repeated; current/future assaults and other income, jobs and command recovery continue. Actual role/campaign changes reset the runtime cursor, and stale identity/revision responses cannot supply it.

Field target DTOs contain branch choices and a parent attack reason while any completed, unfallen branch remains. `POST /field/attack` accepts optional `targetBranchId` alongside `targetPlayerId,targetCastleId,troops,tactic` and the usual writer/request fields. All completed intact branches must fall before any player can attack the parent. The branch gate also applies to personal CPU invasions and covert retaliation. Kyoto Gosho has no branches and therefore no branch prerequisite. Branch defense is computed from the same engine helper on client and server.

A successful branch attack returns `battleMode:"branch",branchId,branchName,branchFallen`; it clears that branch’s entire unfinished queue and marks it fallen, preserving its completed branch and facility levels. The attacker pays ordinary attack costs and troop losses. The branch encounter transfers half of the owner's four resources under the common capacity rule. It never captures territory, grants a separate fixed reward, transfers officers, damages parent troops or changes shared Kyoto development. Attacker/defender save and branch sequence comparisons prevent concurrent repair, combat or save writes from reviving an obsolete defense. A parent battle keeps the established reward/capture/raid semantics after the branch prerequisite is satisfied.

`0019_kyoto_gosho_court` and `0020_branch_states` are append-only migrations. Deploy the exact frontend/server engine pair and include `court.js` and `branches.js` in the portable API bundle, with their D1 migrations and journal. Focused local tests cover qualification, contribution, appointment revocation, access races, moderation, branch deadlines, idempotency, rollback, repair and siege ordering without production messages or battles.

### Finite troop transfers and branch commanders (v4.9.9)

`GET /branches` and successful branch mutations also return `troopTransferSequence` and `troopTransfer:{commandCost:1,sequence,endpoints}`. The top-level `sequence` remains the branch ledger sequence used in request bodies; `troopTransfer.sequence` is the separate finite-movement marker. Endpoint IDs are `army`, `castle:<castleId>` and `branch:<branchId>`. Each endpoint includes `id,kind,name,castleId,troops,capacity,available,canSource,canDestination,sourceReason,destinationReason,reason`; branch endpoints additionally identify their parent and fallen/retreating state. Check source and destination availability separately.

`POST /branches/transfer-troops` moves an integer `troops` from 1 through 100,000,000 between distinct eligible endpoints. It debits exactly that many actual soldiers from the source and credits the same amount to the destination, spends one command, and charges no resources. Castle/branch stocks cannot exceed 100,000,000. The `army` endpoint instead uses `availableTroopCapacity()`, including space reserved for departing or returning armies. Insufficient source stock or destination capacity rejects the whole operation. The result includes `from,to,troops,sourceBefore,sourceAfter,destinationBefore,destinationAfter,maxTroops,commandCost:1,cost:{},troopTransferSequence,message`.

Branch `stationedTroops` is an optional nonnegative finite balance, defaulting to zero on old records. It is distinct from `baselineTroops`, the defensive contribution derived from the parent castle. Only stationed troops can be transferred. Completed active branches accept incoming troops; unfinished branches do not. A fallen branch permits withdrawal but no incoming troops. Parent capture, loss of access or cycle pruning retains surviving stationed troops as `retreating:true,fallen:true`, without facilities, commanders or queued jobs. That private record grants no defense or production and accepts only withdrawals to the owner's eligible castle, army or other destination. It disappears after its balance reaches zero. This preserves branch-deployment balances without changing the existing reset rules for ordinary castle stocks.

The shared Kyoto Gosho castle stock is visible with `canSource:false,canDestination:false` and the reason `共同拠点の兵は個人の駐留兵として移動できません。`. A staff member can still move their personal field army and their eligible personal castle/branch stocks. A trusted transfer touching the saved personal home copies its exact resulting troop count, including zero, into the active staff campaign backup in the same transaction. Later shared-base refresh, dismissal or reappointment cannot restore the previous troop maximum.

Branch `commanders` is an optional array of owned officer IDs, defaulting to empty. Each completed Edo branch accepts one officer; each completed Nijo, Osaka or Nagoya branch accepts two. Assignment and removal consume neither commands nor resources. Placement rejects a non-owned officer, a duplicate within or across branches, an officer in the field army, and an officer serving as a governor. Army and governor assignment, including automatic governor planning, also exclude stationed officers. Fallen branches allow removal; unfinished or retreating branches do not accept assignments. These records assign existing officers and never grant a character, rarity or duplicate copy.

`POST /branches/auto-assign-commanders` (v4.9.10) accepts `{branchId,requestId,deviceId,expectedRevision,campaignId,sequence}`. `branchId` is an eligible owned branch ID or `all` for all eligible owned branches. The read-only engine plan uses current rank-adjusted leadership, intellect, then valor, with rank and officer ID breaking ties. It excludes all existing branch commanders, army members and governors; existing placements are retained. For `all`, deterministic branch ID order fills the first slot of each branch before any second slot. Unbuilt, fallen, retreating or foreign branches are skipped in a bulk plan and rejected as a specific target. Limited officers leave the remaining slots vacant. No eligible slots or candidates rejects without changes. Successful results include `branchId,assignments:[{branchId,branchName,officerId,name,rank,lead,intellect,valor}],remainingSlots,commandCost:0,changed:true,message`. The full intent and exact result are kept in the existing deployment receipt under the `assign-commander` category, so retries never recalculate or assign additional officers. The save and branch ledger update atomically under the same access/revision/sequence guards as manual assignment, with no migration or separate officer inventory.

Migration `0031_branch_deployments` adds `branch_deployment_requests` for `transfer-troops`, `assign-commander` and `remove-commander`, and `troop_transfer_states` for the per-actor/per-campaign movement marker. Request IDs share the branch operation replay lookup with construction receipts, so a reused ID cannot change its route or intent. Movement changes the saved `state.troopTransferSequence` and its authoritative marker exactly once; a branch-only commander change still updates the authoritative branch sequence and player-save revision. Source balances, private staff backup updates, branch state, marker and result receipt share the successful commit gate. Writer, revision, campaign, role, shared-base, clock or ledger races cannot leave a partial movement or assignment.

### Soldier dismissal with resource refunds

`POST /branches/dismiss-troops` accepts `{requestId,deviceId,expectedRevision,campaignId,sequence,troops,confirmationKey}`. `troops` is a positive safe integer no larger than 100,000,000 or the current main army reserve, `state.troops`. The confirmation key comes from the shared engine's read-only `troopDismissalQuote(troops)` and binds the campaign, movement sequence, available reserve, selected count and refund calculation. Changed troop stock or recruitment rates require a fresh review. Background resource production alone does not invalidate a review, but the full refund must still fit at execution.

The refund uses the **current recruitment unit rate**, including conscription, clan, governor and world-rule modifiers: `floor(troops * 0.32 * multiplier)` gold and `floor(troops * 0.45 * multiplier)` rice. Wood and stone are unchanged. This is not a historical purchase-cost ledger. Rounding down prevents repeated tiny dismissals from minting the upward rounding used for recruitment. `maxTroops` in the quote is the largest reserve count whose entire refund fits the 100,000,000 per-resource caps. If any refund cannot fit, the operation rejects before removing any troops or spending a command; refunds are never silently truncated.

A successful dismissal spends one command, subtracts only main-reserve troops, adds the exact quoted resources, and increments `state.troopTransferSequence`. It does not dismiss hero formations, castle/branch garrisons, active marches or external dispatches. The result carries the dismissed count, remaining reserve, refund and movement marker. The save, refund, receipt and authoritative movement marker commit in the same guarded D1 batch. Dismissal uses the existing receipt category `transfer-troops`; its distinct route, confirmation and amount remain bound in the request hash and result JSON. Replaying the same request returns that receipt and the latest snapshot without a second refund. Reusing the request ID with a different intent rejects with `REQUEST_ID_REUSED`. No migration is required.

### Edo simultaneous campaign departures

`POST /edo/salvo` accepts `{requestId,deviceId,expectedRevision,campaignId,targets,troops,tactic,confirmationKey}`. `targets` is an ordered array of `{kind:"castle"|"branch",targetId}` following the existing **天下地図 campaign** target rules. This route does not accept player/field targets. The current authenticated Edo lord must own Edo and have it as the home; secondary operators and other residences do not qualify. Each selected target consumes one available command, with at most 35 targets in one wave. All existing ownership, protected-base, treaty, branch prerequisites and target-in-progress checks remain in the shared engine.

`troops` is the **total** main-reserve force for the whole wave, divided deterministically across the ordered targets. Every target receives 300–1,000,000 soldiers; the sum of all allocations equals the submitted total and cannot exceed the available main reserve. Commanders are allocated without duplication and exclude officers already marching or serving in governor/branch posts. The engine's `edoSalvoQuote(targets,{troops,tactic})` returns the complete per-target allocation, aggregate food/command costs and a review `confirmationKey`; the exact reviewed key is required by the server. A shortage, changed review or unavailable target rejects the entire wave before any resource or troop debit.

The success response is a full authoritative sync snapshot plus `accepted`, `marching`, `salvo`, `result`, `marches` and `idempotent`. `result` and `salvo` reference the same receipt with `{requestId,edoSalvoId,campaignId,targets,troops,foodCost,commandCost,marchIds,allocations,message}`. Each allocation includes `{kind,targetId,name,troops,foodCost,army,marchId}`. `marches` contains the current ordinary march DTO for each receipt member, including `edoSalvoId`; each retains its own travel duration and resolves or cancels through the existing campaign arrival path. All members depart at the same world-clock instant. A late receipt replay can therefore return `accepted:false,marching:false` after every member has arrived, while preserving the original departure receipt.

Wave receipts use the existing `reward_requests` table with `kind="edo_salvo"`. One guarded D1 batch inserts the receipt and all durable march reservations, debits the total troop/food/command stock, and updates the player save and progression ledgers. Each member insert is strict: a collision aborts the entire transaction rather than skipping a reservation after its force has been deducted. Accepted requests are looked up before current writer/Edo eligibility checks, after authenticated account access, so a lost response can be recovered after a lease or title change. Changing the reviewed intent with the same request ID returns `REQUEST_ID_REUSED`.

Migration `0088_edo_salvo` preserves all existing rows and replaces only the two march-limit triggers. Normal departures remain limited to three active personal armies. Extra Edo salvo rows require an exact receipt membership, actor/campaign match, receipt token, Edo origin and current Edo authority; a marker by itself grants no exception. A bounded total of 147 active records prevents an unbounded save. Fresh waves may use recovered commands while prior waves remain in flight, subject to that bound and the existing duplicate-destination rule. `/health` reports readiness only after the new trigger signatures are installed. Sites applies the appended migration before uploading the Worker. Local tagged salvo marches cannot be imported through `/sync`; connected Edo clients submit the authoritative route and adopt its saved snapshot.

### Troop conservation during synchronization

Branch transfers, soldier dismissals and vacant-castle transports below use the same server movement marker. Ordinary `/sync` writes compare `state.troopTransferSequence` with the trusted ledger and reject an outdated marker with HTTP 409 `TROOP_STATE_CHANGED`; they cannot restore the pre-transfer army while retaining the deployed troops or restore dismissed soldiers from a pre-dismissal save. Client-provided branch stocks, commander arrays and construction state are reconciled from the branch ledger. Invalid officer overlaps remain invalid rather than granting missing officers. Old saves without the marker use zero until a trusted movement exists.

An initial import with no authoritative branch ledger and nonzero local branch `stationedTroops` returns HTTP 409 `TROOP_IMPORT_RECALL_REQUIRED`. It does not silently delete those troops or accept client branch balances as authoritative. The client preserves its local save. The recovery path is to export the identity from **端末同期 → 領主データを書き出す**, use **この端末の接続を解除**, return the local stationed troops to the army or an owned castle, then reconnect using that same identity file. An owned castle can receive troops when the field army is full. A legitimate first import after these local return transfers is accepted with its new server movement baseline. While linked, branch writes use the server route, so simply asking the player to return troops without first restoring local writable mode is insufficient.

## Sender-owned garrisons in vacant castles (v4.9.9)

The trade-room **空城への兵の派遣** action stations the authenticated player's field soldiers at a castle without a current player lord. These troops remain the sender's private, recallable garrison. The action grants no residence, castle seat, territory, officer, privileged role or NPC garrison stock, and does not modify the castle owner's existing save. Ordinary player-to-player troop trades retain their separate offer/accept/escrow workflow.

| Method/path | Input | Success response |
| --- | --- | --- |
| GET `/troop-garrisons` | Optional `deviceId` query | Standard self-only sync snapshot plus `campaignId,commandCost,command,army,garrisons,availableCastles` |
| POST `/troop-garrisons/send` | `{castleId,troops,requestId,deviceId,expectedRevision,campaignId}` | Same current snapshot/list plus persisted `result` and `idempotent` |
| POST `/troop-garrisons/recall` | Same fields as send | Same response shape; recalls the specified number of the sender's stationed troops |

All three routes require authentication. Mutation bodies reject unknown fields. `troops` is an integer from 1 through 100,000,000; the current army, depot balance and destination capacity impose lower operational limits. Each send and each partial or full recall spends one command and no resources. Both require a usable campaign, the current writer lease and save revision, a matching campaign, a current common-clock anchor and a running world clock. A rejected amount or full army does not truncate or discard stationed troops.

```js
// In addition to the ordinary self-only sync snapshot:
{
  ok:true,
  campaignId:"current-campaign-id", // null when no campaign save exists
  commandCost:1,
  command:{current:3,max:5},
  army:{troops:9000,capacity:100000000,transportCapacity:100000000,recruitmentCapacity:12000,recallCapacity:99991000},
  garrisons:[{
    castleId:"inuyama",castleName:"犬山城",majorCity:false,troops:500,
    canSend:true,sendReason:"",maxSend:9000,maxRecall:500
  }],
  availableCastles:[{
    castleId:"inuyama",castleName:"犬山城",majorCity:false,
    stationedTroops:500,maxSend:9000
  }]
}
// Successful mutation only; persisted unchanged for an exact replay:
result = {
  requestId:"client-operation-id",action:"send" | "recall",
  castleId:"inuyama",castleName:"犬山城",troops:500,
  armyBefore:9500,armyAfter:9000,garrisonBefore:0,garrisonAfter:500,
  commandCost:1,message:"…"
}
```

`garrisons` contains only positive balances owned by the authenticated sender in the current campaign. `availableCastles` includes currently eligible destinations, including a sender's existing refillable depot. It omits other players' names, IDs, roles and depot balances. `capacity` is the absolute transport receive ceiling (`100000000-reservedTroops()`) and is retained for cached clients; `transportCapacity` exposes the same value explicitly, and `recruitmentCapacity` exposes the independent normal recruitment ceiling. New clients can fall back to `capacity` while receiving an older server response. `recallCapacity` is `max(0,transportCapacity-troops)`; `maxRecall` is the smaller of that independent allowance and the sender's depot balance. Normal barracks/base capacity never blocks this recall. `maxSend` is the smaller of the current field army and remaining space under the destination's 100,000,000 cap. These counts are previews; every POST revalidates authoritative state. A save-less identity gets `campaignId:null`, empty lists and zero command/army projections.

Vacancy uses current ordinary `castle_seats` and the same eligible major-city holder predicates as event defense. All five major cities can be destinations when actually vacant. Edo remains occupied while its designated primary operator exists, and Kyoto Gosho while designated staff membership exists, even before those holders have a save; stationing never acquires their access. Any eligible metropolitan claimant makes that city unavailable, including disputed ownership with no single public event opponent. A different sender's positive garrison in that sender's current campaign also blocks the destination. An old inactive campaign does not reserve a castle indefinitely.

A new lord arriving after deployment blocks further sends. The original sender's own remaining troops can still be recalled, subject to their command, writer and independent transport-capacity checks. The recall never takes troops from the new lord or the NPC castle. The player must use a fresh request ID for a new transport and retain the original action, castle, troop count and campaign for an uncertain-response retry; only writer/revision metadata may refresh. An existing committed receipt is resolved before new transport eligibility, so later occupancy, a changed writer or a different current campaign does not invalidate that original acknowledgement. The replay returns the immutable `result` and the latest sync/list projection with `idempotent:true`.

Migration `0032_vacant_garrisons` adds `vacant_garrisons` and `vacant_garrison_requests`. A new transport transaction checks the current actor, campaign, role/access, writer/save revision, running clock revision, own depot revision and shared troop-movement marker. Sends additionally bind the current-lord vacancy predicate and absence of another active sender's garrison. The transaction writes the army debit/credit, command debit, updated save, exact depot balance, movement marker and receipt together. Concurrent branch transfers and vacant-castle transports based on the same army snapshot can commit only one debit. The server never imports depot balances from ordinary game saves.

Relevant errors include `INVALID_GARRISON_CASTLE`, `INVALID_TROOP_AMOUNT` (400), `GARRISON_CASTLE_OCCUPIED`, `GARRISON_CASTLE_RESERVED`, `GARRISON_SCOPE_CHANGED`, `GARRISON_STATE_CHANGED`, `INSUFFICIENT_TROOPS`, `INSUFFICIENT_GARRISON_TROOPS`, `GARRISON_CAPACITY`, `TROOP_CAPACITY`, `NO_COMMANDS`, `TROOP_STATE_CHANGED`, `TROOP_SEQUENCE_LIMIT`, `GARRISON_SEQUENCE_LIMIT` and `REQUEST_ID_REUSED` (409), plus existing authentication, account, writer, save and clock errors. Names and messages remain plain text.

Deploy migrations `0031_branch_deployments` and `0032_vacant_garrisons` in journal order with the matching frontend/runtime and the Worker containing `branches.js` and `vacant-garrisons.js`. Focused checks are `server/test-event-own-castle.mjs`, `server/test-staff-troop-transfers.mjs` and `server/test-vacant-garrisons.mjs`, alongside the branch engine/API/controller suites. They cover ownership and role races, staff backup conservation, exact retries, troop bounds, recall after a lord arrives, private lists and concurrent movements using local fixtures only.


## Appointed court offices (v5.37.0)

`GET /court/offices?q=<name>&limit=20` and `POST /court/offices` admit the current operator or the current **法皇**. Authority requires the active verified retirement holder's exact `succession_id`, kind `cloistered-emperor`, and `ordained_at`, plus current account/role guards. 上皇, an old ordination receipt, a saved Sento home, and client-provided role flags do not grant appointment power. The legacy `/admin/court/offices` alias remains operator-only.

Both POST routes accept exactly `{requestId, action:"appoint"|"dismiss", officeId, targetPlayerId, expectedRevision}`. The six office IDs are `sangi`, `chunagon`, `dainagon`, `naidaijin`, `udaijin`, and `sadaijin` (参議、中納言、大納言、内大臣、右大臣、左大臣). The chancellor, Emperor, Regent, succession and system-role APIs retain their separate authority requirements.

| Granting authority | Candidate scope | Formal/royal coexistence |
|---|---|---|
| 法皇 | Every other existing player with a cloud save who is not banned, regardless of clan, home, formal membership, deputy/operator status, Emperor or Regent status | The appointed office may coexist with a same-name Kyoto formal rank and any primary royal/administrative role |
| 太政大臣 / operator | Existing external-candidate rules: no staff, retained formal member, operator, retired holder or Regent; valid home outside Edo/Kyoto | Existing formal-seat priority and permanent automatic revocation continue |

A 法皇 cannot appoint or dismiss themselves. The six appointed seats remain global singletons, separate from earned formal ranks. A player can hold at most one appointed office. Replacement requires explicitly dismissing the current holder. The operator can dismiss existing 法皇 grants, including a grant to a formal/royal/operator recipient, even if the same formal seat is occupied.

The directory returns `revision`, `canManage`, `appointmentScope:"all-players"|"external"`, fixed `chancellor`, six `offices`, and matching `candidates`. Its scope describes the current actor's new grants; each occupied `offices[]` item independently exposes the stored grant's `appointmentScope` (null when vacant). `blockedByKyoto` is always false for a 法皇. A candidate's `officeId` tracks only their existing appointed seat; another formal/royal role does not disable a 法皇 recipient. Literal name search accepts up to 80 characters and limits 1–50. Neither route exposes private staff-roster access.

The primary self/public title remains 太政大臣, 天皇, 摂政, 法皇, 上皇, or the earned Kyoto formal rank where applicable. `GET /court` exposes the separate appointment as `self.appointedOffice:{id,title,kind:"official",jurisdiction:"external",appointedBy?:"cloistered-emperor"}`. Public `courtOffice` keeps the primary identity and nests `appointedOffice:{title,kind:"official",jurisdiction:"external",appointedBy:"cloistered-emperor"}` for a coexisting grant, including a same-name formal rank. A sole appointed title retains the existing external identity shape and adds `appointedBy` only for a 法皇 grant. Grant provenance never exposes an actor ID.

A 法皇 grant persists across formal joining, earned-rank promotions, staff/Regent/crown transitions and home changes. It retains its original token and appointment date when the grantor later leaves office. Dismissal, recipient BAN or deletion of the recipient's saved game ends the appointment permanently. Operator grants retain their prior cleanup behavior. No appointment replaces a primary role, grants operator/staff/crown powers, carries formal merit into a new term, or changes personal ownership, troops or assets. Existing shared-court estate and protection entitlements still apply; a secondary appointment does not replace an existing primary estate authority.

Each confirmation is bound to the complete directory revision, exact current actor authority and target eligibility in the same atomic D1 batch as its immutable receipt and appointment. Same-intent retries return the current directory without replaying a mutation; changing the payload for an existing request ID returns `409 REQUEST_ID_REUSED`. A concurrent authority/target/revision change prevents all receipt and appointment writes. The same authority and directory snapshot is checked after public-label decoration, and appointment revisions participate in honorific-message guards.

Migration `0074_cloistered_court_appointments` adds `court_office_appointments.grant_authority` (`chancellor` by default, or `cloistered-emperor`) and scopes the existing effective view and automatic-revocation triggers. It is schema-only: existing appointments keep legacy authority without creating or renewing any appointment. Existing six-seat/user uniqueness constraints and receipts remain. Deploy it in journal order before the matching Worker. `/health` requires the provenance column, scoped view and all revised triggers, and advertises `features.cloisteredEmperorAppointments:true`. Focused coverage is `server/test-cloistered-court-offices.mjs`, alongside the existing office, formal-rank and public-identity suites.

## 上皇・法皇の再即位への本人同意（v5.38.0）

現上皇・法皇を第三者が再び天皇へ任命する場合は、太政大臣の任命・認証だけでは即位しません。本人宛ての永続的な同意依頼を作り、本人が承諾した時にのみ皇位を移します。依頼を作るための事前のスタッフ任命や正式加入は不要です。現在の退位台帳が本人の候補資格を証明します。承諾するまで、現在の天皇、上皇・法皇の身分、仙洞御所、鹿児島城の保持資格、正式加入状態、個人・京都共有の保存データと資産を変更しません。通常の皇族への任命と、本人が行う既存の空位への自発即位 `/court/accession` は従来の資格・挙動を維持します。

`GET /staff/court` の候補は、未加入でも現上皇・法皇を含みます。各行に `requiresAccessionConsent:boolean` と `retirementKind:null|"retired-emperor"|"cloistered-emperor"` を返します。`GET /court/succession` の候補にも同じ項目を返し、未加入の退位者は `memberKind:"retired"`、`termId:"retirement:<現在の退位記録>"` を使います。これは候補照合用の不透明な証明であり、依頼前のスタッフ任期ではありません。通常候補は正式加入・皇族資格を引き続き必要とします。

### 作成・一覧

- `POST /admin/court/leader`: 既存 `{requestId,targetPlayerId}` を維持します。対象が現上皇・法皇なら `requiresConsent:true`、`reaccessionRequest`、作成 `receipt` を加えた応答になり、`needsSync:false` です。対象本人の同意を省略する項目はありません。通常対象の任命は従来どおりです。
- `POST /admin/court/succession/:nominationId/approve`: 後継者が現上皇・法皇なら同じ本人同意依頼を作ります。元の指名は `pending` のままです。`nomination.successor` にも `requiresAccessionConsent` と `retirementKind` が付きます。本人が承諾した同一batchで認証・現天皇の退位・後継者の即位まで確定します。
- 上記の新しい画面は、確認した身分を `expectedRetirementKind:"retired-emperor"|"cloistered-emperor"` として任意で送れます。現在の身分が異なる場合は `409 COURT_REACCESSION_CHANGED` とし、通常の即時任命へ変更しません。未指定の旧クライアントでも、現在の退位者を同意なしで即位させることはできません。
- `GET /court` は `reaccession:{incoming:[],outgoing:[]}` を加えます。`incoming` は本人宛て、`outgoing` は現在の太政大臣自身が作成した依頼です。各配列は未解決依頼を先頭に、解決済みは新しい順で合計最大20件の記録です。本人宛ての受信と回答は、一般の朝廷入場位階に満たなくても利用できます。同じ一覧を `GET /court/reaccession` でも返します。`GET /admin/court/reaccession` は太政大臣専用です。

依頼DTOは `{id,revision,status,source,requester:{id,name},target:{id,name,title,kind},emperor:{id,name}|null,nominationId,createdAt,resolvedAt,reason}` です。IDは `crc_` に32桁の16進数を続けた値、日時はepochミリ秒、sourceは `appointment|succession`、statusは `pending|accepted|declined|cancelled|invalidated` です。作成receiptは `{requestId,action:"create",consentId,status:"pending",revision:0}`。依頼には固定の期限や自動承諾はありません。同時に有効な依頼は1件で、別の受付番号で連打しても既存依頼を置き換えず `409 COURT_REACCESSION_PENDING` を返します。

### 本人の回答・取消・復旧

本人だけが `POST /court/reaccession/:id/accept` または `/decline` を実行できます。依頼した現在の太政大臣だけが `POST /admin/court/reaccession/:id/cancel` を実行できます。いずれもbodyは `{requestId,expectedRevision,confirmed:true}` です。第三者が本人の承諾を代行することはできません。

成功応答は `{ok:true,receipt,reaccessionRequest,idempotent,needsSync,serverNow}`。回答receiptは `{requestId,action:"accept"|"decline"|"cancel",consentId,status,revision}` です。承諾では `needsSync:true` とし、最新の本人プロフィール・権限・保存を再取得します。辞退・取消では役職を変更しません。**継承指名に対する同意の辞退・取消でも、元の後継者指名はpendingのままです。** 現天皇による指名取消、太政大臣による却下、または新しい同意依頼によってその後の処理を選びます。

作成と回答の全POSTは `?receipt=1` による受付照会が可能です。未受付は `404 COURT_REACCESSION_RECEIPT_PENDING` で、照会だけで作成・承諾しません。端末は送信前に受付番号と確認内容を保持し、通信断後は同じ内容で照会します。同じ内容の再送は同じreceiptを返し、二度目の即位や課金・資産移動を起こしません。内容を変えた受付番号の再利用は `409 REQUEST_ID_REUSED` です。通常任命・通常継承認証の既存受付もそれぞれのreceipt-only URLから確認できます。

確定時には本人・依頼者のアカウント状態、太政大臣の任命世代、現在の皇位と任期、本人の退位記録・上皇/法皇の別・出家日時、スタッフ/正式加入/サブ運営任期、元の継承指名とrevision、共有時計を照合します。上皇が依頼後に出家した場合も古い承諾を使えません。身分・任期・BAN等の一時変更後に元の状態へ戻しても古い依頼が復活しないよう、失効を台帳へ記録します。古い依頼や競合は `409 COURT_REACCESSION_CHANGED` となり、新しい依頼で再確認します。receiptの確定、依頼の解決、必要な正式加入、退位資格の終了、皇位移転、既存の経済台帳更新は単一D1 batchで行います。

本人宛ての未解決依頼は既存のコミュニティ通知にも現れ、`destination:"courtReaccession"` から確認画面を開けます。通知を読むだけでは承諾しません。失効・回答済みの依頼は配信直前にも資格を再確認し、古い通知から同意を実行できません。

`0075_retired_reaccession_consent` は同意・回答台帳と恒久失効triggerを追加します。`0076_court_reaccession_notifications` は既存通知データ・sequenceと依存triggerを保持して宛先を追加します。既存の皇位、退位、出家、正式加入や保存データを移行時に変更しません。journal順に両migrationを適用してからWorkerを更新してください。`/health` はschemaを検査し、`features.retiredReaccessionConsent:true` を返します。主な検証は `server/test-court-reaccession.mjs` と `server/test-reaccession-notifications.mjs` です。

## Imperial approval, succession and Regency (v5.11.0)

Migrations `0043_shogunate_approval`, `0044_retired_emperor` and `0045_regency` are additive. Existing opened shogunates retain their original opening receipts and dates. The six merit/external minister seats remain unchanged. Political control of Kyoto is separate from staff membership, protected-base combat and the private ordinary campaigns of its members.

### Shogunate approval

`GET /shogunate` returns `{ok,shogunate}`. Its view contains `rights,current,campaign,serverNow,approvalWindowMs,canApprove,approvals,approvalsHasMore,pendingHasMore,palaceControl`.

- `approvalWindowMs` is 259,200,000 (72 real hours). `serverNow` and all approval times are epoch milliseconds; game-clock speed and client clocks cannot extend the deadline.
- Each right adds `approvalStatus` (`available`, `pending`, `approved`, `expired` or `legacy`) and nullable `requestedAt,deadlineAt,resolvedAt`.
- The bounded 100-right view pins the current opened government, an explicitly requested receipt's right, and the oldest outstanding applications. `pendingHasMore` signals additional applications.
- `approvals` is visible only to the current Emperor or Regent; each entry adds `applicant:{id,name}`. Its exact appointment token and account/role generation are rechecked after public-identity decoration.
- `palaceControl` is null or `{castleId:"kyoto_gosho",rightId,controller:{id,name},governmentName,controlledAt}`. The same value is projected in `/court` as `palace.control` and onto Kyoto entries in `/field`.

`POST /shogunate/open` accepts `{rightId,requestId}`. The owner must hold an unopened right. It creates an immutable pending receipt `{rightId,title,governmentName,status:"pending",requestedAt,deadlineAt,openedAt:null,rank:null}`. Receipt replay remains unchanged even after the application resolves; the accompanying current view shows its latest status.

`POST /shogunate/approve` accepts `{rightId,requestId}`. The current Emperor or Regent may approve before `now < deadlineAt`. It returns `{ok,idempotent,approvalReceipt:{rightId,status:"approved",approvedAt},shogunate}`. The commit checks the exact authority token, applicant eligibility, pending status and deadline in the same transaction that opens the government.

At `now >= deadlineAt`, an unapproved application expires, the government opens, and Kyoto becomes its political subordinate in one transaction. `controlledAt` records the exact deadline. Scheduled Worker execution, the existing notification tick, request background work, and court/field/shogunate reads settle due applications. A delayed older deadline cannot overwrite a newer controller. Suspended applicants receive no opening while suspended; a later eligible settlement still observes the original deadline and ordering.

### Crown succession with chancellor certification / 太政大臣の認証 (v5.11.1)

Migration `0047_imperial_succession_approval` adds pending nominations and decision receipts while preserving the completed succession and retirement ledgers from `0044_retired_emperor`. Nomination alone does not transfer the crown, remove staff membership, stamp a departure, change a saved campaign, or grant the retirement title. There is no nomination deadline or automatic approval; the shogunate's 72-hour deadline is unrelated.

Only the actual current Emperor can nominate a successor. Only the current operator / 太政大臣 can approve or reject. A Regent has neither power. The court self projection adds `canNominateSuccession` and `canApproveSuccession`; the API feature flag is `imperialSuccessionApproval`.

| Method and path | Input | Result |
|---|---|---|
| GET `/court/succession` | Current Emperor only | `{ok,canNominate:true,approvalRequired:true,sourceAppointmentToken,candidates,pending,history,historyHasMore,serverNow}` |
| POST `/court/succession` | `{requestId,targetPlayerId,targetTermId,sourceAppointmentToken}` | Creates a pending nomination without changing either person's role or base |
| POST `/court/succession/:nominationId/cancel` | `{requestId,expectedRevision}`; current Emperor only | Cancels the current pending nomination |
| GET `/admin/court/succession` | Current 太政大臣 only | `{ok,canApprove:true,pending,history,historyHasMore,serverNow}` |
| POST `/admin/court/succession/:nominationId/approve` | `{requestId,expectedRevision}`; current 太政大臣 only | Certifies the nomination and atomically completes accession and abdication |
| POST `/admin/court/succession/:nominationId/reject` | `{requestId,expectedRevision}`; current 太政大臣 only | Rejects the nomination without transferring the crown |

Emperor candidates are active non-operator Kyoto members other than the requesting Emperor, with `{id,name,termId,homeCastleId:"kyoto_gosho",homeCastleName:"京都御所"}`. The nomination request binds both the source crown appointment and the chosen candidate's staff term. The Emperor's `pending` is one nomination or `null`; the operator's `pending` is an array with at most one currently valid nomination. History is bounded to 20 entries and `historyHasMore` signals older records. `serverNow` is an ISO timestamp.

A nomination contains `{id,status,revision,emperor:{id,name},successor:{id,name},nominatedAt,resolvedAt,resolvedBy,reason}`. Status is `pending`, `approved`, `rejected`, `cancelled`, or `invalidated`. Revision starts at 0 and advances to 1 on resolution. `nominatedAt` is epoch milliseconds; `resolvedAt` is epoch milliseconds or `null`. `resolvedBy` is `{id,name}` or `null`, and `reason` is a string or `null`.

New mutations return `{ok,idempotent,receipt,nomination,needsSync:false}`. The immutable receipt contains `{action,nominationId,targetPlayerId,revision,status,nominatedAt,resolvedAt}`; nomination retries retain their original pending receipt while `nomination` reflects the current state. Decision retries never apply a second crown transfer. Reusing an operation ID for a different intent is rejected.

Approval revalidates the current administrator, the exact nominated Emperor's appointment/account/staff generation, the candidate's eligibility and original staff term, the nomination revision, and the world-clock revision inside the commit. Leaving and rejoining Kyoto or changing the reigning Emperor makes the older nomination unusable. Retirement is recorded before the crown moves, preventing an intermediate merit-rank collision from removing an unrelated minister. The predecessor's staff departure is stamped at approval time, then their staff membership is removed. Existing authoritative synchronization returns the former Emperor to their ordinary home and restores their personal campaign, officers and assets.

An approval response belongs to the administrator's operation. It does not return the former Emperor as the current user, and the browser must not adopt that other account's identity or save. The former Emperor receives their updated role and campaign through their own account synchronization.

A new request using the old `{requestId,targetPlayerId}` immediate-abdication body is rejected with HTTP 400 `COURT_SUCCESSION_APPROVAL_REQUIRED`. Already completed pre-5.11.1 operations remain replayable as explicitly marked legacy approvals; they do not create another succession or require retroactive certification.

While a valid nomination is pending, non-null appointment through `/admin/court/leader` is rejected with HTTP 409: the operator must first certify or reject the nomination. Explicit dismissal remains available and invalidates the pending nomination. Initial appointments, vacancy filling and ordinary appointments without a pending nomination retain their existing behavior.

The actual Emperor remains based at Kyoto. 上皇 is a persistent title, never an externally appointable merit office, and grants no approval, staff or operator authority. A Kyoto Regent selected as successor keeps their regency while awaiting certification; accession permanently clears the old regency. Normal home relocation remains available to the retired Emperor after restoration.

### Regency / 摂政

Only the current 太政大臣 manages this single office:

| Method and path | Input | Result |
|---|---|---|
| GET `/admin/court/regent` | Optional literal `q` ≤80 characters and `limit` 1–50 | `{ok,canManage:true,revision,holder,candidates,query,hasMore}` |
| POST `/admin/court/regent` | `{requestId,action:"appoint"\|"dismiss",targetPlayerId,expectedRevision}` | Fresh directory, `idempotent`, immutable `receipt:{action,targetPlayerId,revision,appointedAt}` |

A person contains `{id,name,isStaff,homeCastleId,homeCastleName}`; the nullable holder adds `appointedAt`. Both ordinary established-base players and Kyoto staff are candidates. The current Emperor, 上皇, operator and banned accounts are excluded. A different holder requires dismissing the current holder first. Appointment and dismissal preserve staff flags, staff terms, base, saves and personal assets.

The Regent can enter and respond in court regardless of evaluation, read the authorized roster and audiences, approve shogunate applications, and exercise the existing Kyoto-to-Edo battle permission. This grants neither operator management nor ordinary-player access to Kyoto shared-base construction. Crown succession still requires `courtEmperorAuthority`; delegated duties use the separate `courtImperialAuthority`.

`GET /court` adds self flags `isCourtRegent,canActForEmperor,canApproveShogunate,isRetiredEmperor`. Actual `isCourtEmperor` remains false for a Regent. Browser authority is transient, identity-bound and derived only from authenticated admission; imported save/title/role fields cannot supply it.

Regency transactions bind the exact revision, administrator generation and target state. Dismissal, BAN, becoming operator, retirement or crown accession permanently clears delegated authority where applicable. Regency releases the holder's old merit/external office and prevents duplicate visible offices. Public role DTOs add `{title:"摂政",kind:"regent"}` and `{title:"上皇",kind:"retired-emperor"}`. Court responder messages retain the neutral 朝廷 identity. Current title and regency revisions also participate in courtesy-conversion race guards.

## Kyoto court event creation room (v5.11.0)

The room is available only to current formal Kyoto members (including retained-base membership), the current operator and the current Regent, including a Regent at an ordinary base. Rank, a former title, a browser flag or being a regular court visitor grants no room access. `GET /court` exposes `features.eventRoom` for current duty holders. The existing `/admin/events` API remains operator-only.

| Method and path | Input | Result |
|---|---|---|
| GET `/court/events` | No query parameters | `{ok,canManage,serverNow,templates,events,hasMore,draftLimit,draftCount,activeEvent,generator}` |
| GET `/court/events/:eventId` | Room-created event only | `{ok,canManage,serverNow,event}` |
| POST `/court/events/generate` | `{requestId,generationMode:"template"\|"ai",templateId?,prompt?,durationDays}` | Committed private draft, immutable receipt and `idempotent` |
| POST `/court/events/:eventId/publish` | `{requestId,expectedRevision}` | Start a reviewed room draft |
| POST `/court/events/:eventId/end` | `{requestId,expectedRevision}` | End an active room event |
| POST `/court/events/:eventId/discard` | `{requestId,expectedRevision}` | Discard an unpublished room draft |

The template directory contains exactly 20 bounded Japanese game-event templates. Template mode requires a recognized template ID. AI mode selects and adapts a plan using the supplied purpose, terrain, tactical and difficulty words. Input is bounded to 600 characters and duration to 1–7 real days. The existing in-game planning AI produces a canonical `game-ai-v1` plan with three stages and five tactics, using the real battle catalogue, existing rewards and normal numerical bounds. Source metadata identifies the chosen template and explains the selection. This feature does not depend on external model credentials.

Room events extend the canonical event DTO with `revision,creator:{id,name},source`. Drafts and source metadata stay within the room; public `/events` returns only published canonical event information. Creation never publishes an event. The client reviews the generated stages, difficulty, rewards and period, then asks for a separate publication confirmation.

The room shares the existing limit of 30 drafts and one active event with operator-created events. Only room-created events are accessible through room management routes. Published room events use the existing command, battle, milestone mail, participation and shogunate-right machinery; the room cannot arbitrarily credit a player's assets.

Migration `0046_court_event_room` adds `court_event_room_events` and `court_event_room_requests`; existing `timed_events.revision` remains the authority for collaboration conflicts. Each mutation atomically stores an exact per-actor request receipt and its canonical event change. Retries cannot duplicate a draft, publish twice, extend an existing period or resurrect a discarded event. The current staff/admin generation, retained-membership term or Regent appointment token is checked at commit and again after asynchronous response decoration, including reads and receipt replay.


## Base expulsion and Kagoshima deputy (v5.12.0)

Migrations `0048_player_expulsions` and `0049_deputy_operator` add schema only. Existing accounts, BANs, content and purchases are preserved. Health/config advertise `playerExpulsion`, `deputyOperator` and `kagoshimaProtected`. The canonical self/authorized management identity includes `isDeputy`; a client-save flag never confers a role.

### Expulsion

Only the current primary operator can use these management operations. `GET /admin/moderation/target?playerId=...` adds `canExpel` and `expulsion:{revision,pending,castleId,castleName,role,lordEpoch,expelledAt,reason,blockedReason}`. `role` is `lord`, `retainer` or null. Operator, current Kyoto staff, current deputy, banned, already-pending and baseless targets cannot be expelled; dismiss the protected role or lift the BAN first.

`POST /admin/moderation/expel` accepts exactly `{targetPlayerId,requestId,reason,expectedRevision,expectedCastleId,expectedLordEpoch}`. `reason` is an optional management memo up to 300 characters. Review fields bind the current expulsion revision and public seat term; the commit also fences the latest save, membership, role, progress and account epochs. The response includes the current management target plus `{receipt,idempotent}`. The immutable receipt identifies actor/target, castle, prior role, `released`, `expulsionRevision`, reason and time. Same-ID/same-intent retries return the prior receipt; another intent returns `REQUEST_ID_REUSED`. A changed seat or concurrent save returns `EXPULSION_CHANGED` without partial effects.

The transaction removes only the target membership, releases any seat held by that target, closes the target's old campaign reservations and cancels pending trades into their existing refund ledger. Other retainers remain and are not automatically promoted. The original normalized progression is retained server-side; `player_saves.save_json` becomes null, its revision advances and its writer lease is revoked. The account, public content, purchases and BAN state remain intact.

The expelled user's sync snapshot has `save:null` and `expulsion:{pending:true,revision,castleId,castleName,expelledAt}`. Clients must not treat this as a first-time empty cloud save or upload a local copy. Normal writes return `BASE_EXPELLED` until the existing `/castles/residency/start` operation explicitly selects a normal castle. Reentry uses the existing relocation rules: retain officers, earned ranks, officer progress and purchased entitlements; resource and troop balances are capped at starting values without topping up smaller balances; facilities, research and the private campaign restart. The original campaign remains invalid after reentry. Pending expulsion also blocks Kyoto/deputy appointment until reentry completes.

### Deputy appointment and dismissal

`GET /admin/deputy` returns `{ok:true,revision,deputy}`; `deputy` is null or a canonical identity plus `{appointedAt,baseId:"kagoshima",baseName:"鹿児島城"}`. `POST /admin/deputy` accepts exactly `{targetPlayerId,action:"appoint"|"dismiss",requestId,expectedRevision}` and returns the current snapshot plus `{action,idempotent}`. Only the current primary operator can read or write this private management endpoint. A single deputy may serve at a time, and replacing that person requires explicit dismissal first.

Appointment requires an established synchronized save, no active BAN or pending expulsion, no Kyoto staff/operator role, and no marching battle or dispatched covert army. Dismissal also waits for active armies to return, but may remove a currently banned deputy without lifting the BAN. The slot revision, save revision and current role/account term are checked atomically. Identical retries do not appoint twice or revive a completed term. Reused IDs, stale slot state and ineligible targets return `REQUEST_ID_REUSED`, `DEPUTY_CHANGED`, and `DEPUTY_TARGET_INELIGIBLE` respectively. A missing save returns `DEPUTY_SAVE_REQUIRED`; active armies return `ARMY_MARCHING`.

Appointment backs up the prior home and personal campaign, leaves any normal castle seat vacant, removes normal resident membership and moves the saved personal home to Kagoshima. Officers, resources, facilities and research carry forward. Dismissal restores the prior home using current personal progress; a normal seat that is still vacant is reacquired as lord, otherwise the player joins that castle as retainer. Legacy legal major-city homes remain legal return destinations. Writer leases are revoked at either transition and clients must apply a fresh canonical sync snapshot before writing.

Kagoshima is reserved regardless of whether the deputy slot is occupied. It is excluded from the normal 123-castle directory, initial selection, home relocation, retainer admission and ordinary unification requirements. CPU or player victories cannot change its owner. Online field combat uses the protected-base reward mode with the common half-resource transfer: the attacker takes half of the deputy's gold, rice, wood and stone up to receiving capacity; the defender's troops, officers and facilities remain protected. Local CPU campaign victories grant gold/rice rewards without occupation, a new garrison or officer capture. Authenticated deputy access fixes the home to Kagoshima and never grants primary-operator or Kyoto staff permissions. Ordinary imported Kagoshima ownership is migrated to a valid normal base; current ordinary writes claiming Kagoshima return `DEPUTY_ENTITLEMENT_REQUIRED`, and deputy writes claiming a different home return `DEPUTY_FIXED_HOME`.


## v5.12.1 — Reusable names after moderation

`moderatedNameReuse` is advertised by health/config. A player's immutable ID, tokens, saves, purchases and moderation receipts are never transferred when someone else uses the same display name. `users.name` remains historical presentation data; `users.name_key` reserves the normalized (NFKC + Japanese-locale lowercase) name only while claimed. Mapped identities include `nameReleased`. Active ordinary names and guild names keep their existing uniqueness rules.

Migration `0050_release_moderated_player_names` only adds triggers. New BANs and pending expulsions release the name in the sanction's transaction. Existing inactive reservations are repaired by an indexed lookup of the requested name, inside the registration, profile or restoration transaction. There is no bulk data rewrite, account deletion or history removal. A past BAN that is already lifted, or a completed expulsion, does not qualify for automatic release.

`POST /session` and `PATCH /profile` can claim a former name. A pending-expelled account may edit its proposed name, but the key remains released until readmission. The profile's original expected-name and account-generation guards also gate legacy cleanup, so a rejected stale update cannot release another account's key.

`POST /admin/moderation` accepts optional `name` only for `action:"unban"`. It defaults to the target's existing display name. When the account is not still awaiting expulsion readmission, the name is claimed atomically with unban. If another active account owns it, the entire operation returns `409 NAME_TAKEN`; the BAN, its revision and receipts remain unchanged. The operator can choose another name and submit a new request ID. Unbanning an account still awaiting readmission leaves its name unclaimed.

`POST /castles/residency/start` accepts optional `name` for pending-expulsion readmission. Omission retains the existing name. A conflict returns `409 NAME_TAKEN` without admitting the player, moving a seat, altering the save or consuming the receipt. Name ownership is claimed atomically with clearing the pending expulsion. Explicit names participate in each operation's idempotency hash; retries without a name preserve the pre-existing hash format. Reusing a completed receipt never restores or releases a name again.

The browser persists the exact name together with uncertain operation receipts. A definite name conflict keeps the draft and generates a fresh request ID for an edited name. Names preserve compatibility ideographs, variation selectors and combining characters; input validation retains the existing 24-code-point limit.

`server/test-moderated-player-names.mjs` covers populated pre-change data, all four claim paths, repeated sanctions, old Worker-shaped name updates, normalized simultaneous claims, identity/token/purchase isolation, restoration races and transaction rollback using local SQLite only.


## Sub-operator Shimazu Yoshihisa

The authenticated Kagoshima deputy receives the existing officer `of_45e0f4cb36ad` at rank `U` through the shared engine. The deputy-only runtime view has `deputyExclusive:true`, leadership/valor/intellect/politics of exactly 100, and the `commander` skill (総大将). The ordinary 256-officer roster and ordinary Shimazu Yoshihisa U remain available to other players at their existing stats and artwork. No imported role flag or custom stat field grants the special view.

Appointment, existing-save reads and normal synchronization restore a missing officer/rank idempotently. The grant preserves resources, magatama, gacha history and the current army formation; repeating it does not heal an already owned officer or refund currency. The shared engine's explicit `restoreDeputyAssets({assignCommander:true})` operation additionally places him in army slot one through the existing army-assignment validation. Normal lease/revision-guarded sync persists this selection. No new management privilege or public write endpoint is introduced.

Sync snapshots advertise `entitlements.shimazuU` only while the verified deputy role is current; health/config advertise `deputyOfficer`. Dismissal removes the special stats/art entitlement immediately while retaining the collected ordinary officer and U rank. Existing role-epoch and writer-lease guards reject stale campaign writes after appointment/dismissal. Shared field PvP retains the game's existing rank-and-health coefficient used for all officers; shared-engine battles and economic officer use consume the effective runtime stats.

`server/test-deputy-officer.mjs` covers appointment, old deputy-save recovery, idempotent restore, sync persistence, army-slot assignment, public commander artwork, dismissal/reappointment, ordinary U ownership and forged save flags using isolated Worker/SQLite fixtures.


## Kyoto court noble collection and formal appointments

`GET /court/nobles` requires authentication and returns `catalog`, `total` (24),
`ownedCount`, `balance` (magatama), `eligible`, and `reason`. Each immutable
entry includes its officer ID, name, house, title, canonical rank, fixed cost,
portrait, effective abilities, engine skill and skill description, and
`owned`. The exchange uses existing current Kyoto admission rights: qualified
visitors, current court authorities, and current formal members including
members retaining their home castle. Reading the catalog does not debit funds.

`POST /court/nobles/exchange` accepts exactly `officerId`, `requestId`,
`deviceId`, and `expectedRevision`; it rejects client-supplied prices, ranks,
or balances. SS/SSS/U cost 1,200/2,400/4,800 magatama respectively, with eight
characters in each tier. A successful response is a normal cloud sync snapshot
with `nobles`, `receipt` (`kind: court_noble`, officer ID/name/rank/cost/balance),
and `idempotent`. The same operation ID can recover a lost response without
spending again, even when its original save revision is stale. A different
operation ID cannot buy a second copy of an owned noble.

The existing `reward_requests` ledger stores the receipt. The unique operation
ID, an officer-specific ownership exclusion, current writer revision/lease,
current admission authority, world clock revision, and shared estate guard
protect the single transaction containing receipt, debit and officer grant.
No schema migration is needed. Dedicated errors are
`COURT_NOBLE_ACCESS_REQUIRED`, `COURT_NOBLE_OWNED`, `COURT_NOBLE_SHORTAGE`,
`COURT_NOBLE_STATE_CHANGED`, and `COURT_NOBLE_RECEIPT_REQUIRED`. Existing
request reuse, writer, cycle and input validation errors remain applicable.

The normal 256-person gacha pool is unchanged. The 24 new people have only
their stated rank, are excluded from starters, normal gold recruitment, gacha,
standard exchange and CPU surrender, and are restored from purchase receipts
when older saves are synchronized. Their army, governor, health and progression
behavior is the normal officer behavior. They remain owned after court access
is revoked. Imported nobles without purchase receipts cannot enter cloud saves.

Self/public identity DTOs now include `courtMember`, derived from a current
Kyoto staff term or a current retained-base membership, independently of the
persistent lineage. Every new ordinary formal member starts as **参議**.
A prior external appointment is consumed in the admission transaction; it can
preserve the player's home but does not carry its higher title or previous
merit into the formal term. The preview exposes the former
`inheritedOffice: {id,title}` and `startingOffice: {id:sangi,title:参議,
jurisdiction:kyoto}`. Admission exposes `startingOffice`, `inheritedOffice:null`,
and `formalOffice` for the current formal rank only while the receipt's exact
term is current. An old receipt cannot restore membership or an appointment.
The special Emperor, Chancellor, regent and retired-Emperor authorities keep
their existing independent rules.

Migration `0063_court_formal_rank_terms` is schema-only: it adds a term marker,
current rank projection and triggers, and updates the existing office and
estate views. New staff and retained membership terms use only construction
contributions attributed to that exact term. Jobs ordered before admission
or in a previous term do not count. Existing Kyoto staff without a new-term
marker preserve established merit until that term ends. Retained membership
uses its own term; 0/50/200/500/1,000/2,000 merit yields
参議/中納言/大納言/内大臣/右大臣/左大臣. Imperial-house creation requires earned
2,000 formal merit and the current term, not a former appointed left ministry.

The administration directory excludes formal members from external candidates,
marks their rank as `blockedByKyoto`, and exposes external holders with
`holderJurisdiction` and `holder.officeJurisdiction`. A bounded authenticated
runtime cleanup retires obsolete external rows held by pre-migration retained
members; deletion of their membership also consumes those rows permanently.
Formal retained members keep their home, shared Kyoto estate benefits,
protection, conversations, audiences, roster and event-room access under an
exact membership-term guard. Their public `courtOffice.jurisdiction` and
personal `officeJurisdiction` are `kyoto`. No operator or imperial succession
privilege is granted by this classification.


## v5.27.0 — Sento facility limits and cloistered Emperor reward

`SENGOKU_DATA.sentoRules` defines 12 facility IDs and a maximum level of 200. `/sync` validates new uploads against that catalogue and level limit. A historical residence save caps completed levels at 200 and preserves paid work targeting level 200 or below. Kyoto estate inheritance remains separate. Ordinary and Kyoto players retain their existing limits.

`GET /court/retirement` includes `retirement.reward: { officerId: "special_goshirakawa_hoo", name: "後白河法皇", rank: "U", earned, earnedAt }`. The reward comes from a confirmed ordination linked to the actor's actual succession, independent of current office. Sync reconstructs the one fixed U variant from that receipt, including historical ordinations. Forged ownership or a gacha entry fails with `409 CLOISTERED_REWARD_REQUIRED`. The existing ledgers are reused; no migration is required.


## プレイヤー指定の院政AI・個別天下令（v5.35.0）

v5.34.0の自由記述APIに、特定のプレイヤー一人を対象とする適用範囲を追加します。対象は既存の生産4項目と費用3項目、すなわち `production.gold`・`production.rice`・`production.wood`・`production.stone`・`constructionCostPercent`・`researchCostPercent`・`recruitCostPercent` です。整数の補正率−100〜10,000％と、通常比／明示した現在比の解釈を維持します。所持資産の直接変更や、任意のゲーム機能の実行を追加するものではありません。

### 対象の検索と現在の適用範囲

| Method and path | Input | Result |
|---|---|---|
| GET `/insei/rules?playerQuery=...` | 領主名の部分一致または領主ID。入力は98コードポイント以内。空文字可。ほかのクエリとの併用不可 | `{ok:true,targets:{version:1,query,players:[{id,name}],hasMore}}`。最大30人 |
| GET `/insei/rules?targetPlayerId=...` | 対象のプレイヤーID。既存の `goal` の併用可 | 対象の個別指定を合成した `{ok:true,worldRules}` |
| GET `/insei/rules` | 対象IDなし。既存の `goal` 可 | 全領主共通の現在の天下令 |

検索は現在の上皇・法皇本人だけが利用でき、BAN中・追放手続中の相手を候補に含めません。検索結果はIDと公開名だけで、内部役割・保存内容・個別資産を返しません。対象ID付きのルール閲覧には認証を必要とし、検索権限とは別に読み取りを提供します。

`worldRules.version:1` を維持し、`playerTargets:true` と次の適用範囲を返します。

```js
// 全体向け
{ scope: 'all-bases', target: null, scopeLabel: '全領主の全拠点' }
// 一人向け
{ scope: 'player', target: { id, name }, scopeLabel: name + 'の全拠点' }
```

個別表示の `current.effects` は、現在の全体天下令に本人の個別指定を合成した7項目の効果です。`current.overrideFields` に個別指定のあるフィールド名を返します。個別指定のない相手にも全体の効果と空配列を返し、全体向けの定型案を個別案として選ばせないため `plans`・`proposals` は空配列とします。`history` は全体向けと選択した相手向けの施行を合わせて新しい順に最大20件、対象IDなしの履歴は全体向けだけです。

### 文章の要約と対象の確定

`POST /insei/rules/interpret` は既存の `contractVersion:1` を維持し、省略可能な `targetPlayerId` を追加します。

```js
{
  contractVersion: 1,
  text,
  targetPlayerId, // 検索で選んだ相手。省略またはnullなら文頭の名前を確認
  requestId, governanceRevision, successionId,
  confirmed: true
}
```

文頭の `プレイヤー「領主名」の兵糧生産を2倍にする。`・`「領主名」の研究費を無料にする。`・`@領主名 研究費を無料にする。` などを対象名として解決します。通常の文章と区別できる `領主名の兵糧生産…` にも対応します。`現在の研究費` などの通常の経済表現は対象名として扱いません。用語と同じ名前は引用符で指定します。原文の名前と選択IDを併記した場合は、両方が同じ相手を指していなければ拒否します。

名前の照合は既存の `users.name_key` と同じNFKC・日本語ロケール小文字化を使います。名前から対象を一度解決したら、要約・支払記録・確認トークンは変更されない `users.id` と確認時の名前に結び付けます。名前の変更や再利用によって別のアカウントへ指示を移しません。存在しない相手や選択IDと原文の名前の不一致は、院威を消費する前に拒否します。別の人の名前、複数人への指示、全体向けと個別向けの混在、未対応の指示や矛盾が残る場合は適用できる要約にしません。

対象付きの `interpretation` と `interpretationReceipt` は、既存の項目に `scope:'player'`・`target:{id,name}`・`scopeLabel`・`overrideFields`・`specifiedFields`・`clearOverrides` を追加します。`overrideFields` は施行後に残る個別指定の全項目、`specifiedFields` は今回明示した設定項目です。未指定の既存個別設定は保持します。`変更しない` だけの文は新たな個別指定を作りません。原文は対象名を含めて保持し、表示のために取り除いた名前で文字数を減らしません。

明示的に現在と同じ値を指定して新しい個別設定を作る場合や、全体と同じ値になっている個別設定を解除する場合は、数値差の `changes` が空でも `canApply:true` となります。クライアントは `changes.length` だけで施行可否を判断せず、対象と個別指定の有無も確認します。効果も個別指定の項目も同じ場合は、変更なしの要約を返します。

要約は従来どおり、LFへ統一して前後をtrimした原文のUnicodeコードポイント数×院威1、上限4,000文字です。正常な要約応答として返す未対応内容・矛盾・変更なしも利用分を消費し、適用には追加の院威を使いません。院威の減算・院政revision・要約記録を同じD1 batchで確定し、対象の名前・利用状態・世代もその時点で照合します。失敗した取引では減算しません。

同じ `requestId` の再試行には元の要約要求を使います。文章の名前だけで解決した要求に、再試行時だけ `targetPlayerId` を追加すると別の確認内容になるため `REQUEST_ID_REUSED` です。元の要求のまま再送すれば、現在の名前から再解決せず、保存済みの対象付き要約と元の支払記録を返します。

### 個別指定の施行と解除

`POST /insei/rules/adopt` は自由記述用の `contractVersion:2` を維持し、個別施行時には要約が返した対象IDを必須とします。文章の名前だけで要約した場合も、適用要求には解決済みのIDを渡します。

```js
{
  contractVersion: 2, text, interpretationRequestId,
  targetPlayerId: interpretation.target.id,
  quoteToken, expectedRulesRevision, successionId,
  confirmed: true, requestId, deviceId, expectedRevision
}
```

全体向けのv2要求は従来どおり対象IDなしで送ります。旧v1の定型案は全体向けの互換操作です。個別施行は本人の支払済み記録にある対象ID・確認時の名前・原文・効果・個別指定項目・解除指定を検証します。トークンと独立したカスタムプランIDにも対象と個別指定項目を含め、クライアントが対象を差し替えたり、全体向けへ広げたりすることを防ぎます。

個別指定の項目は、その相手に対して全体天下令の同じ項目を上書きします。指定していない項目は全体の変更を引き続き反映し、別の個別指示を出したときにも以前の個別指定を保持します。例えば研究費だけを無料にした相手には、後日の全体の金銭生産変更が反映されます。

`個別指定を解除して全体に従う` は `clearOverrides:true`・`overrideFields:[]` の個別プランとなり、その相手の7項目すべてを全体天下令の追従へ戻します。`研究費を通常に戻す` は研究費を0％補正で個別に固定し、全体の研究費が後で変更されても通常値を保ちます。全体向けの天下令を解除しても、個別指定そのものは解除しません。

確定時に院政保持者・退位記録・身分・対象の名前と利用状態・操作端末・保存revision・世界時計・天下令revisionを再照合します。名前変更や利用不能は `409 INSEI_TARGET_CHANGED` または `409 INSEI_TARGET_UNAVAILABLE`、要約と異なる対象IDは `409 INSEI_TARGET_CHANGED` です。入力形式不正には既存の `INVALID_INPUT`、名前だけで指示がない等の対象記述不備には `INVALID_TARGET` を使います。未対応内容は `INSEI_RULES_UNRESOLVED`、全体または個別の天下令が先に更新された場合は `INSEI_RULES_CHANGED` とし、新しい内容を確認して要約し直します。

成功応答は既存の同期snapshotに対象付きの `worldRules`・`receipt`・`idempotent` を加えます。受領記録にも適用範囲・対象・個別指定項目・解除指定を含めます。同じ適用要求の再送は元の受領記録を返し、二重に施行しません。確定後に対象が利用不能となった場合も、確定済み受領記録の回収は維持し、返す対象表示から新しい指示を許可しません。

### 保存・同期・公開範囲

追加移行 `0073_insei_player_rules` は `insei_player_rule_state` と `insei_player_rule_events` を追加します。前者は対象IDごとの現在の個別プラン、後者は既存の `insei_world_rule_events.revision` と対象IDの対応を保持します。既存の全体向けプラン・施行履歴・要約記録を変更せず、移行時にプレイヤーの資産や保存を書き換えません。health/configの `features.inseiPlayerRules:true` が対応を示します。

全体・個別の施行は一つの `insei_world_rule_state.revision` と時計の封印境界を共有します。個別施行では全体の `plan_id` を変更せず、全体状態のrevision、本人の対象状態、施行履歴、受領記録と御触書を同じbatchで確定します。同期では全体履歴とそのユーザーの対象履歴だけを合成し、他の相手への個別効果は投影へ含めません。対象の生産と費用には既存のv2効果時系列を使用し、過去の収入・支払い済み費用は遡及変更しません。

公開中のルールと履歴には対象名・検証済みの要約・効果・個別指定項目を返し、入力原文・原文を含む変更根拠・本人用の要約受付番号は返しません。御触書は個別天下令の施行／解除と対象名を掲載します。対象名は公開表示名であり、内部役割や個別資産を付加しません。


### Retained Kagoshima domestic scope (v5.37.0)

For `POST /api/v1/branches/auto-assign-officers`, `domesticBaseId` is an optional castle ID. Omitting it preserves canonical-home assignment. A verified dual-residence holder can supply `kagoshima` or `sento_gosho`; the server validates current roles and ownership through the shared engine, and includes the target in the idempotency hash. An unavailable target returns `403 DOMESTIC_BASE_UNAVAILABLE` without changing placements. Other branch mutations do not accept this field.

Kagoshima facilities continue to use `state.buildings` / building jobs in `state.jobs` (64 facilities, cap 32); Sento uses `state.sentoDevelopment` (12 facilities up to level 200). Selection is a runtime view preference, never an authority field in a save. Canonical `home` remains `sento_gosho`. For verified retained Kagoshima holders, command/construction capacity uses the greater completed keep level, both construction ledgers consume that shared capacity, and effective facility levels use the maximum of Kagoshima, Sento and verified Kyoto inheritance.

The Sento transition guard permits new personal facility work only for the current authorized retained Kagoshima holder, with ownership in the previous and next same-campaign saves. Completed personal levels and unfinished paid queues cannot be discarded (`409 PERSONAL_DEVELOPMENT_CHANGED`). Existing Sento authority and paid-work validation remains in effect. No database migration is required.


## v5.39.0: 仙洞御所の陰陽師による資源奪取

`GET /api/v1/insei/onmyoji` authenticates the caller. Only the current, non-banned,
non-expelled retired or cloistered Emperor receives an actionable directory.
Other authenticated players receive `available:false` with no resource balances,
target list or private history. Query parameters are limited to `q` (up to 80
UTF-16 code units, castle/owner name) and `cursor` (opaque, up to 200 characters).
Duplicate or unknown parameters are rejected. Pages return at most 100 bases.

The `onmyoji` envelope contains `version:1`, `available`, `reason`, `holder`,
`serverNow`, the caller's `resources` and `capacity` for `gold`, `rice`, `wood`,
`stone`, `targets`, `nextCursor`, and the last 30 receipt objects in `history`.
Each target is `{playerId, playerName, castleId, castleName}`. A castle selects its
current authoritative owner; resources are shared across that player's bases.
No opponent balance or private operational role is returned.

`POST /api/v1/insei/onmyoji` accepts only:

```json
{
  "contractVersion": 1,
  "targetPlayerId": "<selected player ID>",
  "targetCastleId": "<selected castle ID>",
  "amounts": {"gold": 1000, "rice": 2000, "wood": 0, "stone": 0},
  "successionId": "<current holder succession ID>",
  "requestId": "<durable unique request ID>",
  "deviceId": "<writer device ID>",
  "expectedRevision": 1,
  "confirmed": true
}
```

All four amount keys are required; each value is an integer from 0 to 100000000,
and at least one must be positive. Magatama, troops, costs, odds, percentages and
arbitrary extra keys are rejected. A target must be another eligible player's
currently owned base. Occupation immunity does not exempt its resources. Empty
or abandoned bases cannot provide resources.

The server rejects the entire command if any requested resource is insufficient
or exceeds the receiver's per-resource cap. There is no partial transfer, cost,
cooldown, per-day quota or random failure. Existing request transport rate limits
continue to apply. The actor's writer lease/revision, current retirement holder,
target ownership projection (including role/household homes), target save and
world-clock revision are checked atomically with the receipt insert.

The transaction credits the actor, patches only target resource balances,
private log/save timestamps and target revision, writes a target report and a
public achievement without amounts, and stores the immutable receipt. The target
may be offline or have an active writer lease; their next stale upload conflicts
instead of restoring seized resources. Other target progress is unchanged.

A success returns the authoritative actor sync snapshot, `onmyoji`, `idempotent`
and `receipt`. Receipt shape:

```text
{contractVersion:1, id:<requestId>, kind:"onmyoji", name:"陰陽師の資源奪取",
 at:<server milliseconds>, successionId,
 target:{playerId,playerName,castleId,castleName},
 amounts:{gold,rice,wood,stone}}
```

The receipt binds the exact target, quantities and succession record. The same
actor/request ID and semantic body recover the original result without a second
transfer, including after retirement privileges end. Reuse with a different body
returns `REQUEST_ID_REUSED`. Changing device/current expected revision on replay
does not change the command. The client stores the command before sending it,
checks receipt identity and all quantities, and adopts the authoritative sync
revision before clearing its bridge pending entry.

Definitive validation failures include `INSEI_ONMYOJI_HOLDER_REQUIRED` (403),
`INSEI_ONMYOJI_CHANGED`, `INSEI_ONMYOJI_TARGET_CHANGED`,
`INSEI_ONMYOJI_SHORTAGE`, `INSEI_ONMYOJI_CAP` (409), and `INVALID_INPUT` (400).
Network errors, server failures and uncertain reconciliation preserve the durable
request ID. A role guard for a GET is not applied after a committed POST, so a
subsequent role change cannot report an uncommitted failure for a completed
transfer. Migration `0077_insei_onmyoji` and health readiness gate the ledger.

## Edo lord skill — 村正の呪い

The primary Edo lord can select another active account with a saved campaign, including offline players. A created companion with at least one current HP is required. Missing HP in an old save starts at the companion’s vitality. The skill works with any equipped weapon.

- `GET /edo/muramasa?q=<name>&cursor=<id>` returns up to 50 `{id,name}` targets and a nullable `nextCursor`.
- `POST /edo/muramasa` accepts `requestId, deviceId, expectedRevision, targetPlayerId`. The actor needs the current writer lease. The response contains the actor’s sync snapshot and a `muramasa` receipt with the request and target IDs, HP and troop totals before and after, the removed count, and the idempotency flag.
- On a successful cast the companion retains `floor(currentHP / 2)` and the target loses `floor(totalOwnedSoldiers / 4)`. A zero-HP companion or a target with fewer than four soldiers cannot trigger a cast. Personal garrisons, deployed troops, and escrowed troops count toward the total. Shared Kyoto troops and another player's reinforcements belong to their respective owners.
- A receipt, both save revisions, the troop movement marker and all affected ledgers are committed in one D1 transaction. A repeated request ID with the same target returns the recorded result. Stale writes cannot reverse the HP cost or troop losses.

## 德川四天王

The Edo lord manages up to four appointed players. `GET /edo/shitenno` returns the current revision, occupied seats, candidates and a pagination cursor. The optional `q` parameter searches by player name or ID.

`POST /edo/shitenno` accepts `expectedRevision` and `requestId`. Appointments and dismissals use `action: appoint|dismiss` and `targetPlayerId`. Gifts use `action: gift` and either `scope: one` with a target player ID or `scope: all` for every current holder. Each recipient receives the specified amounts of gold, rice, wood, stone and magatama in a personal mail. Each amount is a whole number from zero to one million and the gift must contain at least one positive amount.

The server commits membership changes and their letters together. A stale revision rejects an unprocessed request. A retry of a committed request returns its original receipt. Recipients collect their gifts through `POST /mail/claim`.


## Ver.5.86.0 — 天下分け目の合戦（旧集計方式）

`GET /api/v1/tenka-battle` は認証済み領主へ `tenkaBattle` を返す。結果履歴は直近10大会。運営権限者だけが `canManage:true` と軍事力トップ10、`rankingToken` を受け取り、一般領主は `ranking:[]`・`rankingToken:null` で結果を閲覧する。

軍事力はサーバー保存の全保有兵数。現在の本人の本隊・育成キャラクター・自領守備兵・支拠点兵・撤退兵・派遣兵・進軍兵に、外部配置・取引・同盟の本人所有分を加える。NPC兵と京都御所の共有兵は個人軍事力に重複計上しない。対象は有効アカウントかつ保存と軍勢を確認できる領主。現任の運営・サブ運営・サブサブ運営・スタッフはランキングと出場者から除外する。上皇・法皇の称号だけでは除外せず、現在の運営資格で判定する。同数は領主IDの昇順。

`POST /api/v1/tenka-battle/start` は `{requestId,rankingToken}` を受け取り、現在の運営権限と画面で確認した順位を検証する。軍事力1位対4位・2位対3位の準決勝、決勝、3位決定戦の4試合を自動で決着させる。戦力は開催時の全保有兵数と既存戦闘補正に各試合85〜115%の戦況を掛けて計算し、同戦力は上位シードの勝利。実際のセーブに兵・資源・城の消耗は書き込まない。

応答は `receipt:{eventId,requestId,winnerId,governmentId}`、確定した `event` と最新の `tenkaBattle`。`event` は参加者4名、試合4件、1〜4位の順位、勝者、幕府、開府日時と15日後の期限を含む。`requestId` が同じ再送は同じ確定結果を返し、異なる本文への使い回しは `REQUEST_ID_REUSED`。順位が変わった場合は `TENKA_RANKING_CHANGED`、出場者4名を満たさない場合は `TENKA_PLAYERS_REQUIRED`。

画面で確認する `rankingToken` は順位・兵数・本拠名と大会の更新番号に対応する。POST処理中の保存・役職・外部配置・進軍の変化は別のトランザクション内比較で検証する。開催受付・大会記録・4名の既存御三家席の解除・優勝者の開府権・出場順位・大会の更新番号を同じD1 batchで確定する。

優勝者は `source_type='event'` の権利を開府済みで受け取り、即時に征夷大将軍として「天下分け目幕府」を開く。通常の天下統一等からの開府申請・天皇承認は変更しない。本大会由来の御三家候補は2〜4位の3名に限り、任命は勝者本人のみ。本人の本拠点を維持し、`title` は「御三家・佐賀城」等の現在の本拠点名。内部の3席識別子は既存の `owari/kii/mito` と互換だが、この大会の役職名は尾張・紀伊・水戸ではない。

御三家DTOに `candidateSource:'tenka-battle'`、`eligibilityEventId`、候補・任命済みメンバーの `baseId/baseName/title` を追加する。幕府政庁DTOと政務受付履歴の `governanceTitle` は同じ本拠点名を反映する。従来の大会以外の幕府の御三家は既存表示を保持する。

移行0095は大会状態・大会史・参加順位・開催受付の4テーブルを追加する。削除された参加者は匿名化して試合結果・順位を維持し、認証や任命候補には復帰させない。
