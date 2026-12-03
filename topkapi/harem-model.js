import * as THREE from "https://esm.sh/three@0.170.0";
import { OrbitControls } from "https://esm.sh/three@0.170.0/examples/jsm/controls/OrbitControls.js";

const stage=document.getElementById("harem-3d-stage");
const canvas=document.getElementById("harem-3d-canvas");
if(!stage||!canvas) throw new Error("3D model container is missing.");

const zoneInfo={
 A:{en:{name:"Second Court",desc:"Zone A in Freely’s plan. The Second Court forms the southern part of the inner-palace sequence. Surrounding structures are shown only as generic study volumes; individual footprints are not claimed."},tr:{name:"İkinci Avlu",desc:"Freely’nin planındaki A bölgesi. İkinci Avlu, İç Saray dizisinin güney bölümünü oluşturur. Çevredeki yapılar yalnızca genel çalışma kütleleri olarak gösterilir; tek tek yapı ayak izleri iddia edilmez."}},
 B:{en:{name:"Third Court",desc:"Zone B in Freely’s plan. The Third Court is the central private court beyond the Gate of Felicity. This model records the relationship between courts, not measured building dimensions."},tr:{name:"Üçüncü Avlu",desc:"Freely’nin planındaki B bölgesi. Üçüncü Avlu, Bâbüssaâde’nin ardındaki merkezî özel avludur. Bu model ölçülü yapı boyutlarını değil, avlular arasındaki ilişkiyi gösterir."}},
 C:{en:{name:"Harem",desc:"Zone C in Freely’s plan. The author places the Harem west of the Second and Third Courts, extending from the Divan Tower northward to the Mosque of the Ağas. Its internal courtyards and rooms still need detailed plan-by-plan positioning."},tr:{name:"Harem",desc:"Freely’nin planındaki C bölgesi. Yazar Harem’i İkinci ve Üçüncü Avluların batısında, Divan Kulesi’nden kuzeye Ağalar Camii’ne kadar uzanan alanda konumlandırır. İç avlular ve odalar ayrıntılı planlar üzerinden henüz tek tek yerleştirilmelidir."}},
 D:{en:{name:"Fourth Court",desc:"Zone D in Freely’s plan. Freely describes this northern part as a garden with kiosks on several terraces. The terrain and kiosk volumes here are diagrammatic placeholders, not a reconstruction of original elevations."},tr:{name:"Dördüncü Avlu",desc:"Freely’nin planındaki D bölgesi. Yazar bu kuzey bölümünü farklı teraslarda köşklerin bulunduğu bir bahçe olarak tanımlar. Buradaki arazi ve köşk kütleleri şematik yer tutuculardır; özgün yükseklik rekonstrüksiyonu değildir."}}
};
let lang=document.documentElement.lang==="tr"?"tr":"en";
let labelsVisible=true,selectedZone="C",zoneMeshes={},labelSprites={},placeholders=[];
const scene=new THREE.Scene();
scene.background=new THREE.Color(0x17242a);
scene.fog=new THREE.Fog(0x17242a,38,78);
const camera=new THREE.PerspectiveCamera(42,1,0.1,150);
camera.position.set(27,27,31);
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.12;
const controls=new OrbitControls(camera,renderer.domElement);
controls.enableDamping=true;controls.dampingFactor=0.06;controls.minDistance=17;controls.maxDistance=64;controls.maxPolarAngle=Math.PI*0.49;
controls.target.set(-1.2,0.4,0.2);
scene.add(new THREE.HemisphereLight(0xe7dfc8,0x283238,2.0));
const keyLight=new THREE.DirectionalLight(0xffe0b0,2.4);keyLight.position.set(-16,30,18);scene.add(keyLight);
const fillLight=new THREE.DirectionalLight(0x8da9b7,0.9);fillLight.position.set(18,16,-18);scene.add(fillLight);
const mat={
 ground:new THREE.MeshStandardMaterial({color:0x334047,roughness:0.94}),
 court:new THREE.MeshStandardMaterial({color:0x7b826f,roughness:0.95}),
 alt:new THREE.MeshStandardMaterial({color:0x8a8c78,roughness:0.95}),
 harem:new THREE.MeshStandardMaterial({color:0x9a7c53,roughness:0.9,transparent:true,opacity:0.84}),
 gold:new THREE.MeshStandardMaterial({color:0xd5b17c,roughness:0.7}),
 wall:new THREE.MeshStandardMaterial({color:0x8e8979,roughness:0.92}),
 roof:new THREE.MeshStandardMaterial({color:0x625f56,roughness:0.85}),
 garden:new THREE.MeshStandardMaterial({color:0x566b58,roughness:1}),
 path:new THREE.MeshStandardMaterial({color:0xb2a17d,roughness:1})
};
function addBox(name,x,y,z,w,h,d,material,zoneId){
 const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y+h/2,z);m.name=name;
 if(zoneId)m.userData.zoneId=zoneId;scene.add(m);return m;
}
function addZone(id,x,z,w,d,material){
 const m=new THREE.Mesh(new THREE.BoxGeometry(w,0.28,d),material);m.position.set(x,0.05,z);m.name="zone-"+id;m.userData.zoneId=id;scene.add(m);zoneMeshes[id]=m;
 addBox("edge-"+id+"-north",x,0.19,z-d/2,w,0.12,0.12,mat.gold);
 addBox("edge-"+id+"-south",x,0.19,z+d/2,w,0.12,0.12,mat.gold);
 addBox("edge-"+id+"-west",x-w/2,0.19,z,0.12,0.12,d,mat.gold);
 addBox("edge-"+id+"-east",x+w/2,0.19,z,0.12,0.12,d,mat.gold);
}
function addVolume(x,z,w,d,h,zoneId){
 const body=addBox("anonymous-study-volume",x,0.2,z,w,h,d,mat.wall,zoneId);
 const roof=addBox("anonymous-roof-guide",x,h+0.2,z,w*0.98,0.12,d*0.98,mat.roof,zoneId);
 placeholders.push(body,roof);
}
function makeLabel(text,x,y,z,width){
 const c=document.createElement("canvas");c.width=640;c.height=150;const g=c.getContext("2d");
 g.fillStyle="rgba(18,27,31,.9)";g.strokeStyle="rgba(219,188,135,.92)";g.lineWidth=5;
 g.beginPath();g.roundRect(5,5,630,140,22);g.fill();g.stroke();
 g.fillStyle="#f0e4cc";g.font="bold 42px system-ui,sans-serif";g.textAlign="center";g.textBaseline="middle";g.fillText(text,320,76,590);
 const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false}));
 sprite.position.set(x,y,z);sprite.scale.set(width,width*0.235,1);scene.add(sprite);return sprite;
}
function setLabels(){
 Object.keys(labelSprites).forEach(k=>{scene.remove(labelSprites[k]);labelSprites[k].material.map.dispose();labelSprites[k].material.dispose();});labelSprites={};
 const points={A:[0,2.6,11],B:[0,2.6,1.8],C:[-7.7,2.8,2],D:[0,2.6,-8.2]};
 ["A","B","C","D"].forEach(id=>{const text=id+" · "+zoneInfo[id][lang].name;labelSprites[id]=makeLabel(text,points[id][0],points[id][1],points[id][2],id==="C"?4.5:3.9);labelSprites[id].visible=labelsVisible;});
}
function selectZone(id){
 if(!zoneInfo[id])return;selectedZone=id;
 Object.keys(zoneMeshes).forEach(k=>zoneMeshes[k].material.emissive=new THREE.Color(k===id?0x382719:0x000000));
 document.querySelectorAll("[data-zone-select]").forEach(b=>b.classList.toggle("active",b.dataset.zoneSelect===id));
 document.getElementById("model-selected-title").textContent=zoneInfo[id][lang].name;
 document.getElementById("model-selected-copy").textContent=zoneInfo[id][lang].desc;
}
function setLanguage(next){lang=next==="tr"?"tr":"en";setLabels();selectZone(selectedZone);}
function resetView(){camera.position.set(27,27,31);controls.target.set(-1.2,0.4,0.2);controls.update();}

addBox("site-base",0,-0.55,0,24,0.45,35,mat.ground);
const grid=new THREE.GridHelper(34,34,0x66736b,0x3a494a);grid.position.y=-0.30;scene.add(grid);
// A–D zone order is transcribed from Freely’s key. Footprints below are schematic only.
addZone("A",0.2,11,10.2,7.5,mat.court);
addZone("B",0,1.8,9.2,7.5,mat.alt);
addZone("D",0,-8.2,10,7.2,mat.garden);
addZone("C",-7.7,2,7.4,17,mat.harem);
// Anonymous blocks indicate built fabric; no block is attributed to a named room or monument.
addBox("court-link-south",0.1,0.15,6.2,2.2,0.16,1.7,mat.path);
addBox("court-link-north",0,0.15,-3.2,2,0.16,1.7,mat.path);
[[-11,0.2,1.8,8.8,1.6,"C"],[-8.1,-7.3,3,2,1.8,"C"],[-5.2,-3.5,1.8,3.2,1.4,"C"],[-10.6,8.5,1.5,3.8,1.3,"C"],[-4.9,7.7,1.7,3.2,1.5,"C"],[-1,1.7,2,2.2,1.8,"B"],[3.5,1.8,2.4,2.5,2.1,"B"],[-4,11,2,2.2,1.5,"A"],[4,11,2.1,2.5,1.7,"A"],[-3.5,-8.1,2.4,2.8,1.2,"D"],[3.5,-8,2.8,2.8,1.4,"D"]].forEach(v=>addVolume(...v));
// Decorative trees are orientation cues only, not claims about historic planting.
function tree(x,z){addBox("tree-trunk",x,0.2,z,0.12,0.8,0.12,new THREE.MeshStandardMaterial({color:0x66513a}));const crown=new THREE.Mesh(new THREE.SphereGeometry(.68,10,8),new THREE.MeshStandardMaterial({color:0x63775d,roughness:1}));crown.position.set(x,1.15,z);scene.add(crown);}
[[-3,11.5],[3,10.4],[-2.7,2.3],[2.8,.8],[-1,-8],[2.5,-8.8]].forEach(p=>tree(p[0],p[1]));
setLabels();selectZone("C");
document.querySelectorAll("[data-zone-select]").forEach(b=>b.addEventListener("click",()=>selectZone(b.dataset.zoneSelect)));
document.getElementById("model-reset").addEventListener("click",resetView);
const labelButton=document.getElementById("model-labels");
labelButton.addEventListener("click",()=>{labelsVisible=!labelsVisible;labelButton.setAttribute("aria-pressed",String(labelsVisible));Object.values(labelSprites).forEach(s=>s.visible=labelsVisible);});
const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();
renderer.domElement.addEventListener("pointerup",e=>{const r=canvas.getBoundingClientRect();pointer.x=((e.clientX-r.left)/r.width)*2-1;pointer.y=-((e.clientY-r.top)/r.height)*2+1;ray.setFromCamera(pointer,camera);const hits=ray.intersectObjects(Object.values(zoneMeshes),false);if(hits.length)selectZone(hits[0].object.userData.zoneId);});
renderer.domElement.addEventListener("pointermove",e=>{const r=canvas.getBoundingClientRect();pointer.x=((e.clientX-r.left)/r.width)*2-1;pointer.y=-((e.clientY-r.top)/r.height)*2+1;ray.setFromCamera(pointer,camera);canvas.style.cursor=ray.intersectObjects(Object.values(zoneMeshes),false).length?"pointer":"grab";});
window.addEventListener("atlas-languagechange",e=>setLanguage(e.detail?.language||document.documentElement.lang));
function resize(){const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);}
new ResizeObserver(resize).observe(stage);window.addEventListener("resize",resize);resize();
function animate(){requestAnimationFrame(animate);controls.update();renderer.render(scene,camera);}animate();
