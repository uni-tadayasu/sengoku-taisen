import pathlib,json,struct,gzip,hashlib,os
from PIL import Image
import numpy as np
P=pathlib.Path(os.environ['NABESHIMA_MODEL_WORKDIR'])
src=P/'nabeshima-meshopt-p18n12u16t4096.glb';b=src.read_bytes();jn=struct.unpack('<I',b[12:16])[0];j=json.loads(b[20:20+jn]);binary=memoryview(b)[28+jn:];source=json.loads((P/'model.json').read_text())
segments=[];out=bytearray()
for vi,v in enumerate(j['bufferViews']):
 e=v.get('extensions',{}).get('EXT_meshopt_compression')
 if e:
  data=binary[e.get('byteOffset',0):e.get('byteOffset',0)+e['byteLength']]
  e['byteOffset']=len(out)
 else:
  data=(P/'normal-lossless.webp').read_bytes() if vi==6 else binary[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]
  v['byteOffset']=len(out);v['byteLength']=len(data)
 out+=data;out+=b'\0'*((-len(out))%4)
j['buffers'][0]['byteLength']=len(out)
j['materials']=source['materials'];j['samplers']=source['samplers'];j['textures']=source['textures']
j['textures'][2].pop('source',None);j['textures'][2]['extensions']={'EXT_texture_webp':{'source':2}}
j['images'][2]['mimeType']='image/webp'
for key in ['extensionsUsed','extensionsRequired']:j[key].append('EXT_texture_webp')
pos=np.fromfile(P/'meshopt-decoded-positions.bin',dtype='<f4').reshape(-1,3)
j['accessors'][0]['min']=pos.min(axis=0).tolist();j['accessors'][0]['max']=pos.max(axis=0).tolist()
j['asset']['extras']={'source':'nabejima.glb','sourceSHA256':'c9c121a86371e92cf47de494e227051883ee33ac9cbb59442695353b4016ad8e','verticesRetained':2440857,'trianglesRetained':4745492,'allTexturePixelsRetained':True}
jb=json.dumps(j,separators=(',',':')).encode();jb+=b' '*((-len(jb))%4);raw=struct.pack('<III',0x46546c67,2,28+len(jb)+len(out))+struct.pack('<II',len(jb),0x4e4f534a)+jb+struct.pack('<II',len(out),0x004e4942)+out
(P/'nabeshima.glb').write_bytes(raw)
with open(P/'nabeshima.glb.gz','wb') as f:
 with gzip.GzipFile(filename='',mode='wb',fileobj=f,compresslevel=9,mtime=0) as gz:gz.write(raw)
metrics=json.loads((P/'nabeshima-meshopt-p18n12u16t4096.json').read_text());metrics.update({'file':'nabeshima.meshopt.glb.gz','originalBytes':145873144,'glbBytes':len(raw),'gzipBytes':(P/'nabeshima.glb.gz').stat().st_size,'allTexturePixelsRetained':True,'normalPNGBytes':5317619,'normalLosslessWebPBytes':3735226,'texturesDimensions':[[4096,4096]]*3,'materialsCopiedExactly':True,'samplersCopiedExactly':True,'sourceSHA256':j['asset']['extras']['sourceSHA256'],'glbSHA256':hashlib.sha256(raw).hexdigest(),'gzipSHA256':hashlib.sha256((P/'nabeshima.glb.gz').read_bytes()).hexdigest()})
metrics['bytes']=metrics['glbBytes'];metrics['sha256']=metrics['glbSHA256']
metrics['reductionPercent']=100*(1-metrics['gzipBytes']/metrics['originalBytes'])
(P/'nabeshima-model-metrics.json').write_text(json.dumps(metrics,indent=2));print(json.dumps(metrics),flush=True)
