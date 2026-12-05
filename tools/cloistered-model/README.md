# 法皇の育成キャラクター

ユーザー提供の `goshimazu(1).glb`（SHA-256 `3b54d06f8998c6120342dfe195fb16ae0ee31619bbd1a063d6e9e9b310cf2a26`）から、法皇専用の `cloistered-emperor` モデルと人物画を作成します。元モデルはリポジトリへ含めません。

Node.js、Python 3（Pillow）、Blender 4.3を使用します。開発ツールのMeshoptimizer 1.3.0はゲーム実行時の依存関係には含めません。

```bash
npm ci --prefix tools/cloistered-model
node tools/cloistered-model/build.mjs /absolute/path/goshimazu.glb /absolute/path/output
blender -b -t 4 --python tools/cloistered-model/portrait.py -- /absolute/path/output/cloistered-emperor.glb /absolute/path/output
python3 tools/cloistered-model/posters.py /absolute/path/output /absolute/path/assets
```

`build.mjs` は位置・法線・UVを考慮して496万三角形を8万三角形へ削減し、3枚のPBRテクスチャを2048pxのWebPへ変換します。位置はfloat32、法線は正規化int16、UVは正規化uint16で保存し、16bit indexと1 draw callで既存のWebGL 1レンダラーへ渡します。姿勢と1ユニットの全身寸法は元モデルを使用します。モデルの容量は約154MBから約3.07MBになります。これは形状・テクスチャを圧縮した表示用モデルで、元データの完全な複製ではありません。

出力の `cloistered-model-metrics.json` に元ファイル・配布GLBのSHA-256、頂点数、三角形数とMeshoptimizerの近似誤差を記録します。`portrait.py` は配布モデルそのものから透明背景の人物画を描画し、`posters.py` は人物の間・地図・サムネイルで使う3枚を生成します。

ゲームへ配置するのは `.glb` と3枚の `.webp` です。法皇の在位は既存の認証済み役職から判定し、一般領主や上皇のモデルは個別の資産を参照します。
