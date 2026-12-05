"""Recode the three embedded PBR atlases to the character transfer budget."""
import pathlib, sys
from PIL import Image

work = pathlib.Path(sys.argv[1])
for index, quality in enumerate([92, 88, 94]):
    image = Image.open(work / ('source-' + str(index))).convert('RGB')
    image = image.resize((2048, 2048), Image.Resampling.LANCZOS)
    image.save(work / ('texture-' + str(index) + '.webp'), quality=quality, method=6)
