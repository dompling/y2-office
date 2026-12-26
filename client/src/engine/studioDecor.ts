import * as T from "three";
import { grove } from "../maps/studioLayout";

// Bake vertex colours once. Two opaque meshes, no texture or light requests.
export function studioDecor(floorHeight: number) {
  const result: T.Mesh[] = [];
  const oak=0xb17a4d, brass=0xe6bc79, moss=0x526d59, ink=0x324b43;
  for (const floor of [0,1]) {
    const xyz:number[]=[], normals:number[]=[], colors:number[]=[];
    function add(g:T.BufferGeometry, tint:number,x:number,y:number,z:number) {
      const c=new T.Color(tint), p=g.getAttribute("position"), n=g.getAttribute("normal");
      for(let i=0;i<(g.index?.count??p.count);i++){
        const k=g.index?.getX(i)??i;
        xyz.push(p.getX(k)+x,p.getY(k)+y,p.getZ(k)+z);
        normals.push(n.getX(k),n.getY(k),n.getZ(k));
        colors.push(c.r,c.g,c.b);
      }
      g.dispose();
    }
    function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number){
      add(new T.BoxGeometry(w,h,d),color,x,y,z);
    }
    function carpet(x:number,z:number,r:number,color:number,y=.018){
      add(new T.CircleGeometry(r,64).rotateX(-Math.PI/2),color,x,y,z);
      for(const inset of [.08,.13])
        add(new T.RingGeometry(r-inset-.016,r-inset,64).rotateX(-Math.PI/2),brass,x,y+.002,z);
    }
    if(!floor){
      carpet(-4.78,3.03,1.84,0x788d93);
      const {x,z,r}=grove;
      add(new T.CylinderGeometry(r-.05,r-.13,.396,48),ink,x,.202,z);
      for(let i=0;i<40;i++){
        const a=i*Math.PI/20;
        add(new T.BoxGeometry(.105,.33,.045).rotateY(a),i%3?oak:0xc38c60,
          x+.76*Math.sin(a),.223,z+.76*Math.cos(a));
      }
      add(new T.CylinderGeometry(r,r,.07,48),0xd6a572,x,.435,z);
      add(new T.CylinderGeometry(.55,.55,.025,40),moss,x,.48,z);
      add(new T.CylinderGeometry(.064,.115,1.76,12),0x765139,x,1.37,z);
      for(let i=0;i<9;i++){
        const a=i*2.4, h=1.92+i*.092;
        const dx=Math.sin(a), dz=Math.cos(a);
        add(new T.CylinderGeometry(.021,.044,.76,7).rotateZ(-.8).rotateY(a-Math.PI/2),
          0x765139,x+.27*dx,h-.26,z+.27*dz);
        add(new T.IcosahedronGeometry(1,1).scale(.49,.34,.45).rotateY(a),
          [0x638458,0x819e65,0x476b53][i%3]!,x+.52*dx,h,z+.52*dz);
      }
      // Flush inlaid Y2 monogram oriented toward the entrance.
      for(const [u,v,w,d,a] of [
        [-.38,-.16,.074,.41,-.58],[-.17,-.16,.074,.41,.58],[-.275,.16,.074,.37,0],
        [.27,-.31,.42,.065,0],[.45,-.15,.065,.32,0],[.27,0,.42,.065,0],
        [.09,.15,.065,.3,0],[.27,.31,.42,.065,0],
      ] as const) add(new T.BoxGeometry(w,.004,d).rotateY(a),brass,u,.009,2.63+v);
      // A continuous planter divides the two banks without covering the monitors.
      box(-4.49,.82,-2.35,4.36,.17,.28,oak);
      for(const x of [-6.57,-2.41])box(x,.38,-2.35,.12,.74,.22,ink);
      for(let i=0;i<18;i++)add(new T.IcosahedronGeometry(.115,0).scale(1,1.45,1),
        i%2?moss:0x98ae6a,-6.48+.235*i,1,-2.35);
      // Window banquette facing the existing marble table.
      box(-6.67,.26,3.03,.91,.27,2.04,oak);
      box(-7.01,.67,3.03,.2,.70,2.04,ink);
      for(const z of [2.55,3.51]){
        box(-6.55,.47,z,.73,.16,.94,0xa1b4a2);
        box(-6.86,.77,z,.17,.47,.94,moss);
      }
      for(const z of [2.06,4])box(-6.60,.52,z,.81,.37,.11,ink);
      // Two low cafe chairs, oat-coloured stone table and a small bud vase.
      for(const x of [3.12,4.72]){
        box(x,.44,2.23,.56,.12,.55,0xc7764a);
        box(x+(x<4?-.265:.265),.72,2.23,.08,.51,.55,oak);
        for(const dx of [-.21,.21])for(const dz of [-.2,.2])box(x+dx,.2,2.23+dz,.05,.39,.05,ink);
      }
      for(const [radius,h,y,tint] of [[.25,.04,.025,ink],[.055,.68,.38,brass],[.39,.055,.745,0xe9d9bd],[.054,.13,.84,moss]] as const)
        add(new T.CylinderGeometry(radius,radius,h,24),tint,3.92,y,2.23);
      add(new T.IcosahedronGeometry(.079,0),0xe8ac60,3.92,.96,2.23);
    } else {
      carpet(-4.93,-3.24,2.12,ink,.036);
      carpet(-4.95,2.98,1.62,0x96624b);
      // Walnut bookcase: closed storage below, open bays above.
      const walnut=0x684233;
      box(-7.48,.33,2.84,.4,.64,3.4,walnut);
      box(-7.66,1.59,2.84,.04,1.9,3.4,ink);
      for(let i=0;i<=4;i++){
        box(-7.47,.66+i*.47,2.84,.4,.04,3.4,oak);
        box(-7.47,1.60,1.16+i*.84,.4,1.9,.036,walnut);
      }
      for(let bay=0;bay<4;bay++){
        box(-7.27,.35,1.58+bay*.84,.035,.52,.79,0x896046);
        box(-7.245,.48,1.58+bay*.84,.02,.025,.18,brass);
        for(let row=0;row<4;row++){
          if((row+bay)%4===0){
            add(new T.IcosahedronGeometry(.146,1),moss,-7.46,.827+row*.47,1.58+bay*.84);
            continue;
          }
          for(let book=0;book<6;book++){
            const height=.24+.034*((book*3+bay+row)%5);
            box(-7.45,.68+.47*row+height/2,1.25+bay*.84+book*.105,.25,height,.093,
              [0xe0cbab,0x7f9582,0xb46d50,0x49616a][(book+bay+row)%4]!);
          }
        }
      }
    }
    const g=new T.BufferGeometry();
    for(const [key,values] of Object.entries({position:xyz,normal:normals,color:colors}))
      g.setAttribute(key,new T.Float32BufferAttribute(values,3));
    const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.9}));
    mesh.name="studio-decor-"+floor;
    mesh.position.y=floor*floorHeight;
    mesh.receiveShadow=true;
    mesh.userData.mapFloor=floor;
    result.push(mesh);
  }
  return result;
}
