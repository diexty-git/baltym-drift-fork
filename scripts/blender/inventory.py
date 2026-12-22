"""Export the inventory of evaluated car meshes. Read-only for each .blend."""
import csv
from pathlib import Path

import bpy


def catalogue(directory):
    lines = []
    for tag in ('2105', '2106', '2104'):
        path = directory / f'VAZ-{tag}.blend'
        result = bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False)
        assert 'FINISHED' in result
        scene = bpy.context.scene
        scene.frame_set(1)
        graph = bpy.context.evaluated_depsgraph_get()
        count = triangles = 0
        for ob in sorted(scene.objects, key=lambda o: (o.users_collection[0].name, o.name)):
            if ob.type != 'MESH' or ob.name == 'Cyclorama':
                continue
            evaluated = ob.evaluated_get(graph)
            mesh = evaluated.to_mesh()
            try:
                mesh.calc_loop_triangles()
                n = len(mesh.loop_triangles)
                count += 1
                triangles += n
                lines.append([tag, ob.users_collection[0].name, ob.name,
                              ob.parent.name if ob.parent else '',
                              ', '.join(m.name for m in mesh.materials),
                              len(mesh.vertices), len(mesh.polygons), n, len(mesh.uv_layers)])
            finally:
                evaluated.to_mesh_clear()
        print(tag, count, triangles, flush=True)
    with (directory/'parts.csv').open('w', encoding='utf-8-sig', newline='') as f:
        table = csv.writer(f, lineterminator='\n')
        table.writerow(['ВАЗ','Коллекция','Объект','Родитель','Материал','Вершины','Грани','Треугольники','Карты UV'])
        table.writerows(lines)


if __name__ == '__main__':
    if not bpy.app.background or bpy.data.filepath:
        raise RuntimeError('Run on a new empty background instance')
    catalogue(Path(__file__).resolve().parents[2] / 'garage')
