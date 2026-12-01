"""Refine the 7 pond fish GLB models with Catmull-Clark subdivision and smooth shading
while preserving rigged armatures, skin weights, material assignments, and swim animations."""
import bpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
FISH_DIR = ROOT / 'assets' / 'garden' / 'quaternius' / 'library' / 'fish-variants'
IDS = ['kohaku', 'sanke', 'ogon', 'ryukin', 'guppy', 'betta', 'angel']


def refine_one(path: Path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(path))

    for obj in list(bpy.data.objects):
        if obj.type != 'MESH':
            continue
        bpy.context.view_layer.objects.active = obj
        # Weld split/non-manifold vertices first so Catmull-Clark subdivides a watertight mesh with zero gaps.
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.remove_doubles(threshold=0.0005)
        bpy.ops.object.mode_set(mode='OBJECT')

        # Apply Catmull-Clark subdivision (1 level) before armature deformation so
        # body contours and flowing fins become sleek while staying under 10k tris.
        sub = obj.modifiers.new(name='SubsurfRefine', type='SUBSURF')
        sub.subdivision_type = 'CATMULL_CLARK'
        sub.levels = 1
        sub.render_levels = 1
        sub.uv_smooth = 'PRESERVE_BOUNDARIES'
        # Move subsurf above any Armature modifier so skin weights interpolate cleanly.
        while obj.modifiers[0] != sub:
            bpy.ops.object.modifier_move_up(modifier=sub.name)
        bpy.ops.object.modifier_apply(modifier=sub.name)

        # Smooth shading across body and fins for organic storybook silhouette.
        mesh = obj.data
        mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
        mesh.update()

        # Slightly polish material roughness so koi patterns gleam underwater.
        for mat in mesh.materials:
            if not mat or not mat.use_nodes:
                continue
            bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if bsdf:
                bsdf.inputs['Roughness'].default_value = min(0.38, bsdf.inputs['Roughness'].default_value)

    # Export back to GLB preserving armature and animation clips.
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format='GLB',
        export_animations=True,
        export_skins=True,
        export_normals=True,
        export_materials='EXPORT',
    )


def main():
    for fid in IDS:
        p = FISH_DIR / f'{fid}.glb'
        if not p.exists():
            raise FileNotFoundError(p)
        refine_one(p)
        print(f'Refined {p.name}: {p.stat().st_size} bytes')


if __name__ == '__main__':
    main()
