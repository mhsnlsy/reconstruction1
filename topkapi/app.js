const sources=[
 {id:"tiles17",title:"Harem Dairesi 17. Yüzyıl Çini Pano Tasarımları",pages:635,topic:"Harem'deki 17. yüzyıl çini pano tasarımları, motif ve kompozisyon incelemeleri."},
 {id:"ortayli",title:"İlber Ortaylı · Osmanlı Sarayında Hayat",pages:133,topic:"Saray yaşamı, kurumları ve mekânların tarihsel bağlamı."},
 {id:"catalog",title:"Harem Dairesindeki Çinilerin İncelenip Kataloglanması",pages:182,topic:"Harem'deki çinilerin mekân ve duvar bazında belgelenmesi; eksik ve hasarlı örnekler."},
 {id:"cariye",title:"Cariyeler ve Karaağalar Taşlıklarının Dönüşümü",pages:319,topic:"Cariyeler ve Karaağalar bölümlerinin mekânsal ve tarihsel dönüşümü."},
 {id:"hunkar",title:"Hünkâr Sofası ve Çevre Yapıları",pages:229,topic:"Hünkâr Sofası ile çevresindeki yapı ve mekân ilişkileri."},
 {id:"valide",title:"Valide ve İkbâller Taşlıklarının Dönüşümü",pages:536,topic:"Valide Sultan ve ikballer taşlıklarının tarihsel dönüşümü."},
 {id:"water",title:"Saraydaki Su Mimarisi",pages:696,topic:"Sarayın su yapıları, çeşmeler, havuzlar ve ilgili mimari unsurlar."},
 {id:"second",title:"İkinci Avlunun Dönüşümü ve Kayıp Mekânları",pages:209,topic:"İkinci avluda dönüşen veya ortadan kalkmış mekânların araştırılması."}
];
const places=[
 {id:"harembas",name:"Harem",group:"Genel alan",summary:"Harem, sarayın kendi içinde avlular, taşlıklar, odalar, sofalar ve geçitlerden oluşan katmanlı mekân ağıdır. Bu kayıt, alt mekânların birlikte incelenmesi için üst başlıktır.",sources:["cariye","valide","hunkar","catalog"],note:"Bu kayıt genel alan başlığıdır; sınır ve yapı geometrisi tarihî plan üzerinden belirlenecek."},
 {id:"valide",name:"Valide Sultan Taşlığı",group:"Taşlıklar",summary:"Valide Sultan ve İkballer Taşlıklarının Dönüşümü başlıklı araştırmanın doğrudan çalışma alanıdır.",sources:["valide","catalog"],note:"Güncel plan üzerindeki kesin konumu, kapı bağlantıları ve dönemsel sınırları çizimlerle doğrulanacak."},
 {id:"ikballer",name:"İkballer Taşlığı",group:"Taşlıklar",summary:"Valide Sultan ve İkballer Taşlıklarının Dönüşümü başlıklı çalışmada Valide Sultan bölümüyle birlikte ele alınır.",sources:["valide"],note:"Taşlığın sınırları ve farklı dönemlerdeki kullanım düzeni kaynak sayfalarıyla eşleştirilecek."},
 {id:"cariyeler",name:"Cariyeler Taşlığı",group:"Taşlıklar",summary:"Cariyeler ve Karaağalar Taşlıklarının Dönüşümü başlıklı araştırmanın çalışma alanlarından biridir.",sources:["cariye"],note:"Oda ve geçit bağlantıları henüz koordinatlandırılmadı."},
 {id:"karaagalar",name:"Karaağalar Taşlığı",group:"Taşlıklar",summary:"Cariyeler ve Karaağalar Taşlıklarının Dönüşümü başlıklı araştırmanın ikinci temel çalışma alanıdır.",sources:["cariye","catalog"],note:"Taşlığın tarihsel katmanları ve bugünkü görülebilir bölümleri ayrıca işaretlenecek."},
 {id:"hunkar",name:"Hünkâr Sofası",group:"Hünkâr bölümü",summary:"Hünkâr Sofası ve Çevre Yapıları başlıklı araştırmada doğrudan incelenen mekândır.",sources:["hunkar","catalog"],note:"Çevre yapılarıyla kapı ve dolaşım ilişkileri plan üzerinden çıkarılacak."},
 {id:"sadirvan",name:"Şadırvanlı Sofa",group:"Sofalar ve odalar",summary:"Çini katalog araştırmasının fotoğraf ve tanımlama başlıklarında adı geçen mekânlardan biridir. Yazı şeridi ve çini pano kayıtları ayrıntılı sayfa incelemesiyle doğrulanacak.",sources:["catalog","tiles17"],note:"Çinilerin duvardaki kesin yerleri ve tarihlendirmeleri katalog sayfaları incelenerek kesinleştirilecek."},
 {id:"cesmeli",name:"Çeşmeli Sofa",group:"Sofalar ve odalar",summary:"Çini katalog araştırmasında adı geçen mekânlardan biridir. Mavi-beyaz çinilere ilişkin ilk eşleştirme sayfa ve fotoğraf referansıyla doğrulanacak.",sources:["catalog","tiles17"],note:"Çini grubunun üretim dönemi ve oda içindeki duvar konumu henüz kesin kayıt değil."},
 {id:"murad",name:"III. Murad Has Odası",group:"Hünkâr bölümü",summary:"Harem çini araştırmalarında adı geçen önemli bir bezeme mekânıdır. Bahar ağaçlı pano kaydı katalogla birlikte karşılaştırılacak.",sources:["catalog","tiles17","hunkar"],note:"Odanın inşa/yenileme tarihleri ile mevcut çini panoların tarihleri ayrı alanlarda tutulacak."},
 {id:"namaz",name:"Valide Sultan Namaz Odası",group:"Valide Sultan bölümü",summary:"Harem çini katalog araştırmasında adı geçen mekânlardan biridir.",sources:["catalog","valide"],note:"Çini pano sayısı, kompozisyonu ve üretim tarihi sayfa bazında doğrulanacak."},
 {id:"ciftekas",name:"Çifte Kasırlar",group:"Hünkâr bölümü",summary:"Harem çini katalog araştırmasının kapsadığı mekânlar arasındadır. Kütahya ve farklı dönem çinilerine dair ilk eşleştirmeler ayrıca incelenecek.",sources:["catalog","tiles17"],note:"Mekânda görülen çinilerin farklı tarihlerde eklenmiş olma olasılığı nedeniyle tek dönem etiketi kullanılmayacak."},
 {id:"mescit",name:"Karaağalar Mescidi",group:"Karaağalar bölümü",summary:"Harem çini araştırmasında mihrap ve pano bezemeleriyle ilişkilendirilen mekândır.",sources:["catalog","cariye"],note:"Mihrap ve pano kayıtları fotoğraf, sayfa ve güncel mekân konumuyla eşleştirilecek."}
];
const $=id=>document.getElementById(id);
function sourceName(id){return sources.find(s=>s.id===id)?.title||id}
function renderSources(){
 $("source-list").innerHTML=sources.map(s=>'<article class="source-card"><strong>'+s.title+'</strong><span>'+s.pages+' sayfa · PDF</span><p>'+s.topic+'</p></article>').join("");
}
function selectPlace(p){
 document.querySelectorAll(".place").forEach(b=>b.classList.toggle("active",b.dataset.id===p.id));
 $("place-title").textContent=p.name;$("place-name").textContent=p.name;$("place-summary").textContent=p.summary;
 $("place-location").textContent="Tarihî planla doğrulanacak";$("place-date").textContent="Kaynak sayfaları incelenecek";$("place-tiles").textContent=p.sources.includes("catalog")?"Katalog bağlantısı var · ayrıntı doğrulanacak":"Henüz doğrudan eşleştirme yok";
 $("place-note").textContent=p.note;$("place-sources").innerHTML=p.sources.map(id=>'<li>'+sourceName(id)+'</li>').join("");
}
function renderPlaces(query=""){
 const filtered=places.filter(p=>(p.name+" "+p.group).toLocaleLowerCase("tr").includes(query.toLocaleLowerCase("tr")));
 const groups=[...new Set(filtered.map(p=>p.group))];
 $("place-list").innerHTML=groups.map(g=>'<div class="group-title">'+g.toLocaleUpperCase("tr")+'</div>'+filtered.filter(p=>p.group===g).map(p=>'<button class="place" data-id="'+p.id+'">'+p.name+'<small>Kaynak kaydı · konum doğrulanacak</small></button>').join("")).join("");
 $("place-list").querySelectorAll(".place").forEach(b=>b.addEventListener("click",()=>selectPlace(places.find(p=>p.id===b.dataset.id))));
}
document.querySelectorAll(".tab").forEach(btn=>btn.addEventListener("click",()=>{
 document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x===btn));
 document.querySelectorAll(".view").forEach(x=>x.classList.toggle("active",x.id===btn.dataset.view));
}));
$("filter").addEventListener("input",e=>renderPlaces(e.target.value));
renderSources();renderPlaces();selectPlace(places[0]);