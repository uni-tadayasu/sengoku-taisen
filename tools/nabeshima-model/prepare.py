"""Extract only the known source asset and losslessly recode its normal atlas."""
import hashlib,json,os,pathlib,struct
from PIL import Image
source=pathlib.Path(os.environ['NABESHIMA_MODEL_SOURCE'])
work=pathlib.Path(os.environ['NABESHIMA_MODEL_WORKDIR'])
b=source.read_bytes()
expected='c9c121a86371e92cf47de494e227051883ee33ac9cbb59442695353b4016ad8e'
if hashlib.sha256(b).hexdigest()!=expected:raise ValueError('Expected the original uploaded nabejima.glb; source SHA-256 differs')
if struct.unpack('<III',b[:12])!=(0x46546c67,2,len(b)):raise ValueError('Invalid original GLB')
n=struct.unpack('<I',b[12:16])[0];doc=json.loads(b[20:20+n]);binary=memoryview(b)[28+n:]
(work/'model.json').write_text(json.dumps(doc,ensure_ascii=False,indent=2))
names=['japanese_noble_3d_model_basecolor.jpg','japanese_noble_3d_model_rm.jpg','japanese_noble_3d_model_normal.png']
for image,name in zip(doc['images'],names,strict=True):
 v=doc['bufferViews'][image['bufferView']];offset=v.get('byteOffset',0)
 (work/name).write_bytes(binary[offset:offset+v['byteLength']])
normal=Image.open(work/names[2]).convert('RGB');target=work/'normal-lossless.webp'
normal.save(target,lossless=True,exact=True,method=6)
if Image.open(target).convert('RGB').tobytes()!=normal.tobytes():raise ValueError('Normal atlas pixels changed')
print('Source SHA-256 and lossless normal texture verified')
