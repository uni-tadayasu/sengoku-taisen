#!/usr/bin/env python3
"""Render a Japanese invitation video with FFmpeg, using archival demo captures.

The original JPEG screenshots are read only. FFmpeg scales/crops them as video
layers; no screenshot is repainted and no simulated game UI is created.
Requires FFmpeg/ffprobe, Python 3, Noto CJK fonts, and Pillow for text metrics only.
"""
from __future__ import annotations
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
from PIL import ImageFont

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'assets/promo'
STEM = 'sengoku-vs-invite-ja-20261129'
W, H, FPS = 720, 1280, 24
SANS = '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc'
BOLD = '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
SERIF = '/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc'
GOLD, WHITE, JADE, MUTED = '0xf0d08b', '0xf7faf5', '0x9cf2d4', '0xb9cec9'
SCREEN_VERSION = '5.9.11'
SCENES = [
    dict(seconds=5, key='opening', kicker='日本語の戦国ブラウザゲーム',
         heading=['城下町から、', '仲間と天下へ。'], screen='town', crop=(238, 194, 760, 510),
         body=['好きな一城から、領国を育てる。', 'PC・スマホ・タブレットで遊べます。']),
    dict(seconds=6, key='trial', kicker='まずは、ひとりで試す',
         heading=['登録なしで、', 'CPU戦役へ。'], screen='map', crop=None,
         body=['「端末だけで遊ぶ」から始められます。', '城下町を育て、次の一城へ。']),
    dict(seconds=5, key='officers', kicker='あなたの軍団をつくる',
         heading=['武将を選び、', '軍団を整える。'], screen='officers', crop=(238, 142, 1182, 630),
         body=['能力と役目を見比べて編成。', 'あなたの采配で、戦役を進めよう。']),
    dict(seconds=6, key='register', kicker='仲間と遊ぶための準備',
         heading=['ゲーム内の', '「交流」へ。'],
         guide=[('入口', 'ゲーム内の「交流」'), ('登録', '新しく領主を登録'), ('接続', '領主名を入力して接続')],
         body=['「初めての方」から登録できます。', '登録後は、領主同士の交流へ。']),
    dict(seconds=6, key='community', kicker='領主登録後に楽しめること',
         heading=['出会って、', '協力する。'],
         guide=[('会話', '世界チャット'), ('仲間', '同盟'), ('交換', '交易')],
         body=['世界で会話し、同盟に参加。', '交易は、相手の承認で成立します。']),
    dict(seconds=6, key='closing', kicker='一城から、天下へ。',
         heading=['戦国VS', 'ブラウザで遊べる。'], closing=True,
         body=[])
]
LENGTH = sum(x['seconds'] for x in SCENES)


def run(args):
    subprocess.run(args, check=True)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def esc_path(path):
    return str(path).replace('\\', '\\\\').replace(':', '\\:').replace("'", "'\\''")


def timestamp(t):
    return f'{int(t)//3600:02d}:{int(t)//60%60:02d}:{int(t)%60:02d}.000'


def render_scene(scene, out, tmp):
    seq = []
    n = 0
    def text(value, y, size=32, color=WHITE, font=BOLD, x=52):
        nonlocal n
        # Metrics only: source images are never loaded or altered by Pillow.
        width = ImageFont.truetype(font, size).getlength(value)
        if width > 616:
            raise ValueError(f'Text exceeds safe width ({width:.1f}px): {value}')
        path = tmp / f'{scene["key"]}-{n}.txt'
        path.write_text(value, encoding='utf-8')
        n += 1
        seq.append(f"drawtext=fontfile='{esc_path(font)}':textfile='{esc_path(path)}':x={x}:y={y}:fontsize={size}:fontcolor={color}:fix_bounds=true")
    def box(x,y,w,h,color,thickness='fill'):
        seq.append(f'drawbox=x={x}:y={y}:w={w}:h={h}:color={color}:t={thickness}')
    def line(y, color=GOLD):
        box(52,y,616,1,color)
    # Spacious film-title layout. The panels below are editorial graphics, not UI.
    box(52,126,70,4,GOLD)
    text('戦国VS', 151, 37, GOLD, SERIF)
    text('SENGOKU VS', 164, 21, MUTED, BOLD, 244)
    text(scene['kicker'], 218, 25, JADE)
    text(scene['heading'][0], 266, 56, WHITE, SERIF)
    text(scene['heading'][1], 336, 52, GOLD, SERIF)
    if scene.get('screen'):
        box(48,418,624,416,'0xc8ac69',2)
    if scene.get('guide'):
        box(48,423,624,406,'0x14373e@0.65')
        for idx,(label,value) in enumerate(scene['guide']):
            y=449+idx*124
            text(label, y, 23, JADE)
            text(value, y+37, 38, WHITE)
            if idx<2: box(52,y+100,616,1,'0x91c4b6@0.35')
    if scene.get('closing'):
        box(48,429,624,356,'0x14373e@0.65')
        text('基本プレイ無料', 460, 58, GOLD, SERIF)
        text('インストール不要', 559, 41, WHITE)
        text('PC・スマホ・タブレット', 642, 33, JADE)
        text('日本語で遊べます', 708, 32, WHITE)
        line(836)
        text('まずは、公式の紹介ページへ。', 880, 34, WHITE)
        text('www.kasai-solutions-inc.com', 951, 31, GOLD)
        text('/sengoku-vs/', 998, 31, JADE)
        text('任意の有料商品があります。', 1064, 25, MUTED, SANS)
    else:
        note='実ゲーム静止画｜撮影用デモ・Ver.5.9.11' if scene.get('screen') else '遊び方の案内（操作画面ではありません）'
        text(note, 854, 22, MUTED, SANS)
        line(903, '0x91c4b6@0.6')
        for i,value in enumerate(scene['body']):
            text(value, 944+i*49, 30, WHITE, SANS)
        text('基本プレイ無料・任意の有料商品あり', 1064, 24, MUTED, SANS)
    text('© KASAI SOLUTIONS', 1142, 20, MUTED, SANS)
    # A quiet editorial rule separates the caption from the copyright credit.
    box(52,1114,616,2,GOLD)
    duration=scene['seconds']
    source=f'gradients=s={W}x{H}:r={FPS}:c0=0x07151f:c1=0x19454a:x0=0:y0=0:x1=720:y1=1280:d={duration}:speed=0'
    cmd=['ffmpeg','-hide_banner','-loglevel','error','-y','-f','lavfi','-i',source]
    if scene.get('screen'):
        shot=DEST/'screenshots'/f"sengoku-vs-{scene['screen']}-20261127-raden.jpg"
        cmd += ['-loop','1','-framerate',str(FPS),'-i',str(shot)]
        crop=scene.get('crop')
        cropfilter=f'crop={crop[2]}:{crop[3]}:{crop[0]}:{crop[1]},' if crop else ''
        # The screenshot keeps its proportions and may be letterboxed in the frame.
        filtergraph=(f"[1:v]{cropfilter}scale=616:408:force_original_aspect_ratio=decrease:flags=lanczos,"
                     f"pad=616:408:(ow-iw)/2:(oh-ih)/2:0x0c202b,setsar=1[screen];"
                     f"[0:v][screen]overlay=52:422:shortest=1[base];[base]"+','.join(seq))
    else:
        filtergraph='[0:v]'+','.join(seq)
    filtergraph += f',fade=t=in:st=0:d=0.18,fade=t=out:st={duration-0.18}:d=0.18,format=yuv420p[v]'
    script=tmp/(scene['key']+'.ffmpeg')
    script.write_text(filtergraph,encoding='utf-8')
    cmd += ['-filter_complex_script',str(script),'-map','[v]','-t',str(duration),'-r',str(FPS),
            '-c:v','libx264','-preset','medium','-crf','20','-threads','2','-an',str(out)]
    run(cmd)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--proofs-dir',type=Path,default=Path(tempfile.gettempdir())/(STEM+'-qa'))
    args=parser.parse_args()
    args.proofs_dir.mkdir(parents=True,exist_ok=True)
    DEST.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='sengoku-invite-') as d:
        tmp=Path(d)
        segments=[]
        for i,scene in enumerate(SCENES):
            out=tmp/f'{i:02d}.mp4'
            render_scene(scene,out,tmp)
            segments.append(out)
            print(f'Rendered {scene["key"]}: {scene["seconds"]} seconds',flush=True)
        listing=tmp/'concat.txt'
        listing.write_text(''.join(f"file '{p}'\n" for p in segments))
        output=DEST/(STEM+'.mp4')
        run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',str(listing),
             '-i',str(ROOT/'assets/music/world-march.mp3'),'-map','0:v:0','-map','1:a:0','-t',str(LENGTH),
             '-c:v','copy','-c:a','aac','-b:a','128k','-ac','2','-ar','44100',
             '-af',f'volume=0.65,afade=t=in:st=0:d=0.6,afade=t=out:st={LENGTH-1.8}:d=1.8',
             '-movflags','+faststart','-metadata','title=戦国VS｜城下町から、仲間と天下へ。',
             '-metadata','comment=実ゲーム静止画は撮影用デモ・Ver.5.9.11。登録・交流の場面は説明図。',str(output)])
    cues=['WEBVTT','']
    t=0
    scene_records=[]
    for scene in SCENES:
        lines=['戦国VS',scene['kicker'],*scene['heading']]
        if scene.get('guide'): lines += [f'{a}：{b}' for a,b in scene['guide']]
        lines+=scene['body']
        if scene.get('closing'):
            lines += ['基本プレイ無料。インストール不要。PC・スマホ・タブレット対応。',
                      'https://www.kasai-solutions-inc.com/sengoku-vs/','任意の有料商品があります。']
        else:
            lines += ['実ゲーム静止画：撮影用デモ・Ver.5.9.11' if scene.get('screen') else '遊び方の案内。操作画面ではありません。',
                      '基本プレイ無料。任意の有料商品があります。']

        scene_records.append({**scene,'start':t,'end':t+scene['seconds'],'captions':lines})
        t += scene['seconds']
    readable_cues=[
        (0,5,['城下町から、仲間と天下へ。','日本語の戦国ブラウザゲーム「戦国VS」。','実ゲーム静止画は撮影用デモ・Ver.5.9.11。']),
        (5,11,['「端末だけで遊ぶ」から、','登録なしでCPU戦役を試せます。']),
        (11,16,['武将の能力と役目を見比べ、','軍団を編成して戦役を進めよう。']),
        (16,19,['仲間と遊ぶなら、ゲーム内の「交流」へ。','「初めての方」から新しく領主を登録。']),
        (19,22,['領主名を入力して接続すると、','領主同士の交流へ進めます。']),
        (22,28,['世界チャット、同盟、交易。','交易は相手の承認で成立します。']),
        (28,31,['基本プレイ無料・インストール不要。','PC・スマホ・タブレットで日本語プレイ。']),
        (31,34,['www.kasai-solutions-inc.com/sengoku-vs/','任意の有料商品があります。'])
    ]
    for start,end,lines in readable_cues:
        cues.extend([f'{timestamp(start)} --> {timestamp(end)}',*lines,''])
    (DEST/(STEM+'.vtt')).write_text('\n'.join(cues),encoding='utf-8')
    probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(output)],text=True))
    probe['format']['filename']=output.name
    poster=DEST/(STEM+'-poster.jpg')
    run(['ffmpeg','-hide_banner','-loglevel','error','-y','-ss','2','-i',str(output),
         '-frames:v','1','-q:v','2',str(poster)])
    sources=[]
    for key in ('town','map','officers'):
        p=DEST/'screenshots'/f'sengoku-vs-{key}-20261127-raden.jpg'
        sources.append({'path':str(p.relative_to(ROOT)),'sha256':digest(p),'captureVersion':SCREEN_VERSION,
                        'captureContext':'Released game interface, local demo progress at Kiyosu Castle; archival still capture.'})
    audio=ROOT/'assets/music/world-march.mp3'
    sources.append({'path':str(audio.relative_to(ROOT)),'sha256':digest(audio),'title':'旌旗越ゆる稜線',
                    'provenance':'Existing original score and recording documented in ARTWORK.md, assets/music/masters.json and tools/render-soundtrack.py.'})
    meta={'title':'戦国VS｜城下町から、仲間と天下へ。','createdDate':'2026-11-29','language':'ja',
          'purpose':'Introduce the no-registration CPU trial and the lord-registration route to online chat, alliances and trading.',
          'durationSeconds':float(probe['format']['duration']),'width':W,'height':H,'fps':FPS,
          'bytes':output.stat().st_size,'sha256':digest(output),'narration':False,
          'poster':{'path':str(poster.relative_to(ROOT)),'frameTimeSeconds':2,'width':W,'height':H,
                    'bytes':poster.stat().st_size,'sha256':digest(poster),
                    'source':'Unmodified frame extracted from the completed MP4.'},
          'musicVolumeMultiplier':0.65,'sourceImagesUnchanged':True,'gameplayRecording':False,
          'onlineScenes':'Editorial text explains supported features; no fabricated chat, player counts, or simulated game UI.',
          'sourceVersion':SCREEN_VERSION,'scenes':scene_records,'sources':sources,
          'factSources':['tools/share-page.cjs','tools/about-content.cjs','tools/press-content.cjs','social.js'],
          'ffprobe':{'format':probe['format'],'streams':probe['streams']},
          'publishing':'Not posted to any external platform by this script.'}
    (DEST/(STEM+'.json')).write_text(json.dumps(meta,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    for second in (2,8,13,19,25,31):
        target=args.proofs_dir/f'invite-{second:02d}s.jpg'
        run(['ffmpeg','-hide_banner','-loglevel','error','-y','-ss',str(second),'-i',str(output),'-frames:v','1','-q:v','2',str(target)])
    print(json.dumps({'output':str(output),'duration':meta['durationSeconds'],'bytes':meta['bytes'],'sha256':meta['sha256'],'proofs':str(args.proofs_dir)},ensure_ascii=False))

if __name__=='__main__':
    main()
