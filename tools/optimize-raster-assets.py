#!/usr/bin/env python3
"""Re-encode existing WebP delivery assets without changing image dimensions.

The source commit is immutable, so repeated runs never compound lossy encoding.
Only files with at least 8% byte savings, RGB PSNR >= 30 dB and mean 8x8
luminance SSIM >= 0.985 are changed. Alpha, fonts, audio and original PNG masters
are outside this optimization. This is a lossy delivery encoding, not a claim
of pixel equality. Run --check to verify the shipped bytes and dimensions.
"""
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
import argparse
import hashlib
import json
import math
import os
import re
import subprocess
import tempfile

import numpy as np
from PIL import Image, __version__ as PILLOW_VERSION, features

ROOT = Path(__file__).resolve().parents[1]
BASELINE = 'a304ee2596bb086c51e7040fb2035233e78a6830'
REPORT = ROOT / 'assets/raster-optimization.json'
FOLDERS = ('castle-scenes', 'castles', 'illustrations', 'art-previews', 'facilities')
MIN_SAVING = 0.08
MIN_SSIM = 0.985
MIN_PSNR = 30.0
QUALITIES = (78, 82)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def metrics(original, candidate):
    a = np.asarray(original, dtype=np.float32)
    b = np.asarray(candidate, dtype=np.float32)
    mse = float(np.mean((a - b) ** 2))
    psnr = 99.0 if mse == 0 else 10 * math.log10(255 ** 2 / mse)
    luma = np.array([0.299, 0.587, 0.114], dtype=np.float32)
    x, y = a @ luma, b @ luma
    h, w = x.shape
    h, w = h // 8 * 8, w // 8 * 8
    x = x[:h, :w].reshape(h // 8, 8, w // 8, 8).transpose(0, 2, 1, 3).reshape(-1, 64)
    y = y[:h, :w].reshape(h // 8, 8, w // 8, 8).transpose(0, 2, 1, 3).reshape(-1, 64)
    ux, uy = x.mean(1), y.mean(1)
    vx, vy = x.var(1), y.var(1)
    cov = ((x - ux[:, None]) * (y - uy[:, None])).mean(1)
    score = ((2 * ux * uy + 6.5025) * (2 * cov + 58.5225)) / (
        (ux * ux + uy * uy + 6.5025) * (vx + vy + 58.5225))
    return float(score.mean()), psnr


def optimize(item):
    relative, source_ref, staged_dir = item
    data = git('show', f'{source_ref}:{relative}')
    with Image.open(BytesIO(data)) as original:
        original.load()
        if original.mode != 'RGB' or getattr(original, 'n_frames', 1) != 1:
            return None
        metadata = {key: original.info[key] for key in ('icc_profile', 'exif', 'xmp') if key in original.info}
        for quality in QUALITIES:
            encoded = BytesIO()
            original.save(encoded, 'WEBP', quality=quality, method=6, **metadata)
            result = encoded.getvalue()
            if len(result) > len(data) * (1 - MIN_SAVING):
                continue
            with Image.open(BytesIO(result)) as candidate:
                candidate.load()
                if candidate.size != original.size or candidate.mode != original.mode:
                    raise ValueError(f'Encoding changed geometry or channels: {relative}')
                ssim, psnr = metrics(original, candidate)
                if ssim < MIN_SSIM or psnr < MIN_PSNR:
                    continue
            dest = staged_dir / relative
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(result)
            return {'path': relative, 'width': original.width, 'height': original.height,
                    'beforeBytes': len(data), 'afterBytes': len(result),
                    'beforeSha256': digest(data), 'afterSha256': digest(result),
                    'quality': quality, 'luminanceBlockSsim': round(ssim, 6),
                    'rgbPsnrDb': round(psnr, 3)}
    return None


def inventory(source_ref):
    rows = git('ls-tree', '-rl', '-z', source_ref, '--', 'assets/').split(b'\0')
    result = {}
    for row in rows:
        if not row:
            continue
        fields, name = row.split(b'\t', 1)
        result[name.decode()] = int(fields.split()[-1])
    return result


def check():
    report = json.loads(REPORT.read_text())
    for row in report['files']:
        data = (ROOT / row['path']).read_bytes()
        assert len(data) == row['afterBytes'], row['path']
        assert digest(data) == row['afterSha256'], row['path']
        with Image.open(BytesIO(data)) as image:
            image.load()
            assert image.size == (row['width'], row['height']), row['path']
            assert image.mode == 'RGB', row['path']
        assert row['luminanceBlockSsim'] >= MIN_SSIM, row['path']
        assert row['rgbPsnrDb'] >= MIN_PSNR, row['path']
    print(json.dumps({'ok': True, 'verifiedFiles': len(report['files']),
                      'savedBytes': report['optimizedImages']['savedBytes']}))


def refresh_delivery_metadata():
    # Source-generation provenance remains intact; only delivery byte metadata
    # is updated after the unchanged dimensions have been verified.
    path = ROOT / 'docs/castle-scenes-20261128.json'
    value = json.loads(path.read_text())
    for entry in value['entries']:
        for asset in entry['assets']:
            data = (ROOT / asset['path']).read_bytes()
            asset['bytes'] = len(data)
            asset['sha256'] = digest(data)
    value['totals']['webpBytes'] = sum(asset['bytes'] for entry in value['entries'] for asset in entry['assets'])
    value['deliveryOptimization'] = {
        'report': 'assets/raster-optimization.json',
        'method': 'Same dimensions and subjects; bounded WebP re-encoding from immutable Git sources.'}
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    # The atlas registry describes the original 8,224 cells; newer independent
    # court portraits are not members of those sheets. Updating byte metadata
    # must not rebuild/reorder that registry from a changing gameplay roster.
    path = ROOT / 'assets/art-manifest.json'
    value = json.loads(path.read_text())
    for asset in value['atlases'] + value.get('overrides', []):
        data = (ROOT / asset['file']).read_bytes()
        with Image.open(BytesIO(data)) as image:
            if image.size != (asset['width'], asset['height']):
                raise ValueError(f'Atlas dimensions changed: {asset["file"]}')
        asset['bytes'] = len(data)
        asset['sha256'] = digest(data)
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-ref', default=BASELINE, help='Full immutable Git source commit')
    parser.add_argument('--workers', type=int, default=4, choices=range(1, 5))
    parser.add_argument('--write', action='store_true', help='Publish accepted encodes into this checkout')
    parser.add_argument('--check', action='store_true', help='Verify shipped optimized image records')
    args = parser.parse_args()
    if args.check:
        check()
        return
    if not re.fullmatch(r'[a-f0-9]{40}', args.source_ref):
        parser.error('--source-ref must be a full immutable commit SHA')
    sizes = inventory(args.source_ref)
    candidates = sorted(name for name, size in sizes.items()
                        if name.endswith('.webp') and name.split('/')[1] in FOLDERS and size >= 16384)
    accepted = []
    # Keep the stage on the checkout filesystem: /tmp may be a separate mount.
    # Git's private metadata directory also keeps these temporary images out of
    # ordinary source inventories and broad `git add` commands.
    git_dir = Path(git('rev-parse', '--absolute-git-dir').decode().strip())
    with tempfile.TemporaryDirectory(prefix='sengoku-raster-', dir=git_dir) as temp:
        staged = Path(temp)
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            for index, row in enumerate(pool.map(optimize, ((path, args.source_ref, staged) for path in candidates)), 1):
                if row:
                    accepted.append(row)
                if index % 50 == 0 or index == len(candidates):
                    saved = sum(item['beforeBytes'] - item['afterBytes'] for item in accepted)
                    print(f'{index}/{len(candidates)} inspected; {len(accepted)} accepted; {saved:,} bytes saved', flush=True)
        before = sum(row['beforeBytes'] for row in accepted)
        after = sum(row['afterBytes'] for row in accepted)
        saved = before - after
        candidate_bytes = sum(sizes[name] for name in candidates)
        all_webp_bytes = sum(size for name, size in sizes.items() if name.endswith('.webp'))
        report = {
            'schemaVersion': 1, 'sourceCommit': args.source_ref,
            'scope': 'RGB WebP delivery files in five declared folders; no deleted images, no resizing, no audio/font changes.',
            'encoding': {'pillow': PILLOW_VERSION, 'libwebp': features.version('webp'),
                         'numpy': np.__version__, 'qualities': list(QUALITIES), 'method': 6,
                         'minimumSavingFraction': MIN_SAVING, 'minimumLuminanceBlockSsim': MIN_SSIM,
                         'minimumRgbPsnrDb': MIN_PSNR,
                         'metricDefinition': 'Mean SSIM over non-overlapping 8x8 BT.601 luminance blocks, population variance, C1=(0.01*255)^2, C2=(0.03*255)^2; RGB PSNR over all decoded pixels.'},
            'candidateFiles': len(candidates), 'unchangedCandidates': len(candidates) - len(accepted),
            'candidateImages': {'beforeBytes': candidate_bytes, 'afterBytes': candidate_bytes - saved,
                                'reductionPercent': round(100 * saved / candidate_bytes, 3)},
            'allExistingWebpImages': {'beforeBytes': all_webp_bytes, 'afterBytes': all_webp_bytes - saved,
                                      'reductionPercent': round(100 * saved / all_webp_bytes, 3)},
            'optimizedImages': {'files': len(accepted), 'beforeBytes': before, 'afterBytes': after,
                                'savedBytes': saved, 'reductionPercent': round(100 * saved / before, 3) if before else 0},
            'existingAssets': {'files': len(sizes), 'beforeBytes': sum(sizes.values()),
                               'afterImageEncodingBytes': sum(sizes.values()) - saved,
                               'reductionPercent': round(100 * saved / sum(sizes.values()), 3),
                               'note': 'Same asset-path inventory from sourceCommit; excludes this new report and metadata serialization changes. This is not an initial-page transfer measurement.'},
            'files': accepted}
        if args.write:
            # Refuse to overwrite a newer illustration or another editor's work.
            # A clean baseline and this exact previously generated output are
            # the only accepted states for an in-place rerun.
            for row in accepted:
                current = digest((ROOT / row['path']).read_bytes())
                if current not in (row['beforeSha256'], row['afterSha256']):
                    raise ValueError(f'Artwork changed since the declared source commit: {row["path"]}')
            for row in accepted:
                os.replace(staged / row['path'], ROOT / row['path'])
            REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
            refresh_delivery_metadata()
        print(json.dumps({k: v for k, v in report.items() if k not in ('files', 'encoding')}, ensure_ascii=False))


if __name__ == '__main__':
    main()
