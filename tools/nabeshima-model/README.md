# 鍋島モデルの配信用データを再生成する

ユーザー提供の `nabejima.glb` から、v5.84.0で使う `nabeshima.meshopt.part1.bin`・`part2.bin`・`part3.bin` を作成する開発用ツールです。ゲーム本体の依存パッケージは追加しません。元ファイルは約146MBあるため、このリポジトリには含めません。

元SHA-256は `c9c121a86371e92cf47de494e227051883ee33ac9cbb59442695353b4016ad8e`。異なる元ファイルは受け付けません。ポリゴン削減をせず、全2,440,857頂点・全4,745,492三角形を維持します。

## 実行

Node.js、Python 3、Pillow 13.0.0、NumPy 2.3.5を使用します。JavaScript側はこのサブディレクトリだけにMeshoptimizer 1.3.0を導入します。

```bash
npm ci --prefix tools/nabeshima-model
python3 -m pip install Pillow==13.0.0 numpy==2.3.5
node tools/nabeshima-model/build.mjs /absolute/path/nabejima.glb /absolute/path/output
```

必要に応じて `NABESHIMA_PYTHON` に使用するPython実行ファイルを指定できます。入力・出力はコマンド引数です。中間GLB・頂点配列・埋め込み画像はOSの一時ディレクトリに作り、処理終了時に削除します。出力は配信用の3分割bin、照合用の単一gzip、計測JSONです。配布リポジトリへは3分割binだけを追加し、照合用の単一gzipは含めません。出力先には再生成した同名ファイルを上書きするため、確認用の空ディレクトリを指定してください。

## 処理

1. 元ファイルのSHA-256を確認し、GLBと3枚の4096×4096画像を読み取ります。
2. 頂点・面の順序だけを最適化します。位置・法線・UVは同じ対応で並べ替えます。
3. 位置18bit相当（EXPONENTIAL）、法線12bit（OCTAHEDRAL）、UV16bitで量子化し、標準のEXT_meshopt_compression v0で圧縮します。
4. 元JPEG2枚を保持し、法線PNGをピクセル一致のlossless WebPへ変換します。材質・samplerも元の設定を保持します。
5. 全圧縮データを復号して誤差・UV・三角形の向きを照合し、gzip level9・mtime0で配信用データを作ります。
6. 9,663,060 bytesずつの先頭2ファイルと残りの第3ファイルへ分けます。全3ファイルを順番に連結し、単一gzipとの完全一致を確認します。

配布3ファイルは9,663,060／9,663,060／9,663,057 bytesで、連結した1本のgzipは28,989,177 bytes、解凍後GLBは36,236,776 bytesです。各binを個別に解凍せず、part1→part2→part3の順で1つのストリームとして解凍します。分割前後で総転送量とモデルの内容は変わりません。数値と検証範囲は [リリース記録](../../docs/release-5.84.0-verification.md) と [計測JSON](../../docs/nabeshima-model-20261204.json) を参照してください。Pillow/libwebp等の実装差により圧縮バイト列・容量が変わる場合は、モデルの構成と画素一致も照合してください。

通常表示のWebP3枚は、元GLBをゲームと同じシェーダーで2倍解像度で描画してから480×704・128×192・112×112へ縮小したものです。このツールは3D配信用データの再生成を担当し、同梱の通常画像や家紋画像は変更しません。
