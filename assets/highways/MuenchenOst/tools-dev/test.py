from pathlib import Path
import ast,re,collections
D=Path(__file__).resolve().parents[1]
def read(f):
    out={}
    for spans,m in re.findall(r'for x,y,z,u,v in (.*):\n    geo.fill\(x,y,z,u,y,v,(.*)\)',f.read_text()):
        for x,y,z,u,v in ast.literal_eval(spans):
            for i in range(x,u+1):
                for j in range(z,v+1):
                    assert (i,y,j) not in out
                    out[i,y,j]=m.split('[')[0].split(':')[-1].strip('"')
    return out
c=read(D/'highway/MuenchenOst.vgs')
union={}
for f in (D/'highway').glob('MuenchenOst_*.vgs'):
    a=read(f)
    assert a.keys().isdisjoint(union)
    union.update(a)
assert c==union
print('Component match',len(c))
for i in range(-194,195):
    for j in (-22,22):
        for x,h,z in ((i,0,j),(j,max(0,10-max(0,abs(i)-78)//8),i)):
            assert c[x,h,z]=='asphalt' and all((x,h+y,z) not in c for y in range(1,8)),(x,h,z)
for sign in (-1,1):
    for x in range(-29,30):
        assert all((x,y,42*sign) in c for y in (8,9,10))
print('Collectors and both bridge bearings passed')
for mat in ['iron_bars','stone_brick_wall']:
    ends=[]
    for (x,y,z),m in c.items():
        if m!=mat or max(abs(x),abs(z))>=240:continue
        n=sum(any(c.get((x+u,y+w,z+v)) in (m,'smooth_stone') for w in (-1,0,1)) for u,v in [(1,0),(0,1),(-1,0),(0,-1)])
        if n<2:ends.append((x,y,z))
    print(mat,len(ends),ends[:30])

    assert not ends
