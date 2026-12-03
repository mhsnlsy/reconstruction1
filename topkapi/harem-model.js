import * as THREE from "https://esm.sh/three@0.170.0";
import { OrbitControls } from "https://esm.sh/three@0.170.0/examples/jsm/controls/OrbitControls.js";

const stage=document.getElementById("harem-3d-stage");
const canvas=document.getElementById("harem-3d-canvas");
if(!stage||!canvas) throw new Error("3D model container is missing.");

const zoneInfo={
 A:{en:{name:"Second Court",desc:"Zone A in Freely’s numbered Inner Palace plan. Its relationship to the Harem is shown at the palace-wide level; surrounding structures remain diagrammatic."},tr:{name:"İkinci Avlu",desc:"Freely’nin numaralı İç Saray planındaki A bölgesi. Harem ile ilişkisi saray ölçeğinde gösterilir; çevredeki yapılar şematiktir."}},
 B:{en:{name:"Third Court",desc:"Zone B in Freely’s plan. Kuşhane Gate is the Harem entrance from this court. This relationship is source-based; the court-side geometry is not a measured reconstruction."},tr:{name:"Üçüncü Avlu",desc:"Freely’nin planındaki B bölgesi. Kuşhane Kapısı bu avludan Harem’e giriş sağlar. Bağlantı kaynak temellidir; avlu kütleleri ölçülü rekonstrüksiyon değildir."}},
 C:{en:{name:"Harem",desc:"Zone C in Freely’s plan. The approximate outer envelope uses Uluköylü’s reported 75–85 m by 150 m dimensions. Five named courtyard study zones are positioned from the highlighted plans in Tokmak and Uluköylü. Internal room outlines and courtyard perimeters remain indicative, not measured."},tr:{name:"Harem",desc:"Freely’nin planındaki C bölgesi. Yaklaşık dış sınır Uluköylü’nün 75–85 m × 150 m ölçülerine dayanır. Tokmak ve Uluköylü’nün işaretli planları kullanılarak beş taşlık çalışma alanı yerleştirilmiştir. İç oda sınırları ve taşlık çevreleri ölçülmüş değildir; yaklaşık gösterimdir."}},
 D:{en:{name:"Fourth Court",desc:"Zone D in Freely’s plan. Freely describes this northern part as a garden with kiosks on several terraces. Terrain and kiosk volumes are orientation guides, not reconstructed elevations."},tr:{name:"Dördüncü Avlu",desc:"Freely’nin planındaki D bölgesi. Yazar bu kuzey bölümünü farklı teraslarda köşklerin bulunduğu bahçe olarak tanımlar. Arazi ve köşk kütleleri yön bulma amaçlı şematik öğelerdir."}}
};

const courtyardInfo={
 kara:{
  name:{en:"Black Eunuchs’ Courtyard",tr:"Karaağalar Taşlığı"},
  short:{en:"Black Eunuchs",tr:"Karaağalar"},
  desc:{
   en:"Tokmak describes a small court and a long, roofed, arcaded passage from Şadırvanlı Sofa to the main Harem Gate, also called Revaklı Yol. The zone includes a mescit, a three-storey barracks, toilets, the Darüssaade Ağa’s apartment and the princes’ school. Both the main Harem Gate and Kuşhane Gate toward Enderun are associated with it. Uluköylü’s plans and sections show the service buildings.",
   tr:"Tokmak burayı küçük bir taşlık ve Şadırvanlı Sofa’dan asıl Harem Kapısı’na uzanan uzun, üstü örtülü, revaklı geçit olarak tarif eder; Revaklı Yol adı da kullanılır. Taşlıkta mescit, üç katlı koğuş, helalar, Darüssaade Ağası Dairesi ve Şehzadeler Mektebi bulunur. Asıl Harem Kapısı ve Enderun’a açılan Kuşhane Kapısı bu alandadır. Uluköylü’nün plan ve kesitleri hizmet yapılarını gösterir."
  },
  source:{en:"Tokmak 2022, PDF pp. 52–54 (printed pp. 32–34); Uluköylü 2023, PDF pp. 175–178 (printed pp. 154–157); Ürkmez 2022, PDF pp. 131–132.",tr:"Tokmak 2022, PDF s. 52–54 (basılı s. 32–34); Uluköylü 2023, PDF s. 175–178 (basılı s. 154–157); Ürkmez 2022, PDF s. 131–132."},
  center:[-10.15,.2,7.15],
  polygon:[[-11.55,5.35],[-9.15,5.35],[-8.9,6.25],[-8.65,7.95],[-10.2,8.75],[-11.55,8.15]]
 },
 cariye:{
  name:{en:"Concubines’ Courtyard",tr:"Cariyeler Taşlığı"},
  short:{en:"Concubines",tr:"Cariyeler"},
  desc:{
   en:"Tokmak dates this courtyard to the mid-16th century and also records the name Kadınefendiler Taşlığı. The plan identifies three Kadınefendi rooms, a 52-step stair to the Harem Garden, the Concubines’ Barracks, a bath, kitchen, storeroom and laundry. Uluköylü’s ground- and upper-floor plans label the adjacent functions. Tokmak records restoration after the 1665 fire and an 18th-century link to the Valide Sultan’s Courtyard via a coffee-house addition.",
   tr:"Tokmak bu taşlığı 16. yüzyıl ortasına tarihlendirir ve Kadınefendiler Taşlığı adını da kaydeder. Planda üç Kadınefendi odası, Harem Bahçesi’ne inen 52 basamaklı merdiven, Cariyeler Koğuşu, hamam, mutfak, kiler ve çamaşırlık gösterilir. Uluköylü’nün zemin ve üst kat planları komşu mekânları adlandırır. Tokmak, 1665 yangınından sonraki onarımı ve 18. yüzyılda kahve ocağı ilavesiyle Valide Sultan Taşlığı’na bağlantı kurulduğunu aktarır."
  },
  source:{en:"Tokmak 2022, PDF pp. 50–51 (printed pp. 30–31); Uluköylü 2023, PDF pp. 110–112 (printed pp. 89–91).",tr:"Tokmak 2022, PDF s. 50–51 (basılı s. 30–31); Uluköylü 2023, PDF s. 110–112 (basılı s. 89–91)."},
  center:[-10.15,.2,-.35],
  polygon:[[-11.5,-2.8],[-9.4,-2.85],[-8.95,-1.95],[-9.05,.6],[-9.45,2.45],[-11.5,2.25]]
 },
 valide:{
  name:{en:"Valide Sultan’s Courtyard",tr:"Valide Sultan Taşlığı"},
  short:{en:"Valide Sultan",tr:"Valide Sultan"},
  desc:{
   en:"Ürkmez calls this the Harem’s first open courtyard, dates it to the second half of the 15th century and estimates its area at about 400 m². It is surrounded by two-, three- and four-storey buildings. The southeast and southwest façades have porticoes, with tiled walls behind them. Nine entrances are described. Links run via Altınyol and the Harem Pharmacy toward the Concubines’ Corridor, via Ocaklı Sofa toward Şehzadegân, and via Ocaklı Sofa plus Çeşmeli Sofa toward Hünkâr Sofası. Valide Sultan’s Sofa links with the Hünkâr Baths.",
   tr:"Ürkmez burayı Harem’in ilk açık avlusu olarak tanımlar, 15. yüzyılın ikinci yarısına tarihlendirir ve yaklaşık 400 m² olarak verir. Çevresindeki yapılar iki, üç ve dört katlıdır. Güneydoğu ve güneybatı cephelerinde revaklar, arkalarında çini kaplı duvarlar bulunur. Dokuz giriş tarif edilir. Altınyol ve Harem Eczanesi Cariyeler Koridoru’na; Ocaklı Sofa Şehzadegân bölümüne; Ocaklı Sofa ve Çeşmeli Sofa Hünkâr Sofası’na bağlanır. Valide Sultan Sofası ile Hünkâr Hamamları arasında da bağlantı vardır."
  },
  source:{en:"Tokmak 2022, PDF p. 47 (printed p. 27); Ürkmez 2022, PDF pp. 155–160 (printed pp. 124–129).",tr:"Tokmak 2022, PDF s. 47 (basılı s. 27); Ürkmez 2022, PDF s. 155–160 (basılı s. 124–129)."},
  center:[-7.75,.2,3.45],
  polygon:[[-9.0,2.45],[-7.0,2.45],[-6.65,3.05],[-6.8,4.65],[-7.65,5.15],[-8.8,4.65]]
 },
 ikbal:{
  name:{en:"Courtyard of the Consorts",tr:"İkballer Taşlığı"},
  short:{en:"Consorts",tr:"İkballer"},
  desc:{
   en:"Tokmak places the Mabeyn Dairesi to the northeast, Çifte Kasırlar to the southwest and Gözdeler Dairesi with its dependent quarters to the southeast. The courtyard opens toward the Golden Horn to the northwest and toward the lower-level Büyük Havuz. It was used for walking, sitting and playing ball. The highlighted plan area includes surrounding structures, not only open paving.",
   tr:"Tokmak, kuzeydoğuda Mabeyn Dairesi’ni, güneybatıda Çifte Kasırlar’ı, güneydoğuda Gözdeler Dairesi ve ona bağlı daireleri konumlandırır. Taşlık kuzeybatıda Haliç’e, alt kotta Büyük Havuz’a açılır. Dolaşma, oturma ve top oynama amacıyla kullanıldığı aktarılır. Plandaki işaret çevre yapıları da içerir; yalnızca açık avlu tabanı değildir."
  },
  source:{en:"Tokmak 2022, PDF pp. 48–49 (printed pp. 28–29).",tr:"Tokmak 2022, PDF s. 48–49 (basılı s. 28–29)."},
  center:[-4.7,.2,1.6],
  polygon:[[-6.15,-.55],[-4.25,-.45],[-3.85,.3],[-3.85,2.7],[-4.35,3.65],[-5.85,3.3]]
 },
 osman:{
  name:{en:"Courtyard of Osman III",tr:"III. Osman Taşlığı"},
  short:{en:"Osman III",tr:"III. Osman"},
  desc:{
   en:"Tokmak attributes this courtyard to Osman III (1754–1757) and places it immediately in front of the northwest façade of Hünkâr Sofası. The Haliç-facing side has the III. Osman Kiosk; Şimşirlik Garden lies to the northwest and the Harem Garden to the southwest. The highlighted plan zone includes the kiosk and related structures, not only the open court.",
   tr:"Tokmak, bu taşlığı III. Osman’a (1754–1757) bağlar ve Hünkâr Sofası’nın kuzeybatı cephesinin hemen önüne yerleştirir. Haliç’e bakan tarafta III. Osman Köşkü; kuzeybatıda Şimşirlik Bahçesi, güneybatıda Harem Bahçesi bulunur. Plandaki işaret yalnızca açık avluyu değil, köşk ve ilişkili yapıları da kapsar."
  },
  source:{en:"Tokmak 2022, PDF pp. 57–58 (printed pp. 37–38).",tr:"Tokmak 2022, PDF s. 57–58 (basılı s. 37–38)."},
  center:[-6.75,.2,-3.55],
  polygon:[[-8.2,-5.05],[-5.55,-5.05],[-5.1,-4.25],[-5.15,-2.05],[-6.0,-1.55],[-8.15,-1.85]]
 }
};

let lang=document.documentElement.lang==="tr"?"tr":"en";
let selectedZone="C",selectedCourtyard="kara",labelsVisible=true;
let detailGroup=null,roomMode="overview",selectedRoom="barracks",overviewObjects=[];
const zoneMeshes={},courtyardMeshes={},featureSprites={},courtLabelSprites={},featureMeshes=[],roomMeshes={},roomLabels={},roomClickable=[];
const scene=new THREE.Scene();
scene.background=new THREE.Color(0x17242a);
scene.fog=new THREE.Fog(0x17242a,38,78);
const camera=new THREE.PerspectiveCamera(42,1,0.1,150);
camera.position.set(26,26,30);
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false});
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.12;
const controls=new OrbitControls(camera,renderer.domElement);
controls.enableDamping=true;controls.dampingFactor=0.06;controls.minDistance=14;controls.maxDistance=65;controls.maxPolarAngle=Math.PI*.49;
controls.target.set(-1.7,.2,.6);
scene.add(new THREE.HemisphereLight(0xe7dfc8,0x283238,2.0));
const keyLight=new THREE.DirectionalLight(0xffe0b0,2.4);keyLight.position.set(-16,30,18);scene.add(keyLight);
const fillLight=new THREE.DirectionalLight(0x8da9b7,.9);fillLight.position.set(18,16,-18);scene.add(fillLight);

const mat={
 ground:new THREE.MeshStandardMaterial({color:0x334047,roughness:.94}),
 court:new THREE.MeshStandardMaterial({color:0x7b826f,roughness:.95}),
 alt:new THREE.MeshStandardMaterial({color:0x8a8c78,roughness:.95}),
 harem:new THREE.MeshStandardMaterial({color:0x9a7c53,roughness:.9,transparent:true,opacity:.65}),
 gold:new THREE.MeshStandardMaterial({color:0xd5b17c,roughness:.7}),
 wall:new THREE.MeshStandardMaterial({color:0x8e8979,roughness:.92}),
 roof:new THREE.MeshStandardMaterial({color:0x625f56,roughness:.85}),
 garden:new THREE.MeshStandardMaterial({color:0x566b58,roughness:1}),
 path:new THREE.MeshStandardMaterial({color:0xb2a17d,roughness:1})
};
function addBox(name,x,y,z,w,h,d,material,zoneId){
 const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
 mesh.position.set(x,y+h/2,z);mesh.name=name;if(zoneId)mesh.userData.zoneId=zoneId;scene.add(mesh);return mesh;
}
function addZone(id,x,z,w,d,material){
 const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,.28,d),material);
 mesh.position.set(x,.05,z);mesh.name="zone-"+id;mesh.userData.zoneId=id;scene.add(mesh);zoneMeshes[id]=mesh;
 const corners=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2],[-w/2,-d/2]];
 const pts=corners.map(([dx,dz])=>new THREE.Vector3(x+dx,.25,z+dz));
 const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:0xd5b17c,transparent:true,opacity:.72}));
 scene.add(line);
}
function addVolume(x,z,w,d,h,zoneId,name){
 const m=addBox(name||"study-volume",x,.2,z,w,h,d,mat.wall,zoneId);
 addBox((name||"study-volume")+" roof",x,h+.2,z,w*.98,.12,d*.98,mat.roof,zoneId);return m;
}
function makeLabel(text,x,y,z,width=4){
 const cv=document.createElement("canvas");cv.width=640;cv.height=150;const ctx=cv.getContext("2d");
 ctx.fillStyle="rgba(18,27,31,.9)";ctx.strokeStyle="rgba(219,188,135,.92)";ctx.lineWidth=5;
 ctx.beginPath();ctx.roundRect(5,5,630,140,22);ctx.fill();ctx.stroke();
 ctx.fillStyle="#f0e4cc";ctx.font="bold 42px system-ui,sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(text,320,76,590);
 const tex=new THREE.CanvasTexture(cv);tex.colorSpace=THREE.SRGBColorSpace;
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false}));
 sprite.position.set(x,y,z);sprite.scale.set(width,width*.235,1);scene.add(sprite);return sprite;
}
function clearSpriteSet(set){
 Object.keys(set).forEach(k=>{const s=set[k];scene.remove(s);if(s.material.map)s.material.map.dispose();s.material.dispose();delete set[k];});
}
function addCourtyardShape(id){
 const data=courtyardInfo[id],shape=new THREE.Shape(),p0=data.polygon[0];
 shape.moveTo(p0[0],-p0[1]);data.polygon.slice(1).forEach(([x,z])=>shape.lineTo(x,-z));shape.closePath();
 const geometry=new THREE.ShapeGeometry(shape);geometry.rotateX(-Math.PI/2);
 const material=new THREE.MeshStandardMaterial({color:0xb89a6b,emissive:0x000000,roughness:.9,transparent:true,opacity:.4,depthWrite:false,side:THREE.DoubleSide});
 const mesh=new THREE.Mesh(geometry,material);mesh.position.y=.27;mesh.name="study-zone-"+id;mesh.userData.zoneId="C";mesh.userData.courtyardId=id;scene.add(mesh);
 courtyardMeshes[id]=mesh;featureMeshes.push(mesh);
 const linePoints=data.polygon.map(([x,z])=>new THREE.Vector3(x,.38,z));
 const outline=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(linePoints),new THREE.LineBasicMaterial({color:0xd9bd8e,transparent:true,opacity:.82}));
 outline.userData.courtyardId=id;scene.add(outline);featureMeshes.push(outline);
}
function addPin(name,x,z){
 const stem=new THREE.Mesh(new THREE.CylinderGeometry(.07,.11,.72,10),new THREE.MeshStandardMaterial({color:0xd8b477,metalness:.25,roughness:.55}));
 stem.position.set(x,.66,z);stem.name=name;stem.userData.zoneId="C";scene.add(stem);featureMeshes.push(stem);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.22,14,10),new THREE.MeshStandardMaterial({color:0xf0d39b,emissive:0x5b3c19,roughness:.45}));
 head.position.set(x,1.12,z);head.name=name+" marker";head.userData.zoneId="C";scene.add(head);featureMeshes.push(head);
}
function setLabels(){
 clearSpriteSet(featureSprites);clearSpriteSet(courtLabelSprites);
 const zonePositions={A:[0,2.6,11],B:[0,2.6,1.8],C:[-7.7,2.8,2],D:[0,2.6,-8.2]};
 Object.keys(zonePositions).forEach(id=>{
  const value=id==="C"?(lang==="en"?"C · Harem · approx. 80 × 150 m":"C · Harem · yaklaşık 80 × 150 m"):id+" · "+zoneInfo[id][lang].name;
  featureSprites["zone-"+id]=makeLabel(value,zonePositions[id][0],zonePositions[id][1],zonePositions[id][2],id==="C"?5.6:3.9);
  featureSprites["zone-"+id].visible=labelsVisible;
 });
 const gates={
  carriage:{text:lang==="en"?"Carriage Gate":"Araba Kapısı",pos:[-4.55,2.65,9.1,3.4]},
  aviary:{text:lang==="en"?"Aviary Gate":"Kuşhane Kapısı",pos:[-4.55,2.65,4.8,3.4]},
  barracks:{text:lang==="en"?"Black Eunuchs’ Barracks · 3 storeys":"Karaağalar Koğuşları · 3 kat",pos:[-8.45,4.2,7.15,4.7]},
  arcade:{text:lang==="en"?"West arcade · Revaklı Yol":"Batı revakı · Revaklı Yol",pos:[-10.7,2.7,6.0,4.6]}
 };
 gates.hunkar={text:lang==="en"?"Hünkâr Sofası / Imperial Hall":"Hünkâr Sofası",pos:[-6.55,3.25,-.25,4.8]};
 Object.entries(gates).forEach(([id,v])=>{featureSprites[id]=makeLabel(v.text,v.pos[0],v.pos[1],v.pos[2],v.pos[3]);featureSprites[id].visible=labelsVisible;});
 Object.keys(courtyardInfo).forEach(id=>{
  const d=courtyardInfo[id],p=d.center,title=lang==="en"?d.short.en:d.short.tr;
  courtLabelSprites[id]=makeLabel(title,p[0],1.35,p[2],id==="valide"?3.9:3.5);courtLabelSprites[id].visible=labelsVisible;
 });
}
function selectZone(id){
 if(!zoneInfo[id])return;selectedZone=id;
 Object.entries(zoneMeshes).forEach(([k,m])=>{if(m.material.emissive)m.material.emissive.setHex(k===id?0x382719:0x000000);});
 document.querySelectorAll("[data-zone-select]").forEach(b=>b.classList.toggle("active",b.dataset.zoneSelect===id));
 document.getElementById("model-selected-title").textContent=zoneInfo[id][lang].name;
 document.getElementById("model-selected-copy").textContent=zoneInfo[id][lang].desc;
}
function selectCourtyard(id,focus=true){
 const data=courtyardInfo[id];if(!data)return;selectedCourtyard=id;selectZone("C");
 Object.entries(courtyardMeshes).forEach(([k,m])=>{
  m.material.opacity=k===id?.72:.38;m.material.emissive.setHex(k===id?0x392a17:0x000000);
 });
 document.querySelectorAll("[data-courtyard-select]").forEach(b=>b.classList.toggle("active",b.dataset.courtyardSelect===id));
 const title=document.getElementById("model-courtyard-selected-title");
 const copy=document.getElementById("model-courtyard-selected-copy");
 const source=document.getElementById("model-courtyard-selected-source");
 if(title)title.textContent=data.name[lang];
 if(copy)copy.textContent=data.desc[lang];
 if(source)source.textContent=data.source[lang];
 if(focus){
  const target=new THREE.Vector3(data.center[0],.4,data.center[2]);
  controls.target.copy(target);camera.position.copy(target).add(new THREE.Vector3(12,11,13));controls.update();
 }
}
function setLanguage(next){lang=next==="tr"?"tr":"en";setLabels();selectZone(selectedZone);selectCourtyard(selectedCourtyard,false);if(detailGroup){buildRoomLabels();refreshOverviewObjects();updateRoomSelection(selectedRoom,false);}}
function resetView(){camera.position.set(26,26,30);controls.target.set(-1.7,.2,.6);controls.update();}

addBox("site-base",0,-.55,0,24,.45,35,mat.ground);
const grid=new THREE.GridHelper(34,34,0x66736b,0x3a494a);grid.position.y=-.30;scene.add(grid);
// Palace-wide A–D zones follow the numbered Inner Palace plan.
addZone("A",.2,11,10.2,7.5,mat.court);
addZone("B",0,1.8,9.2,7.5,mat.alt);
addZone("D",0,-8.2,10,7.2,mat.garden);
addZone("C",-7.7,2,8,15,mat.harem);
// Generic adjacent forms are only orientation guides.
addBox("second-court-walkway",.1,.15,6.2,2.2,.16,1.7,mat.path,"A");
addBox("third-court-walkway",0,.15,-3.2,2,.16,1.7,mat.path,"B");
[[-1,1.7,2,2.2,1.8,"B"],[3.5,1.8,2.4,2.5,2.1,"B"],[-4,11,2,2.2,1.5,"A"],[4,11,2.1,2.5,1.7,"A"],[-3.5,-8.1,2.4,2.8,1.2,"D"],[3.5,-8,2.8,2.8,1.4,"D"]].forEach(v=>addVolume(v[0],v[1],v[2],v[3],v[4],v[5]));
// Five plan-indexed study zones; the highlighted plans may include adjacent rooms and structures.
Object.keys(courtyardInfo).forEach(addCourtyardShape);
// Hünkâr Sofası is shown as a separate approximate massing element, not as a sixth courtyard.
addVolume(-6.65,-.45,2.15,1.65,2.2,"C","Hünkâr Sofası · indicative massing");
// Hünkâr Sofası label is rebuilt with the other language-dependent scene labels.
// Source-based access markers. Exact coordinates have not been surveyed.
addPin("Carriage Gate",-4.55,8.5);
addPin("Aviary Gate",-4.55,4.8);
// Three-storey barracks and plain west-side arcade massing guide.
addVolume(-8.35,7.0,1.8,1.8,2.7,"C","Black Eunuchs’ Barracks · schematic · three storeys");
const arcadeMaterial=new THREE.MeshStandardMaterial({color:0xb5a17d,roughness:.8});
[-1.1,0,1.1].forEach(offset=>{
 const column=new THREE.Mesh(new THREE.CylinderGeometry(.11,.13,2.35,12),arcadeMaterial);
 column.position.set(-10.8,1.48,6.4+offset);column.name="Karaağalar west arcade";column.userData.zoneId="C";scene.add(column);featureMeshes.push(column);
});
addBox("Karaağalar west arcade lintel",-10.8,2.55,6.4,.24,.16,3.5,arcadeMaterial,"C");

setLabels();selectZone("C");

// ---- Karaağalar ground-floor detail: source plan p.154 / printed p.154 ----
// The source drawing includes a 0–25 m scale bar. Geometry is traced from that scale
// and the labelled room blocks; it remains schematic, not a measured restitution.
detailGroup=new THREE.Group();detailGroup.name="Karaağalar ground-floor study";detailGroup.visible=false;scene.add(detailGroup);
function refreshOverviewObjects(){
 overviewObjects=scene.children.filter(object=>object!==detailGroup);
 overviewObjects.forEach(object=>{object.visible=object.isLight?true:roomMode==="overview";});
 detailGroup.visible=roomMode==="kara";
}
function pixelsToWorld(px,py){
 const metresPerPixel=25/452;
 return {x:(px-692)*metresPerPixel,z:(py-495)*metresPerPixel};
}
function boundsToWorld(bounds){
 const a=pixelsToWorld(bounds[0],bounds[1]),b=pixelsToWorld(bounds[2],bounds[3]);
 return {x:(a.x+b.x)/2,z:(a.z+b.z)/2,w:(bounds[2]-bounds[0])*(25/452),d:(bounds[3]-bounds[1])*(25/452)};
}
const karaRoomData={
 revakli:{
  name:{en:"Covered Arcade Walkway (Revaklı Yol)",tr:"Revaklı Yol"},
  desc:{
   en:"Tokmak describes a long, roofed passage from Şadırvanlı Sofa to the main Harem Gate, with arcades and eaves along both sides. It is a route through the Karaağalar area, not an enclosed room.",
   tr:"Tokmak, Şadırvanlı Sofa’dan asıl Harem Kapısı’na uzanan, iki tarafında saçak ve revaklar bulunan uzun, üstü örtülü bir geçit tarif eder. Kapalı bir oda değil, Karaağalar bölümünden geçen bir güzergâhtır."
  },
  source:{en:"Tokmak 2022, PDF pp. 52–54 (printed pp. 32–34); Ürkmez 2022, PDF pp. 131–132.",tr:"Tokmak 2022, PDF s. 52–54 (basılı s. 32–34); Ürkmez 2022, PDF s. 131–132."},
  bounds:[230,385,850,485],height:.6,type:"passage"
 },
 shadirvan:{
  name:{en:"Fountain Sofa (Şadırvanlı Sofa)",tr:"Şadırvanlı Sofa"},
  desc:{
   en:"A named sofa at the eastern end of the long Karaağalar route. Tokmak uses it as the point from which the covered way runs toward the main Harem Gate.",
   tr:"Karaağalar güzergâhının doğu ucunda yer alan sofa. Tokmak, üstü örtülü yolun buradan asıl Harem Kapısı’na uzandığını belirtir."
  },
  source:{en:"Uluköylü 2023, PDF p. 175 (printed p. 154); Tokmak 2022, PDF pp. 52–54.",tr:"Uluköylü 2023, PDF s. 175 (basılı s. 154); Tokmak 2022, PDF s. 52–54."},
  bounds:[845,350,1100,485],height:2.5,type:"sofa"
 },
 dolapli:{
  name:{en:"Cupboard Sofa (Dolaplı Sofa)",tr:"Dolaplı Sofa"},
  desc:{
   en:"A separate sofa space labelled at the eastern end of the plan, next to Şadırvanlı Sofa. The plan establishes its location; further room history and decoration are not yet assigned.",
   tr:"Planda Şadırvanlı Sofa’nın doğusunda işaretlenen ayrı bir sofa mekânıdır. Plan konumunu gösterir; kullanım tarihi ve bezemeleri henüz ayrıntılı biçimde eşleştirilmedi."
  },
  source:{en:"Uluköylü 2023, PDF p. 175 (printed p. 154).",tr:"Uluköylü 2023, PDF s. 175 (basılı s. 154)."},
  bounds:[1090,325,1255,475],height:2.5,type:"sofa"
 },
 barracks:{
  name:{en:"Black Eunuchs’ Barracks (Karaağalar Koğuşu)",tr:"Karaağalar Koğuşu"},
  desc:{
   en:"The main long barracks is labelled in Uluköylü’s ground-floor plan. Tokmak describes three levels: the ground floor for the başkapı gulamı, the first floor for neferler and the second floor for ortancalar. This view models the ground-floor footprint only; upper floors are not yet reconstructed.",
   tr:"Uluköylü’nün zemin kat planında uzun koğuş yapısı olarak işaretlenir. Tokmak üç katı tarif eder: zemin kat başkapı gulamına, birinci kat neferlere, ikinci kat ortancalara ayrılmıştır. Bu görünüm yalnızca zemin kat ayak izini gösterir; üst katlar henüz modellenmemiştir."
  },
  source:{en:"Uluköylü 2023, PDF p. 175 (printed p. 154); Tokmak 2022, PDF p. 53 (printed p. 33).",tr:"Uluköylü 2023, PDF s. 175 (basılı s. 154); Tokmak 2022, PDF s. 53 (basılı s. 33)."},
  bounds:[515,485,890,670],height:2.6,type:"barracks"
 },
 mosque:{
  name:{en:"Mosque of the Black Eunuchs (Karaağalar Camii)",tr:"Karaağalar Camii"},
  desc:{
   en:"A mosque is labelled immediately beside the Black Eunuchs’ Barracks in the source plan. Its exact interior arrangement and decorative programme will be modelled after the dedicated mosque and tile records are checked.",
   tr:"Kaynak planda Karaağalar Koğuşu’nun hemen yanında mescit/cami olarak işaretlenir. İç düzeni ve bezeme programı, camiye ve çinilere ilişkin özel kayıtlar incelendikten sonra modellenir."
  },
  source:{en:"Uluköylü 2023, PDF p. 175 (printed p. 154); Tokmak 2022, PDF pp. 52–54.",tr:"Uluköylü 2023, PDF s. 175 (basılı s. 154); Tokmak 2022, PDF s. 52–54."},
  bounds:[875,440,1035,620],height:2.7,type:"religious"
 },
 darussaade:{
  name:{en:"Chief Black Eunuch’s Apartment (Darüssaade Ağası Dairesi)",tr:"Darüssaade Ağası Dairesi"},
  desc:{
   en:"The plan labels the apartment on the western side of the Karaağalar study. Uluköylü also identifies it among the spaces reached from this courtyard. The private bath and toilet are not separated as independent rooms in this first model.",
   tr:"Plan, daireyi Karaağalar çalışma alanının batı tarafında işaretler. Uluköylü de bu mekânı taşlıktan ulaşılan bölümler arasında sayar. Özel hamam ve hela bu ilk modelde ayrı odalar olarak ayrıştırılmadı."
  },
  source:{en:"Uluköylü 2023, PDF p. 175 (printed p. 154) and p. 177 (printed p. 156).",tr:"Uluköylü 2023, PDF s. 175 (basılı s. 154) ve s. 177 (basılı s. 156)."},
  bounds:[160,430,315,595],height:2.7,type:"apartment"
 },
 hazinedar:{
  name:{en:"Hazinedar Ağa Barracks",tr:"Hazinedar Ağa Koğuşu"},
  desc:{
   en:"This service quarter is labelled in the upper strip of the ground-floor drawing. The plan confirms the name and relative location; its detailed use, occupants by period and construction chronology remain under review.",
   tr:"Zemin kat çiziminin üst sırasındaki hizmet mekânı olarak işaretlenir. Plan adı ve göreli konumu doğrular; dönemlere göre kullanıcıları, ayrıntılı işlevi ve inşa kronolojisi ayrıca araştırılacak."
  },
  source:{en:"Uluköylü 2023, PDF p. 175 (printed p. 154).",tr:"Uluköylü 2023, PDF s. 175 (basılı s. 154)."},
  bounds:[295,270,455,380],height:2.5,type:"service"
 },
 dwarfs:{
  name:{en:"Dwarfs’ Apartment (Cüceler Dairesi)",tr:"Cüceler Dairesi"},
  desc:{
   en:"A named apartment above the main Karaağalar barracks in the source plan. Its independent footprint is shown schematically from the drawing.",
   tr:"Kaynak planda Karaağalar Koğuşu’nun üst tarafında isimlendirilmiş dairedir. Bağımsız ayak izi çizimden şematik olarak çıkarılmıştır."
  },
  source:{en:"Uluköylü 2023, PDF p. 175 (printed p. 154).",tr:"Uluköylü 2023, PDF s. 175 (basılı s. 154)."},
  bounds:[520,280,650,390],height:2.5,type:"service"
 },
 companions:{
  name:{en:"Companions’ Apartment (Müsahipler Dairesi)",tr:"Müsahipler Dairesi"},
  desc:{
   en:"A long apartment labelled along the north side of the plan. The drawing provides its position and footprint relationship; room-by-room functions have not yet been assigned.",
   tr:"Planın kuzey tarafında uzun bir daire olarak işaretlenmiştir. Çizim konumunu ve ayak izini gösterir; oda oda işlevleri henüz belirlenmemiştir."
  },
  source:{en:"Uluköylü 2023, PDF p. 175 (printed p. 154).",tr:"Uluköylü 2023, PDF s. 175 (basılı s. 154)."},
  bounds:[635,270,865,390],height:2.5,type:"service"
 },
 justice:{
  name:{en:"Justice Tower (Adalet Kulesi)",tr:"Adalet Kulesi"},
  desc:{
   en:"The tower is labelled at the northeastern end of the plan. This model marks its footprint only; elevation and architectural details are not reconstructed.",
   tr:"Kulenin adı planın kuzeydoğu ucunda işaretlenmiştir. Bu model yalnızca ayak izini gösterir; yüksekliği ve mimari ayrıntıları henüz rekonstrükte edilmedi."
  },
  source:{en:"Uluköylü 2023, PDF p. 175 (printed p. 154).",tr:"Uluköylü 2023, PDF s. 175 (basılı s. 154)."},
  bounds:[865,215,1015,370],height:3.2,type:"tower"
 },
 toilets:{
  name:{en:"Toilets (Hela)",tr:"Helalar"},
  desc:{
   en:"The source plan labels the toilets beside the barracks. The present room grouping follows the plan’s overall block; individual cubicles are not reconstructed.",
   tr:"Kaynak planda helalar koğuşun yanında işaretlenmiştir. Model, planın genel yapı bloğunu izler; tek tek kabinler modellenmemiştir."
  },
  source:{en:"Uluköylü 2023, PDF p. 175 (printed p. 154).",tr:"Uluköylü 2023, PDF s. 175 (basılı s. 154)."},
  bounds:[405,525,555,715],height:2.3,type:"service"
 },
 bath:{
  name:{en:"Bath (labelled “Hamam” in the plan)",tr:"Hamam (planda bu adla işaretli)"},
  desc:{
   en:"The ground-floor plan labels a Hamam at the southwestern edge of the drawing. Uluköylü separately discusses the Karaağalar Hamamı on the Büyük Biniş ramp and says it is not directly connected to the courtyard. The identification of this plan label is therefore left open pending comparison with the dedicated bath plan.",
   tr:"Zemin kat planı çizimin güneybatı kenarında Hamam adıyla bir mekân gösterir. Uluköylü, Karaağalar Hamamı’nı ayrıca Büyük Biniş rampasında inceler ve taşlığa doğrudan bağlı olmadığını söyler. Bu nedenle plandaki Hamam etiketinin kimliği, özel hamam planıyla karşılaştırılana kadar açık bırakılmıştır."
  },
  source:{en:"Uluköylü 2023, PDF p. 175 (printed p. 154) and p. 177 (printed p. 156).",tr:"Uluköylü 2023, PDF s. 175 (basılı s. 154) ve s. 177 (basılı s. 156)."},
  bounds:[195,680,375,790],height:2.4,type:"bath"
 }
};
function detailBox(name,x,y,z,w,h,d,material,roomId){
 const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
 mesh.position.set(x,y+h/2,z);mesh.name=name;
 if(roomId)mesh.userData.roomId=roomId;
 detailGroup.add(mesh);if(roomId)roomClickable.push(mesh);return mesh;
}
function makeRoomLabel(text,x,y,z,width=5){
 const cv=document.createElement("canvas");cv.width=640;cv.height=150;
 const ctx=cv.getContext("2d");ctx.fillStyle="rgba(20,29,31,.92)";ctx.strokeStyle="rgba(219,188,135,.94)";ctx.lineWidth=5;
 ctx.beginPath();ctx.roundRect(5,5,630,140,22);ctx.fill();ctx.stroke();
 ctx.fillStyle="#f1e7d7";ctx.font="bold 37px system-ui,sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(text,320,76,590);
 const texture=new THREE.CanvasTexture(cv);texture.colorSpace=THREE.SRGBColorSpace;
 const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthTest:false}));
 sprite.position.set(x,y,z);sprite.scale.set(width,width*.235,1);detailGroup.add(sprite);roomLabels[text]=sprite;return sprite;
}
function buildRoomLabels(){
 Object.values(roomLabels).forEach(sprite=>{detailGroup.remove(sprite);sprite.material.map?.dispose();sprite.material.dispose();});
 Object.keys(roomLabels).forEach(k=>delete roomLabels[k]);
 Object.entries(karaRoomData).forEach(([id,room])=>{
  const p=boundsToWorld(room.bounds),title=room.name[lang].split(" (")[0];
  const label=makeRoomLabel(title,p.x,room.height+1.2,p.z,Math.max(3.6,Math.min(8,p.w*.82)));
  label.visible=labelsVisible;
 });
}
function addKaraRoom(id,room){
 const p=boundsToWorld(room.bounds),h=room.height||2.5;
 const palette={
  passage:0xb3a17c,sofa:0xb4a17d,barracks:0xa98d61,religious:0x7e9a93,
  apartment:0x9c927a,service:0x928c7d,tower:0x847a67,bath:0x819b9d
 };
 const floorMat=new THREE.MeshStandardMaterial({color:palette[room.type]||0x9a927e,roughness:.92,emissive:0x000000});
 const floor=detailBox(room.name.en,p.x,.1,p.z,p.w,.18,p.d,floorMat,id);
 floor.userData.roomId=id;roomMeshes[id]=floor;
 const wallMat=new THREE.MeshStandardMaterial({color:0xd0c7b3,roughness:.94});
 const t=.16,wallHeight=Math.min(h,2.45);
 detailBox(id+" north wall",p.x,.28,p.z-p.d/2,p.w,wallHeight,t,wallMat,id);
 detailBox(id+" south wall",p.x,.28,p.z+p.d/2,p.w,wallHeight,t,wallMat,id);
 detailBox(id+" west wall",p.x-p.w/2,.28,p.z,t,wallHeight,p.d,wallMat,id);
 detailBox(id+" east wall",p.x+p.w/2,.28,p.z,t,wallHeight,p.d,wallMat,id);
}
function updateRoomSelection(id,focus=true){
 const room=karaRoomData[id];if(!room)return;selectedRoom=id;
 Object.entries(roomMeshes).forEach(([key,mesh])=>{
  mesh.material.emissive.setHex(key===id?0x3d2e19:0x000000);
 });
 document.querySelectorAll("[data-room-select]").forEach(button=>button.classList.toggle("active",button.dataset.roomSelect===id));
 const title=document.getElementById("model-room-selected-title");
 const copy=document.getElementById("model-room-selected-copy");
 const source=document.getElementById("model-room-selected-source");
 if(title)title.textContent=room.name[lang];
 if(copy)copy.textContent=room.desc[lang];
 if(source)source.textContent=room.source[lang];
 if(focus){
  const p=boundsToWorld(room.bounds),target=new THREE.Vector3(p.x,.25,p.z);
  controls.target.copy(target);
  camera.position.copy(target).add(new THREE.Vector3(0,Math.max(15,p.w*.8),Math.max(17,p.d*1.4)));
  controls.update();
 }
}
function setRoomMode(mode){
 roomMode=mode==="kara"?"kara":"overview";
 refreshOverviewObjects();
 const panel=document.getElementById("kara-plan-panel");
 const open=document.getElementById("model-open-kara");
 const back=document.getElementById("model-back-overview");
 if(panel)panel.hidden=roomMode!=="kara";
 if(open)open.hidden=roomMode==="kara";
 if(back)back.hidden=roomMode!=="kara";
 stage.classList.toggle("detail-mode",roomMode==="kara");
 const badge=stage.querySelector(".model-stage-badge");
 if(badge)badge.textContent=roomMode==="kara"
  ?(lang==="en"?"KARAAĞALAR · GROUND FLOOR · SOURCE-TRACED SCHEMATIC":"KARAAĞALAR · ZEMİN KAT · KAYNAK ÇİZİMDEN ŞEMATİK")
  :(lang==="en"?"SCHEMATIC · HAREM ENVELOPE APPROXIMATELY SCALED · INTERIOR PENDING":"ŞEMATİK · HAREM DIŞ ÖLÇÜLERİ YAKLAŞIK ÖLÇEKLİ · İÇ PLAN BEKLİYOR");
 if(roomMode==="kara"){
  camera.position.set(0,72,48);controls.target.set(0,.2,0);controls.update();
  updateRoomSelection(selectedRoom||"barracks",false);
 }else resetView();
}
function buildKaraGroundFloor(){
 const baseMaterial=new THREE.MeshStandardMaterial({color:0x5e6259,roughness:1});
 detailBox("Karaağalar plan base",0,-.55,0,66,.42,36,baseMaterial);
 const ground=new THREE.Mesh(new THREE.GridHelper(64,64,0x7d806f,0x414a48));ground.position.y=-.31;detailGroup.add(ground);
 Object.entries(karaRoomData).forEach(([id,room])=>addKaraRoom(id,room));
 // Open circulation / arcade zone shown separately from enclosed rooms.
 const corridor=karaRoomData.revakli,bounds=boundsToWorld(corridor.bounds);
 const stoneMat=new THREE.MeshStandardMaterial({color:0xb7a98d,roughness:1});
 detailBox("Revaklı Yol paving",bounds.x,.12,bounds.z,bounds.w,.12,bounds.d,stoneMat,"revakli");
 // Double arcade as a simple guide, not ornament reconstruction.
 const columnMat=new THREE.MeshStandardMaterial({color:0xd3c4a7,roughness:.8});
 for(let i=0;i<9;i++){
  const x=bounds.x-bounds.w/2+1.0+i*(bounds.w-2)/(8);
  [-1,1].forEach(side=>{
   const column=new THREE.Mesh(new THREE.CylinderGeometry(.14,.16,2.35,12),columnMat);
   column.position.set(x,1.3,bounds.z+side*(bounds.d/2-.38));column.name="Revaklı Yol arcade column";detailGroup.add(column);
  });
 }
 const scaleMark=new THREE.Mesh(new THREE.BoxGeometry(25,.08,.12),new THREE.MeshStandardMaterial({color:0xd6bd92}));
 scaleMark.position.set(0,.22,17);detailGroup.add(scaleMark);
 buildRoomLabels();
}
buildKaraGroundFloor();
refreshOverviewObjects();

document.querySelectorAll("[data-courtyard-select]").forEach(button=>button.addEventListener("click",()=>selectCourtyard(button.dataset.courtyardSelect,true)));
document.querySelectorAll("[data-zone-select]").forEach(button=>button.addEventListener("click",()=>selectZone(button.dataset.zoneSelect)));
document.getElementById("model-reset").addEventListener("click",()=>{if(roomMode==="kara"){camera.position.set(0,72,48);controls.target.set(0,.2,0);controls.update();updateRoomSelection(selectedRoom,false);}else resetView();});
document.getElementById("model-open-kara").addEventListener("click",()=>setRoomMode("kara"));
document.getElementById("model-back-overview").addEventListener("click",()=>setRoomMode("overview"));
document.querySelectorAll("[data-room-select]").forEach(button=>button.addEventListener("click",()=>updateRoomSelection(button.dataset.roomSelect,true)));
const labelsButton=document.getElementById("model-labels");
labelsButton.addEventListener("click",()=>{
 labelsVisible=!labelsVisible;labelsButton.setAttribute("aria-pressed",String(labelsVisible));
 Object.values(featureSprites).forEach(s=>s.visible=labelsVisible);
 Object.values(courtLabelSprites).forEach(s=>s.visible=labelsVisible);
 Object.values(roomLabels).forEach(s=>s.visible=labelsVisible);
});
const ray=new THREE.Raycaster(),pointer=new THREE.Vector2();
renderer.domElement.addEventListener("pointerup",event=>{
 const r=canvas.getBoundingClientRect();pointer.x=((event.clientX-r.left)/r.width)*2-1;pointer.y=-((event.clientY-r.top)/r.height)*2+1;
 ray.setFromCamera(pointer,camera);
 const targets=roomMode==="kara"?roomClickable:[...Object.values(zoneMeshes),...featureMeshes];
 const hits=ray.intersectObjects(targets,false);
 if(hits.length){const hit=hits[0].object;if(roomMode==="kara"&&hit.userData.roomId)updateRoomSelection(hit.userData.roomId,true);else if(hit.userData.courtyardId)selectCourtyard(hit.userData.courtyardId,true);else if(hit.userData.zoneId)selectZone(hit.userData.zoneId);}
});
renderer.domElement.addEventListener("pointermove",event=>{
 const r=canvas.getBoundingClientRect();pointer.x=((event.clientX-r.left)/r.width)*2-1;pointer.y=-((event.clientY-r.top)/r.height)*2+1;
 ray.setFromCamera(pointer,camera);
 const targets=roomMode==="kara"?roomClickable:[...Object.values(zoneMeshes),...featureMeshes];
 canvas.style.cursor=ray.intersectObjects(targets,false).length?"pointer":"grab";
});
window.addEventListener("atlas-languagechange",event=>setLanguage(event.detail?.language||document.documentElement.lang));
function resize(){const w=stage.clientWidth,h=stage.clientHeight;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);}
new ResizeObserver(resize).observe(stage);window.addEventListener("resize",resize);resize();
function animate(){requestAnimationFrame(animate);controls.update();renderer.render(scene,camera);}animate();
