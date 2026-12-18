"""Rebuild the female athlete from CC0 MakeHuman asset data.
Run with Blender --background --python build_model.py. No MakeHuman program code is used.
"""
import bpy, json, math, bmesh
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from pathlib import Path
from mathutils import Vector
ROOT=Path(__file__).resolve().parent
OUT=ROOT.parents[1]/'web/motion'
SRC=ROOT/'sources'
bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete(use_global=False)
verts=[];faces=[];groups={};g=''
for line in (SRC/'base.obj').read_text().splitlines():
 if line.startswith('v '):verts.append(Vector(tuple(map(float,line.split()[1:]))))
 elif line.startswith('g '):g=line[2:];groups[g]=set()
 elif line.startswith('f '):
  ids=[int(s.split('/')[0])-1 for s in line.split()[1:]];groups[g].update(ids)
  if g=='body':faces.append(ids)
for name,factor in [('asian-female-young.target',1),('universal-female-young-maxmuscle-averageweight.target',.78),('universal-female-young-averagemuscle-averageweight.target',.22)]:
 for line in (SRC/name).read_text().splitlines():
  if not line.strip() or line.startswith('#'):continue
  bits=line.split();verts[int(bits[0])]+=Vector(tuple(map(float,bits[1:])))*factor
body_ids=sorted(groups['body']);miny=min(verts[i].y for i in body_ids);maxy=max(verts[i].y for i in body_ids);scale=1.70/(maxy-miny)
# Native Blender Z-up, front -Y. Exporter produces standard glTF Y-up/front +Z.
verts=[Vector((v.x*scale,-v.z*scale,(v.y-miny)*scale+.022)) for v in verts]
rig_data=json.loads((SRC/'rig.json').read_text());weights=json.loads((SRC/'weights.json').read_text())['weights']
def point(spec):
 ids=groups.get(spec.get('cube_name','')) or spec.get('vertex_indices')
 if ids:return sum((verts[i] for i in ids),Vector())/len(ids)
 return Vector((0,0,.022))
arm=bpy.data.armatures.new('AthleteSkeleton');rig=bpy.data.objects.new('AthleteRig',arm);bpy.context.collection.objects.link(rig);bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
for name,spec in rig_data.items():
 b=arm.edit_bones.new(name);b.head=point(spec['head']);b.tail=point(spec['tail']);b.roll=spec.get('roll',0)
 if (b.head-b.tail).length<.002:b.tail=b.head+Vector((0,0,.05))
for name,spec in rig_data.items():
 if spec['parent']:arm.edit_bones[name].parent=arm.edit_bones[spec['parent']]
bpy.ops.object.mode_set(mode='OBJECT')
mat_cache={}
def mat(name,color,rough=.5,metal=.0):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True;p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*color,1);p.inputs['Roughness'].default_value=rough;p.inputs['Metallic'].default_value=metal;mat_cache[name]=m;return m
skin=(.48,.34,.265);cloth=(.045,.058,.075);pants=(.071,.084,.105);coral=(.95,.24,.12)
for name,c,r in [('Skin',skin,.49),('Shoulders',skin,.49),('Arms',skin,.5),('Core',skin,.5),('Chest',cloth,.65),('Back',cloth,.65),('Glutes',pants,.65),('Quadriceps',pants,.65),('Hamstrings',pants,.65),('Calves',pants,.65),('Leggings',pants,.65),('Waistband',(.035,.045,.06),.7),('CoralTrim',coral,.44),('Shoes',(.06,.075,.09),.6),('Soles',(.64,.65,.62),.75),('Hair',(.025,.019,.016),.6),('HairLight',(.045,.032,.025),.52),('Eyes',(.42,.40,.36),.3),('Iris',(.025,.02,.018),.3)]:mat(name,c,r)
remap={old:i for i,old in enumerate(body_ids)}
mesh=bpy.data.meshes.new('FemaleAthleteSurface');mesh.from_pydata([verts[i] for i in body_ids],[],[[remap[i] for i in f] for f in faces]);mesh.update();body=bpy.data.objects.new('FemaleAthlete',mesh);bpy.context.collection.objects.link(body)
for m in mat_cache.values():body.data.materials.append(m)
matidx={n:i for i,n in enumerate(mat_cache)}
for p in mesh.polygons:
 p.material_index=matidx['Skin'];p.use_smooth=True
for name,items in weights.items():
 vg=body.vertex_groups.new(name=name)
 for old,w in items:
  if old in remap and w>0:vg.add([remap[old]],w,'REPLACE')
# One subdivision before skinning preserves human topology and a smooth silhouette.
bpy.context.view_layer.objects.active=body;body.select_set(True);rig.select_set(False)
sub=body.modifiers.new('Surface refinement','SUBSURF');sub.levels=1;bpy.ops.object.modifier_apply(modifier=sub.name)
mod=body.modifiers.new('Human skinning','ARMATURE');mod.object=rig;body.parent=rig
# Actual fitted clothing meshes, with exact cut boundaries and inherited skin weights.
bm=bmesh.new();bm.from_mesh(body.data)
bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.calc_center_median().z<.115],context='FACES')
bm.to_mesh(body.data);bm.free();body.data.update()
def cut_clothing(name,lo,hi,material,offset):
 o=body.copy();o.data=body.data.copy();o.name=name;bpy.context.collection.objects.link(o);o.modifiers.clear()
 bm=bmesh.new();bm.from_mesh(o.data)
 bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),dist=.00001,plane_co=(0,0,hi),plane_no=(0,0,1),clear_outer=True)
 bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),dist=.00001,plane_co=(0,0,lo),plane_no=(0,0,1),clear_inner=True)
 bmesh.ops.delete(bm,geom=[f for f in bm.faces if abs(f.calc_center_median().x)>.285],context='FACES')
 bm.normal_update()
 for v in bm.verts:v.co+=v.normal*offset
 bm.to_mesh(o.data);bm.free();o.data.materials.clear();o.data.materials.append(mat_cache[material])
 for f in o.data.polygons:f.material_index=0;f.use_smooth=True
 mod=o.modifiers.new('Cloth skinning','ARMATURE');mod.object=rig
 return o
cut_clothing('CompressionLeggings',.117,.985,'Leggings',.004)
cut_clothing('FittedWaistband',.947,.986,'Waistband',.006)
# Torso garment is a continuous fitted surface, not per-face painted ragged edges.
bvh=BVHTree.FromPolygons([v.co for v in body.data.vertices],[list(p.vertices) for p in body.data.polygons])
kd=KDTree(len(body.data.vertices))
for v in body.data.vertices:kd.insert(v.co,v.index)
kd.balance()
def weighted_surface(name,vv,ff,material):
 me=bpy.data.meshes.new(name);me.from_pydata(vv,[],ff);me.update();o=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(o);o.data.materials.append(mat_cache[material]);o.parent=rig
 for vg in body.vertex_groups:o.vertex_groups.new(name=vg.name)
 for i,p in enumerate(vv):
  _,idx,_=kd.find(Vector(p))
  for g in body.data.vertices[idx].groups:o.vertex_groups[g.group].add([i],g.weight,'REPLACE')
 for f in me.polygons:f.use_smooth=True
 mod=o.modifiers.new('Garment skinning','ARMATURE');mod.object=rig;return o
vv=[];ff=[];N=96;M=18
for j in range(M):
 for i in range(N):
  t=math.tau*i/N;d=Vector((math.cos(t),math.sin(t),0));top=1.325-.018*max(0,-math.sin(t))
  z=1.165+(top-1.165)*j/(M-1);hit,normal,_,_=bvh.ray_cast(Vector((0,0,z)),d,.35)
  if hit is None:hit=Vector((.15*math.cos(t),.10*math.sin(t),z));normal=d
  hit.x=max(-.155,min(.155,hit.x));vv.append(hit+normal*.006)
for j in range(M-1):
 for i in range(N):ff.append((j*N+i,j*N+(i+1)%N,(j+1)*N+(i+1)%N,(j+1)*N+i))
weighted_surface('PerformanceSportsTop',vv,ff,'Chest')
weighted_surface('SportTopCoralHem',[(v.x*1.006,v.y*1.006,v.z) for v in vv[:2*N]],ff[:N],'CoralTrim')
for sign in [-1,1]:
 vv=[];ff=[];pts=[(.105,-.125,1.305),(.105,-.11,1.35),(.105,-.07,1.39),(.105,-.02,1.405),(.105,.035,1.385),(.105,.075,1.35),(.105,.09,1.315)]
 dense=[]
 for j in range(len(pts)-1):
  for k in range(5):
   t=k/5;dense.append(tuple(pts[j][i]*(1-t)+pts[j+1][i]*t for i in range(3)))
 dense.append(pts[-1]);pts=dense
 for x,y,z in pts:
  for dx in [-.021,.021]:
   ref=Vector((sign*x+dx,y,z));hit,normal,_,_=bvh.find_nearest(ref);vv.append(hit+normal*.009)
 for j in range(len(pts)-1):ff.append((j*2,j*2+1,j*2+3,j*2+2))
 o=weighted_surface('SportTopStrap',vv,ff,'Chest');so=o.modifiers.new('Fabric thickness','SOLIDIFY');so.thickness=.004
 bpy.context.view_layer.objects.active=o;bpy.ops.object.modifier_apply(modifier=so.name)
# Attach accessory meshes with rigid weights, allowing them to follow the same skeleton.
def bind(obj,bone):
 vg=obj.vertex_groups.new(name=bone);vg.add(list(range(len(obj.data.vertices))),1,'REPLACE');mod=obj.modifiers.new('Skeleton','ARMATURE');mod.object=rig;obj.parent=rig
 for p in obj.data.polygons:p.use_smooth=True
 return obj
def ellipsoid(name,center,sc,material,bone,seg=32,rings=20):
 bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=rings,location=center);o=bpy.context.object;o.name=name;o.scale=sc;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);o.data.materials.append(mat_cache[material]);return bind(o,bone)
# Hair cap is a fitted scalp surface, plus a closed sculpted ponytail and subtle strands.
capverts=[];capfaces=[];lookup={}
for p in body.data.polygons:
 q=p.center
 if q.z < 1.59 + .40*max(0,-q.y-.025):continue
 if q.z<1.625 and q.y<-.055:continue
 for old in p.vertices:
  if old not in lookup:
   v=body.data.vertices[old];lookup[old]=len(capverts);capverts.append(v.co+v.normal*.008)
 capfaces.append([lookup[i] for i in p.vertices])
hm=bpy.data.meshes.new('ScalpHair');hm.from_pydata(capverts,[],capfaces);hm.update();hair=bpy.data.objects.new('ScalpHair',hm);bpy.context.collection.objects.link(hair);hair.data.materials.append(mat_cache['Hair']);bind(hair,'head')
solid=hair.modifiers.new('Hair thickness','SOLIDIFY');solid.thickness=.004
bpy.context.view_layer.objects.active=hair;bpy.ops.object.modifier_apply(modifier=solid.name)
# Ponytail follows a smooth tapered spline-like loft, rather than separate visible spheres.
def loft(name,pts,radii,material,bone):
 vv=[];ff=[];n=24
 for j,(pt,r) in enumerate(zip(pts,radii)):
  for i in range(n):
   a=i*math.tau/n;vv.append((pt[0]+r*math.cos(a),pt[1]+r*.62*math.sin(a),pt[2]))
 for j in range(len(pts)-1):
  for i in range(n):ff.append((j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i))
 ff.append(tuple(range(n-1,-1,-1)));ff.append(tuple((len(pts)-1)*n+i for i in range(n)))
 me=bpy.data.meshes.new(name);me.from_pydata(vv,[],ff);me.update();o=bpy.data.objects.new(name,me);bpy.context.collection.objects.link(o);o.data.materials.append(mat_cache[material]);return bind(o,bone)
loft('Ponytail',[(0,.075,1.665),(.008,.105,1.63),(.012,.14,1.58),(.008,.155,1.51),(0,.145,1.44),(-.018,.12,1.40)],[.034,.04,.034,.026,.018,.002],'Hair','head')
ellipsoid('HairTie',(0,.10,1.63),(.042,.028,.012),'CoralTrim','head')
for side in ['l','r']:
 c=point({'cube_name':f'joint-{side}-eye'});ellipsoid('Eye_'+side,c,(.012,.011,.0095),'Eyes','head')
 ellipsoid('Iris_'+side,c+Vector((0,-.0092,.0006)),(.0052,.0027,.005),'Iris','head')
 # Closed sculpted trainers with rounded toe boxes and contrast soles.
 ankle=point({'cube_name':f'joint-{side}-ankle'});cx=ankle.x
 vv=[];ff=[];N=32
 sections=[(.035,.057,.018,.035),(.005,.073,.037,.065),(-.04,.073,.047,.063),(-.10,.064,.051,.048),(-.16,.052,.049,.036),(-.205,.043,.034,.025),(-.227,.039,.004,.014)]
 for y,zc,rx,rz in sections:
  for k in range(N):
   t=math.tau*k/N;vv.append((cx+rx*math.cos(t),y,zc+rz*math.sin(t)))
 for j in range(len(sections)-1):
  for k in range(N):ff.append((j*N+k,j*N+(k+1)%N,(j+1)*N+(k+1)%N,(j+1)*N+k))
 ff.append(tuple(range(N-1,-1,-1)));ff.append(tuple((len(sections)-1)*N+k for k in range(N)))
 me=bpy.data.meshes.new('TrainingSneaker');me.from_pydata(vv,[],ff);me.update();o=bpy.data.objects.new('TrainingSneaker_'+side,me);bpy.context.collection.objects.link(o);o.data.materials.append(mat_cache['Shoes']);bind(o,'foot_'+side)
 # Sole mirrors the shoe footprint and covers the bottom continuously.
 ellipsoid('Outsole_'+side,(cx,-.086,.022),(.052,.133,.018),'Soles','foot_'+side)
 for k in range(4):
  y=-.048-k*.023
  o=ellipsoid('Lace_'+side+str(k),(cx,y,.126-k*.01),(.030,.004,.003),'Soles','foot_'+side,16,8)
# Fine brows and hair ridges add natural facial/hairstyle definition.
def curve_mesh(name,points,radius,material,bone):
 cu=bpy.data.curves.new(name,'CURVE');cu.dimensions='3D';cu.bevel_depth=radius;cu.bevel_resolution=2;cu.resolution_u=8
 sp=cu.splines.new('BEZIER');sp.bezier_points.add(len(points)-1)
 for b,p in zip(sp.bezier_points,points):b.co=p;b.handle_left_type='AUTO';b.handle_right_type='AUTO'
 o=bpy.data.objects.new(name,cu);bpy.context.collection.objects.link(o);o.data.materials.append(mat_cache[material]);bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o;bpy.ops.object.convert(target='MESH');return bind(bpy.context.object,bone)
for side in ['l','r']:
 c=point({'cube_name':f'joint-{side}-eye'});sgn=1 if side=='l' else -1
 curve_mesh('Brow_'+side,[(c.x-sgn*.014,c.y-.009,c.z+.012),(c.x,c.y-.012,c.z+.016),(c.x+sgn*.016,c.y-.006,c.z+.014)],.0017,'Hair','head')
for k in range(-6,7):
 x=k*.009;pp=[(x,-.072,1.664-abs(k)*.002),(x*1.08,-.028,1.723-abs(k)*.003),(x*.93,.045,1.716-abs(k)*.003),(x*.60,.077,1.674)];fitted=[]
 for p in pp:
  hit,n,_,_=bvh.find_nearest(Vector(p));fitted.append(hit+n*.010)
 curve_mesh('HairStrand',fitted,.00065,'HairLight','head')
# Machine-readable rest joints for exact world-space pose construction.
meta={}
for b in arm.bones:
 meta[b.name]={'head':[b.head_local.x,b.head_local.z,-b.head_local.y],'tail':[b.tail_local.x,b.tail_local.z,-b.tail_local.y],'parent':b.parent.name if b.parent else None}
OUT.mkdir(parents=True,exist_ok=True);(OUT/'athlete-rig.json').write_text(json.dumps(meta,separators=(',',':')))
# Keep .blend authoring metadata in the ignored build tree.
local = ROOT.parents[1] / 'build' / 'editor'
local.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=str(local / 'female-athlete.blend'))
base = ROOT.parent / 'portrait' / 'base' / 'female-athlete.glb'
base.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(base),export_format='GLB',export_yup=True,export_animations=False,export_apply=True,export_materials='EXPORT',export_skins=True,export_extras=True)
print('EXPORTED',base,len(body.data.vertices),len(body.data.polygons))
