#!/usr/bin/env python3
"""Build the network castle identity from native vector paths.

The mark continues the existing castle-and-fan motif, simplified for legible
small icons. Lettering is outlined from the repository's licensed calligraphy
and Noto CJK fonts already installed by the artwork toolchain. Published SVGs
have no font, network, raster or script dependencies.

Requires Pillow, fontTools/Brotli, Inkscape and Noto Sans CJK.
    python3 tools/build-network-brand.py
"""
from functools import lru_cache
from html import escape
from io import BytesIO
import base64
import json
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'assets/branding'
RESPONSIVE = ROOT / 'assets/responsive'
EDITION = '20261201-network'
CARD_EDITION = '20261201'
INK, GOLD, JADE, PAPER = '#080f18', '#cbb17a', '#57e1d2', '#f3f1e9'
BRUSH = ROOT / 'assets/fonts/kouzan-gyosho'
BRUSH_FILES = json.loads((BRUSH / 'manifest.json').read_text())['files']
SANS = Path('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc')
BOLD = Path('/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc')
LATIN = Path('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')


def source(kind, size=None, suffix='png'):
    return DEST / f'sengoku-vs-{kind}{"-" + str(size) if size else ""}-{EDITION}.{suffix}'


def castle(*, small=False, mono=False):
    gold, jade = ('#000', '#000') if mono else (GOLD, JADE)
    # Stepped castle roofs remain recognizable at a browser tab's 16px size.
    roofs = ('M154 167L256 91L358 167H322L256 121L190 167Z '
             'M112 243L201 184H311L400 243H355L294 211H218L157 243Z '
             'M82 321L175 260H337L430 321H376L317 291H195L136 321Z')
    base = ('M180 326H218L256 365L294 326H332L256 405Z '
            'M126 348L151 327L207 386L188 405Z '
            'M386 348L361 327L305 386L324 405Z')
    outline = '<path d="M159 33H353L479 159V353L353 479H159L33 353V159Z" fill="none" stroke="' + gold + '" stroke-width="' + ('19' if small else '8') + '"/>'
    network = '' if small or mono else f'''<g stroke="{jade}" stroke-width="7" fill="{INK}">
      <path d="M41 188H76L113 151M471 188H436L399 151M41 324H76L113 361M471 324H436L399 361" fill="none"/>
      <circle cx="113" cy="151" r="10"/><circle cx="399" cy="151" r="10"/>
      <circle cx="113" cy="361" r="10"/><circle cx="399" cy="361" r="10"/>
    </g>'''
    return outline + network + f'<path d="{roofs}" fill="{gold}"/><path d="{base}" fill="{jade}"/>'


def mark(*, small=False, mono=False, tile=True):
    background = f'<rect width="512" height="512" rx="58" fill="{INK}"/>' if tile and not mono else ''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-labelledby="title desc">
<title id="title">戦国VS</title><desc id="desc">金の三層天守と青緑の軍扇を、四方へつながる回路で結んだ八角の紋章。</desc>
{background}{castle(small=small, mono=mono)}
</svg>\n'''


@lru_cache()
def font(filename):
    return TTFont(filename, fontNumber=0) if str(filename).endswith('.ttc') else TTFont(filename)


def lettering(value, x, baseline, size, color=PAPER, *, brush=False, bold=False, tracking=0):
    result = []
    cursor = x
    for character in value:
        if brush:
            item = next(item for item in BRUSH_FILES if ord(character) in item['codepoints'])
            face = font(BRUSH / item['file'])
        else:
            face = font(LATIN if bold and ord(character) < 128 else BOLD if bold else SANS)
        cmap = face.getBestCmap()
        glyph_name = cmap.get(ord(character))
        if glyph_name is None:
            raise ValueError(f'Missing glyph: {character!r}')
        glyphs = face.getGlyphSet()
        pen = SVGPathPen(glyphs)
        glyphs[glyph_name].draw(pen)
        scale = size / face['head'].unitsPerEm
        commands = pen.getCommands()
        if commands:
            result.append(f'<path d="{commands}" transform="translate({cursor:.3f} {baseline}) scale({scale:.7f} {-scale:.7f})" fill="{color}"/>')
        cursor += face['hmtx'].metrics[glyph_name][0] * scale + tracking
    return ''.join(result), cursor


def wordmark():
    japanese, end = lettering('戦国', 195, 137, 132, brush=True)
    latin, _ = lettering('VS', end + 11, 124, 98, GOLD, bold=True, tracking=-4)
    caption, _ = lettering('SENGOKU VS', 207, 176, 16, JADE, bold=True, tracking=6)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 630 196" role="img" aria-labelledby="title desc">
<title id="title">戦国VS / SENGOKU VS</title><desc id="desc">天守と軍扇のネットワーク紋章に、筆文字の戦国と金のVSを組み合わせたブランドロゴ。</desc>
<g transform="translate(5 10) scale(.34)">{castle()}</g>{japanese}{latin}{caption}
</svg>\n'''


def social_card(caption, *, english=False):
    brand, _ = lettering('SENGOKU VS', 170, 103, 21, JADE, bold=True, tracking=5)
    japanese, end = lettering('戦国', 67, 334, 162, brush=True)
    latin, _ = lettering('VS', end + 8, 320, 118, GOLD, bold=True, tracking=-5)
    chapter, _ = lettering(caption, 78, 419, 38 if english else 43, PAPER, bold=english)
    detail, _ = lettering('JAPANESE BROWSER STRATEGY' if english else '和風サイバー戦略シミュレーション', 80, 476, 20 if english else 23, '#a7b9c6', tracking=1)
    footer, _ = lettering('PLAY IN YOUR BROWSER' if english else '基本プレイ無料  /  インストール不要', 80, 571, 18, GOLD, tracking=.8)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" role="img" aria-labelledby="title desc">
<title id="title">戦国VS — {escape(caption)}</title><desc id="desc">{escape('金の天守、青緑の軍扇とネットワーク模様を配した戦国VSの紹介画像。')}</desc>
<defs><linearGradient id="shade"><stop stop-color="{INK}" stop-opacity=".88"/><stop offset=".47" stop-color="{INK}" stop-opacity=".72"/><stop offset=".72" stop-color="{INK}" stop-opacity=".08"/></linearGradient></defs>
<rect width="1200" height="630" fill="{INK}"/><image href="network-castle-master.webp" width="1200" height="630" preserveAspectRatio="xMidYMid slice"/><rect width="1200" height="630" fill="url(#shade)"/>
<g transform="translate(74 51) scale(.15)">{castle()}</g>
<path d="M78 145H591" stroke="#29424a"/><path d="M78 145H154" stroke="{JADE}" stroke-width="3"/>
{brand}{japanese}{latin}{chapter}{detail}{footer}
<path d="M32 89V32H89M1111 598H1168V541" fill="none" stroke="{GOLD}" stroke-width="2"/>
<path d="M78 528H591" stroke="#20353f"/>
</svg>\n'''


def render(svg, width, height=None):
    with tempfile.TemporaryDirectory(prefix='sengoku-network-brand-') as directory:
        src, dst = Path(directory) / 'source.svg', Path(directory) / 'render.png'
        # Resolve the generated hero only for the renderer; the checked-in
        # share-card SVG keeps a portable relative reference to its sibling.
        if 'href="network-castle-master.webp"' in svg:
            # Inkscape builds without a WebP pixbuf loader still render the
            # identical generated artwork via an in-memory lossless PNG.
            with Image.open(DEST / 'network-castle-master.webp') as artwork:
                raster = BytesIO()
                artwork.convert('RGB').save(raster, format='PNG')
            embedded = base64.b64encode(raster.getvalue()).decode('ascii')
            svg = svg.replace('href="network-castle-master.webp"', 'href="data:image/png;base64,' + embedded + '"')
        src.write_text(svg, encoding='utf-8')
        args = ['inkscape', str(src), '--export-type=png', f'--export-filename={dst}', f'--export-width={width}']
        if height:
            args.append(f'--export-height={height}')
        subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        with Image.open(dst) as image:
            return image.convert('RGBA').copy()


def png(image, destination):
    if image.getextrema()[3] == (255, 255):
        image = image.convert('RGB')
    image.save(destination, format='PNG', optimize=True)


def opaque(image):
    background = Image.new('RGBA', image.size, INK)
    background.alpha_composite(image)
    return background


def main():
    if not shutil.which('inkscape') or not SANS.is_file():
        raise SystemExit('Inkscape and Noto Sans CJK are required.')
    DEST.mkdir(exist_ok=True)
    master = render(mark(), 1024)
    small = render(mark(small=True), 768)
    source('mark', suffix='svg').write_text(mark(), encoding='utf-8')
    source('favicon', suffix='svg').write_text(mark(small=True), encoding='utf-8')
    source('pinned-tab', suffix='svg').write_text(mark(small=True, mono=True), encoding='utf-8')
    source('wordmark', suffix='svg').write_text(wordmark(), encoding='utf-8')
    (ROOT / 'assets/crest.svg').write_text(mark(), encoding='utf-8')
    renders = {}
    for size in (16, 32, 48, 96, 192, 512):
        image = (small if size <= 32 else master).resize((size, size), Image.Resampling.LANCZOS)
        png(image, source('favicon' if size <= 96 else 'icon', size))
        renders[size] = image
    apple = opaque(master).resize((180, 180), Image.Resampling.LANCZOS)
    png(apple, source('apple-touch-icon', 180))
    png(apple, ROOT / 'apple-touch-icon.png')
    mask = Image.new('RGBA', (512, 512), INK)
    mask.alpha_composite(master.resize((328, 328), Image.Resampling.LANCZOS), (92, 92))
    png(mask, source('maskable', 512))
    badge = render(mark(mono=True, tile=False).replace('#000', '#fff'), 384).resize((96, 96), Image.Resampling.LANCZOS)
    png(badge, source('badge', 96))
    shutil.copyfile(source('favicon', 96), ROOT / 'favicon.png')
    directory, payload = b'', b''
    sizes = (16, 32, 48, 96, 192)
    offset = 6 + 16 * len(sizes)
    for size in sizes:
        data = source('favicon' if size <= 96 else 'icon', size).read_bytes()
        directory += struct.pack('<BBBBHHII', size, size, 0, 0, 1, 32, len(data), offset)
        payload += data
        offset += len(data)
    (ROOT / 'favicon.ico').write_bytes(struct.pack('<HHH', 0, 1, len(sizes)) + directory + payload)
    for kind, sizes in [('brand', (48, 96, 144)), ('emblem', (96, 192))]:
        for size in sizes:
            image = master.resize((size, size), Image.Resampling.LANCZOS)
            for filename in (f'{kind}-{size}.webp', f'{kind}-{EDITION}-{size}.webp'):
                image.save(RESPONSIVE / filename, format='WEBP', quality=90, method=6)
    master.resize((512, 512), Image.Resampling.LANCZOS).save(ROOT / 'assets/emblem.webp', format='WEBP', quality=90, method=6)
    for filename, image in [('icon-192.png', renders[192]), ('icon-512.png', renders[512]),
                            ('favicon-32.png', renders[32]), ('apple-touch-icon.png', apple),
                            ('sengoku-taisen-icon-192.png', renders[192]), ('sengoku-taisen-icon-512.png', renders[512]),
                            ('sengoku-taisen-favicon-32.png', renders[32])]:
        png(image, ROOT / 'assets' / filename)
    for key, caption in [('ogp', '一城から、天下へ。'), ('guide', '攻略ガイド'),
                         ('recovery', '引き継ぎ・復元'), ('about', '作品概要'),
                         ('premium', 'プレミアム'), ('english', 'One castle. Your ambition.')]:
        svg = social_card(caption, english=key == 'english')
        destination = DEST / f'sengoku-vs-{key}-{CARD_EDITION}.jpg'
        render(svg, 1200, 630).convert('RGB').save(destination, format='JPEG', quality=88, progressive=True, optimize=True)
        if key == 'ogp':
            (DEST / f'sengoku-vs-ogp-{CARD_EDITION}.svg').write_text(svg, encoding='utf-8')
            for legacy in ('ogp.jpg', 'ogp-sengoku-vs.jpg'):
                shutil.copyfile(destination, ROOT / 'assets' / legacy)
        print(f'{destination.relative_to(ROOT)}: {destination.stat().st_size:,} bytes')
    print(f'Network brand {EDITION}: vectors, tab icons, PWA icons, responsive marks and six social cards.')


if __name__ == '__main__':
    main()
