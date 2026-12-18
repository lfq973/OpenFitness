#!/usr/bin/env python3
"""Bake paired exercise portraits. All design coordinates are in millimetres."""
from math import atan2, cos, sin, radians, tau, sqrt, exp, pi
from pathlib import Path
from model import Model
from trim import trim, head_weight

HERE = Path(__file__).resolve().parent
WEB = HERE.parents[1] / 'web'
HOME = 'female-athlete.glb'
STUDIO = 'athlete-full.glb'


def clamp(x):
    return max(0., min(x, 1.))


def smooth(a, b, x):
    t = clamp((x-a)/(b-a))
    return t*t*(3-2*t)


def mix(a, b, t):
    return tuple(x+(y-x)*t for x,y in zip(a,b))


def mul(a, t):
    return tuple(x*t for x in a)


def sub(a, b):
    return tuple(x-y for x,y in zip(a,b))


def cross(a,b):
    x,y,z = a
    i,j,k = b
    return y*k-z*j, z*i-x*k, x*j-y*i


def unit(v):
    d = sqrt(sum(x*x for x in v))
    return mul(v,1/d) if d else (0.,1.,0.)


def spline(points, t):
    """Cubic Hermite with a specified coordinate at each control point."""
    if t <= points[0][0]:
        return points[0][1]
    for i in range(1,len(points)):
        b,q = points[i]
        if t <= b:
            a,p = points[i-1]
            x,y = points[max(0,i-2)]
            z,w = points[min(len(points)-1,i+1)]
            s = (t-a)/(b-a)
            return p + (q-p)*s*s*(3-2*s) + s*(1-s)*(b-a)*((1-s)*(q-y)/(b-x)-s*(w-p)/(z-a))
    return points[-1][1]


def sculpt(p, male):
    x,y,z = p
    a = abs(x)
    # Slight lift at the mouth corners. Preserve the eyelid openings.
    if z>125:
        y += (2.0 if male else 3.5)*smooth(8,24,a)*exp(-((y-1538)/10)**2-((a-23)/15)**2)
    if not male:
        return x*(1-.032*exp(-((y-1535)/34)**2)*smooth(52,98,z)),y,z
    # Wider jaw, more defined chin and supraorbital ridge on the larger frame.
    face = smooth(51,110,z)
    jaw = exp(-((y-1530)/42)**2)
    sx = 1.04 + .113*jaw*smooth(27,82,z) + .046*exp(-((y-1511)/20)**2)*face
    brow = exp(-((y-1628)/12)**2 - ((a-29)/30)**2)
    nose = exp(-((y-1578)/19)**2 - (x/12)**2)
    chin = exp(-((y-1511)/16)**2 - (x/28)**2)
    depth = z*1.08-82 + face*(3.5*brow + 3.2*nose + 4.2*chin)
    sx += .045*smooth(64,85,a)
    height = 1550 + (y-1485)*1.06 - 2.5*face*jaw
    # Transition to an elliptical neck section behind the jaw.
    a = atan2(x,z-31)
    base = (49*sin(a),height,54*cos(a)-43+.37*(y-1485))
    join = max(smooth(1485,1525,y),smooth(82,105,z))
    return mix(base, (x*sx,height,depth), join)


def tone(p, male):
    x,y,z = p
    x = abs(x)
    color = (.378,.268,.216) if male else (.48,.34,.265)
    if male:
        color = mix((.367,.283,.233),color,smooth(1487,1538,y))
    if y<1498 or z<78:
        return color
    def g(a,b,w,h):
        return exp(-((x-a)/w)**2-((y-b)/h)**2)
    color = mix(color,(.48,.17,.117),.18*g(42,1584,20,19))
    color = mix(color,(.19,.082,.061),.31*g(31,1615,21,7)+.38*g(12,1564,8,3))
    color = mix(color,(.052,.027,.022),.75*g(32,1613,15,1.7))
    # Shading follows the parted lip contour, including a tapered cupid's bow.
    d = y - (1538.2 - 1.1*exp(-((x-11)/7)**2))
    h = 6.4 - 3.6*(x/24)**2 + (1.1*g(6,1543,4,9) if d>0 else 0)
    lip = (1-smooth(h-1.6,h+1.5,abs(d)))*(1-smooth(17,24,x))*smooth(135,142,z)
    color = mix(color,(.36,.127,.099) if male else (.485,.139,.112),lip*(.65 if male else .82))
    return mix(color,(.092,.024,.019),.82*exp(-(d/1.4)**2)*(1-smooth(18,27,x)))


class Surface:
    def __init__(self):
        self.points, self.colors, self.faces = [], [], []
        self.fitted = {}

    def point(self,p,c):
        self.points.append(p)
        self.colors.append(c)
        return len(self.points)-1

    def rows(self, rings, flip=False):
        for a,b in zip(rings,rings[1:]):
            for j in range(len(a)):
                t1,t2 = (a[j-1],a[j],b[j]),(a[j-1],b[j],b[j-1])
                self.faces.extend((t1[::-1],t2[::-1]) if flip else (t1,t2))

    def write(self, model, name, male, rough=.6):
        g = model.g
        p = [self.fitted[i] if i in self.fitted else sculpt(v,male) for i,v in enumerate(self.points)]
        normals = [[0.,0.,0.] for _ in p]
        for a,b,c in self.faces:
            n = cross(sub(p[b],p[a]),sub(p[c],p[a]))
            for i in (a,b,c):
                for k in range(3):
                    normals[i][k] += n[k]
        j = model.bones.index('head')
        k = model.bones.index('neck') if male else 0
        chest = model.bones.index('chest') if male else 0
        def blend(x,y,z):
            if not male or name != 'PortraitSkin':
                return (1.,0.,0.,0.)
            h = max(head_weight(y/1000),smooth(10,42,z)*smooth(1550,1566,y))
            n = (1-h)*smooth(1470,1535,y)
            return (h,n,1-h-n,0.)
        weights = [blend(*v) for v in p]
        attrs = {
            'POSITION': model.add((mul(v,.001) for v in p),'VEC3'),
            'NORMAL': model.add(map(unit,normals),'VEC3'),
            'JOINTS_0': model.add([(j,k,chest,0)]*len(p),'VEC4',5121),
            'WEIGHTS_0': model.add(weights,'VEC4'),
            'COLOR_0': colors(model,self.colors),
        }
        idx = model.add(((i,) for tri in self.faces for i in tri),'SCALAR',5123)
        mat = dict(name=name,doubleSided=True,pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=rough))
        g['materials'].append(mat)
        prim = dict(attributes=attrs,indices=idx,material=len(g['materials'])-1)
        g['meshes'].append(dict(name=name,primitives=[prim]))
        g['nodes'].append(dict(name=name,mesh=len(g['meshes'])-1,skin=0))
        model.root['children'].append(len(g['nodes'])-1)


def colors(model, rgb):
    a = model.add(((*[round(255*clamp(c)) for c in col],255) for col in rgb),'VEC4',5121)
    model.g['accessors'][a]['normalized'] = True
    return a


def collar(head, boundary):
    # Loft from the planar cut to an anatomical neck envelope. Two low
    # ridges run diagonally from the mastoids towards the collarbones.
    base = sorted(boundary, key=lambda i: atan2(head.points[i][0],head.points[i][2]-31))
    top = [sculpt(head.points[i],True) for i in base]
    rings = [base]
    for dy in [3,6,10,15,20,25,30,35,40,45,50,55,60,65,70,75,80,85,95,110,120]:
        u = dy/120
        ring = []
        for x,y,z in top:
            a = atan2(x/49,(z+43)/54)
            w = smooth(0,68,dy)
            bottom = smooth(68,120,dy)
            ridge = 3.1*exp(-((abs(a)-1.37+1.47*u)/.24)**2)*sin(pi*u)
            rx = 49+16*w-24*bottom + ridge
            rz = 54+10*w-18*bottom + ridge
            cx = rx*sin(a)
            cz = rz*cos(a)-43-17*(1-(1-u)**2.5)
            coord = (cx,1550-dy,cz)
            idx = head.point(coord,(.367,.283,.233))
            head.fitted[idx] = coord
            ring.append(idx)
        rings.append(ring)
    head.rows(rings,True)


def faces(model):
    m = next(n for n in model.g['nodes'] if n['name']=='FemaleAthlete')
    p = model.g['meshes'][m['mesh']]['primitives'][0]
    points = [mul(v,1000) for v in model.acc(p['attributes']['POSITION'])]
    # Same topology for both profiles. Only include the head and a short collar.
    indices = [i for i, in model.acc(p['indices'])]
    head = Surface()
    used, edges = {}, {}
    for k in range(0,len(indices),3):
        ids = indices[k:k+3]
        if max(points[i][1] for i in ids)<1485:
            continue
        poly = []
        for i,j in zip(ids,ids[1:]+ids[:1]):
            a,b = points[i],points[j]
            if a[1] >= 1485:
                if i not in used:
                    used[i] = head.point(a,tone(a,True))
                poly.append(used[i])
            if (a[1] >= 1485) != (b[1] >= 1485):
                edge = tuple(sorted((i,j)))
                if edge not in edges:
                    x,_,z = mix(a,b,(1485-a[1])/(b[1]-a[1]))
                    edges[edge] = head.point((x,1485,z),tone((x,1485,z),True))
                poly.append(edges[edge])
        for i in range(1,len(poly)-1):
            head.faces.append((poly[0],poly[i],poly[i+1]))
    collar(head,edges.values())
    p['attributes']['POSITION'] = model.add((mul(sculpt(v,False),.001) for v in points),'VEC3')
    # The player combines facial shading with its per-exercise muscle heat map.
    p['attributes']['COLOR_0'] = colors(model,(tone(v,False) for v in points))
    return head


def eyes():
    """Sclera, limbal ring, iris, pupil and a small highlight in a single draw."""
    s = Surface()
    for side in [-1,1]:
        x0,y0 = side*31.6,1610.55
        rings = []
        for r in [.001,1.,2.25,2.55,2.85,3.6,4.55,5.,5.52,5.95,6.35,7.2,8.5,10.,11.5,12.9,14.2,15.0]:
            ring = []
            for j in range(44):
                a = j*tau/44
                x,y = r*cos(a), r*sin(a)
                z = 125.+15.25*sqrt(max(0,1-(r/15.2)**2)) - side*x*.08
                c = (.34,.314,.29)
                if r<=5.95:
                    c = (.014,.009,.008)
                    if 2.55<r<5.52:
                        c = mul((.061,.031,.017),1+.23*cos(23*a)-.47*sin(a))
                    if r<=2.55:
                        c = (.004,.004,.005)
                ring.append(s.point((x0+x,y0+y,z),c))
            rings.append(ring)
        s.rows(rings,True)
        glint = []
        for r,z in [(.01,141.30),(.78,141.1),(1.,140.2)]:
            glint.append([s.point((x0-1.65+r*cos(j*tau/12),y0+1.2+r*sin(j*tau/12),z),(.86,.84,.78)) for j in range(12)])
        s.rows(glint,True)
    return s


def brows(head,male):
    # Sample the skin at each point to keep the brow sitting directly on the
    # forehead even where the surface curves away sharply towards the temples.
    s = Surface()
    triangles = []
    for a,b,c in head.faces:
        x,y,z = head.points[a]
        if a not in head.fitted and 1609<y<1644 and z>97 and x>0:
            triangles.append((head.points[a],head.points[b],head.points[c]))
    def project(u,v):
        for (x,y,z),(a,b,c),(e,f,g) in triangles:
            d = (b-f)*(x-e)+(e-a)*(y-f)
            if abs(d)<1e-8:
                continue
            t = ((b-f)*(u-e)+(e-a)*(v-f))/d
            r = ((f-y)*(u-e)+(x-e)*(v-f))/d
            if min(t,r,1-t-r)>-.0001:
                return g+t*(z-g)+r*(c-g)
        raise ValueError((u,v))
    for side in [-1,1]:
        rings = []
        for i in range(37):
            t = i/36
            x = 12.25+t*43 if male else 13.75+t*40.5
            y = 1622.1 + 4.0*sin(pi*t*.855) - 3.2*t**4 + (0 if male else 2.5*sin(pi*t*.87)+1.65)
            w = (.11+smooth(-.03,.13,t)*(.98-.25*t))*(1-.97*smooth(.55,1,t))*(2.95 if male else 1.97)
            ring = []
            for j in range(10):
                a = j*tau/10
                v = y + w*cos(a)
                z = project(x,v) + .45 + sin(a)*.84
                ring.append(s.point((side*x,v,z),mul((.032,.02,.014) if male else (.052,.03,.021),1-.35*sin(a)+.5*t)))
            rings.append(ring)
        s.rows(rings,side<0)
    return s


# Radius around the skull at fixed elevations. Angle starts at the forehead.
# The auricle is deliberately outside the cap. Unit is mm.
PROFILE = [
    (1550, (104,94,79,64,61,59,60)),
    (1570, (103,98,85,68,68,72,75)),
    (1590, (102,98,87,73,78,84,85)),
    (1610, (99,99,86,76,81,89,89)),
    (1630, (99,99,86,76,82,90,92)),
    (1650, (97,97,84,75,80,89,90)),
    (1670, (92,92,79,71,76,81,82)),
    (1690, (79,80,67,61,65,67,68)),
    (1705, (58,59,50,47,49,50,50)),
    (1715, (36,36,30,29,30,28,28)),
    (1721, (1,1,1,1,1,1,1)),
]


def hair(male):
    s = Surface()
    outline = [
        (0,1664 if male else 1669), (13,1665 if male else 1672), (28,1662 if male else 1669),
        (40,1655 if male else 1662), (49,1642), (60,1634), (68,1622),
        (72,1592 if male else 1600), (75,1589 if male else 1596),
        (81,1616), (91,1619), (101,1607), (108,1582),
        (115,1561 if male else 1567), (135,1555 if male else 1559), (180,1551 if male else 1557)
    ]
    rings = []
    count = 192
    # Round the edge into the scalp. Distribute the upper rings more
    # densely towards the crown to keep the silhouette smooth in profile.
    angles = [(j*360/count-180) for j in range(count)]
    profile = [[(h,spline([(30*i,r) for i,r in enumerate(radii)],abs(a)))
                for h,radii in PROFILE] for a in angles]
    for t,edge in [(-.016,-7),(-.005,-2),(-.002,-.3)]+[(i/47,0) for i in range(48)]:
        ring = []
        for j,angle in enumerate(angles):
            a = radians(angle)
            front = (1+cos(a))*.5
            start = spline(outline,abs(angle)) + (3.4*sin(4*a)-3.2 if male else 2.5*sin(3*a)+1.5*sin(5*a))*front
            u = max(0,t)
            elev = sin(u*pi/2)
            y = start+(1721-start)*elev
            radius = spline(profile[j],y)
            gather = a + (.72 if male else -.09)*elev + .08*sin(3*a+2*u)
            flow = (.58*cos(17*gather)+.24*cos(33*gather+1.6)+.18*cos(9*gather))
            roll = smooth(0,.085,u)
            body = (1.75+roll*(4.6+flow*1.16)) if not male else (1.55+roll*(2.6+front**4*(7.8+flow*2.65)))
            radius += 2.25*elev*(1-u**4) + (body+edge)*(1-u**3) + 1.6*(1-u)*smooth(.1,.4,front)
            crest = (1-u**4)*elev
            y += (9.5 if not male else 10.8)*elev + edge*.35
            if male:
                y += crest*front**3*(9.6+flow*2.85-8.2*sin(a))
            else:
                y += crest*(5.5+flow*1.6)
            x = radius*sin(a) - (5.5 if male else 1.4)*elev**2
            z = radius*cos(a)+50 + (-3 if male else -6)*elev**2
            c = (.017,.015,.015) if male else (.028,.018,.015)
            fade = 1 + (.48*flow+.13*sin(5*gather))*(1-u**4)
            if male:
                fade += 2.3*(1-front**4)*(1-smooth(.0,.59,elev))
            ring.append(s.point((x,y,z),mul(c,fade)))
        rings.append(ring)
    s.rows(rings)
    top = s.point(((-5.5 if male else -1.4),1731.8 if male else 1730.5,47 if male else 44),c)
    for j,b in enumerate(rings[-1]):
        s.faces.append((rings[-1][j-1],b,top))
    return s


def tail(band):
    s = Surface()
    cy = [(0,1657),(.2,1655),(.4,1623),(.6,1558),(.8,1489),(1,1441)]
    cz = [(0,-19),(.2,-81),(.4,-122),(.6,-136),(.8,-130),(1,-107)]
    size = [(0,26),(.10,27),(.2,22),(.34,33),(.48,32),(.71,23),(.91,12),(1,.15)]
    rings = []
    for i in range(11 if band else 61):
        t = (.14+.058*i/10) if band else i/60
        x,y,z = 9*sin(5*t)*t,spline(cy,t),spline(cz,t)
        _,dy,dz = unit((0,spline(cy,t+.001)-spline(cy,t-.001),spline(cz,t+.001)-spline(cz,t-.001)))
        ring = []
        for j in range(80):
            a = j*tau/80
            v = .65*cos(14*a+4*t)+.35*sin(23*a-6*t)
            r = spline(size,t)*(1+.05*v)
            if band:
                r = spline(size,t)+2.6+sin(i*.1*pi)
            color = (.91,.182,.058) if band else mul((.028,.018,.015),1+.5*v)
            ring.append(s.point((x+r*cos(a),y+r*dz*sin(a),z-r*dy*sin(a)),color))
        rings.append(ring)
    s.rows(rings)
    return s


def main():
    home = Model(HERE/'base'/HOME)
    studio = Model(HERE/'base'/STUDIO)
    home.remove(('Brow_','HairStrand','ScalpHair','Ponytail','HairTie','Eye_','Iris_'))
    trim(studio)
    # Match the offline GLB material defaults to both viewers. Skin tones
    # come from COLOR_0; another base colour factor would darken them twice.
    for material in studio.g['materials']:
        if material['name'].startswith('LP_region_'):
            material['pbrMetallicRoughness']['baseColorFactor'] = [.367,.283,.233,1]
    for material in home.g['materials']:
        if material['name']=='Skin':
            material['pbrMetallicRoughness']['baseColorFactor'] = [1,1,1,1]
    head = faces(home)
    head.write(studio,'PortraitSkin',True,.56)
    for m,male in [(home,False),(studio,True)]:
        hair(male).write(m,'PortraitHair',male,.65)
        eyes().write(m,'PortraitEyes',male,.4)
        brows(head,male).write(m,'PortraitBrows',male)
    tail(False).write(home,'Ponytail',False)
    tail(True).write(home,'HairTie',False)
    home.save(WEB/'motion'/HOME)
    studio.save(WEB/'anatomy'/STUDIO)


if __name__ == '__main__':
    main()
