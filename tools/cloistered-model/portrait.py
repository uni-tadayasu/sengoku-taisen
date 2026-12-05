"""Render transparent character posters from the prepared GLB using Blender."""
import bpy, math, pathlib, sys
from mathutils import Vector

source, output = sys.argv[sys.argv.index('--') + 1:]
destination = pathlib.Path(output)
destination.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(pathlib.Path(source).resolve()))
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 64
scene.cycles.use_denoising = False
scene.render.resolution_x = 960
scene.render.resolution_y = 1408
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'Medium High Contrast'
scene.view_settings.exposure = 0
scene.view_settings.gamma = 1
world = bpy.data.worlds.new('Portrait world')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (.55, .62, .7, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = .55
scene.world = world

def aim(obj, at):
    obj.rotation_euler = (Vector(at) - obj.location).to_track_quat('-Z', 'Y').to_euler()

bpy.ops.object.camera_add(location=(0, -2.05, .52))
camera = bpy.context.object
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 1.1
aim(camera, (0, 0, .5))
scene.camera = camera
for name, location, energy, color, size in [
    ('Key',(-1.3,-1.8,2.1),100,(1,.94,.84),2.4),
    ('Fill',(1.6,-.8,1.2),55,(.84,.9,1),2.0),
    ('Rim',(.5,1.1,1.9),75,(1,.91,.76),1.8),
]:
    data = bpy.data.lights.new(name,'AREA')
    data.energy, data.color, data.shape, data.size = energy,color,'DISK',size
    obj = bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    obj.location = location
    aim(obj,(0,0,.55))
scene.render.filepath = str(destination/'cloistered-emperor.png')
bpy.ops.render.render(write_still=True)
