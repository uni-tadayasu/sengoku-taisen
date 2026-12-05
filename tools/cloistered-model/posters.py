"""Make the three game-size posters from the transparent Blender render."""
import pathlib, sys
from PIL import Image

work, destination = map(pathlib.Path, sys.argv[1:])
destination.mkdir(parents=True, exist_ok=True)
image = Image.open(work/'cloistered-emperor.png').convert('RGBA')
image.resize((480,704),Image.Resampling.LANCZOS).save(destination/'cloistered-emperor.webp',quality=92,method=6)
image.resize((128,192),Image.Resampling.LANCZOS).save(destination/'cloistered-emperor-sortie.webp',quality=88,method=6)
image.crop((280,45,680,445)).resize((112,112),Image.Resampling.LANCZOS).save(destination/'cloistered-emperor-thumb.webp',quality=90,method=6)
