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
    function carpet(x:number,z:number,r:number,color:number){
      add(new T.CircleGeometry(r,64).rotateX(-Math.PI/2),color,x,.012,z);
      for(const inset of [.08,.13])
        add(new T.RingGeometry(r-inset-.016,r-inset,64).rotateX(-Math.PI/2),brass,x,.015,z);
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
    } else {
      carpet(-4.93,-3.24,2.12,ink);
      carpet(-4.95,2.98,1.62,0x96624b);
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
