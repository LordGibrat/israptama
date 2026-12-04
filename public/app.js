'use strict';
let analysis = null;
let uploadedCSV = null;
let researchReport = null;
let researchLoading = null;
const $ = (selector) => document.querySelector(selector);
const hosted = !['localhost', '127.0.0.1'].includes(location.hostname);
const number = (value) => new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 1}).format(value);
const money = (value) => `${number(Math.round(value))} ₸`;
const dateLabel = (value) => {
  const [year,month,day]=value.split('-').map(Number);
  const months=['қаңтар','ақпан','наурыз','сәуір','мамыр','маусым','шілде','тамыз','қыркүйек','қазан','қараша','желтоқсан'];
  return `${day} ${months[month-1]} ${year}`;
};
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

function showView(name) {
  document.querySelectorAll('.view').forEach((view) => { view.hidden = view.id !== `view-${name}`; });
  $('#forecast-banner').hidden = name === 'reviews';
  document.querySelectorAll('.nav-item').forEach((button) => {
    const active = button.dataset.view === name;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  $('#breadcrumb').textContent = document.querySelector(`[data-view="${name}"]`).textContent.slice(1).trim();
  if (name === 'reviews') loadResearch();
}

function researchValue(value) { return Number(value).toFixed(3).replace('.', ','); }

function renderResearch(report) {
  researchReport = report;
  const test = report.splits.test;
  const validation = report.models;
  $('#research-rows').textContent = number(report.cleaning.usable_rows);
  $('#research-test').textContent = `${number(test.rows)} / ${test.recipes}`;
  $('#research-low').textContent = `${test.low_1_to_3} · ${number(test.low_prevalence * 100)}%`;
  $('#research-split').textContent = `${report.splits.train.recipes} / ${report.splits.validation.recipes} / ${test.recipes} рецепт`;
  const selected = report.deployment.model === 'baseline' ? 'сөздер ғана' : 'сөздер + таңбалар';
  $('#research-deployment').textContent = `Қызметтегі үлгі: ${selected}. Валидациядағы F1: ${researchValue(validation.baseline.validation.low_rating_f1)} және ${researchValue(validation.expanded.validation.low_rating_f1)}. Таңдау тестке дейін жасалды.`;
  const measures = [
    ['Төмен баға F1', 'low_rating_f1'],
    ['Average precision (AP)', 'average_precision'],
    ['Төмен бағаны табу үлесі', 'low_rating_recall'],
    ['Төмен баға белгісінің дәлдігі', 'low_rating_precision'],
    ['Теңгерілген дәлдік', 'balanced_accuracy'],
  ];
  $('#research-comparison').innerHTML = measures.map(([label, key]) => `<tr><td>${escapeHTML(label)}</td><td>${researchValue(validation.baseline.test[key])}</td><td>${researchValue(validation.expanded.test[key])}</td></tr>`).join('');
  const delta = validation.expanded.test.low_rating_f1 - validation.baseline.test.low_rating_f1;
  const interval = report.uncertainty;
  $('#research-uncertainty').textContent = `F1 айырмасы ${delta >= 0 ? '+' : ''}${researchValue(delta)}. Рецепт бойынша қайта іріктеудің 95% аралығы: ${researchValue(interval.lower_95)}…${researchValue(interval.upper_95)}. Аралық нөлді қамтиды, сондықтан артықшылық дәлелденген жоқ. AP үшін кездейсоқ негіз: ${researchValue(validation.baseline.test.prevalence_reference)}.`;
}

async function loadResearch() {
  if (researchReport || researchLoading) return researchLoading;
  researchLoading = (async () => {
    try {
      const response = await fetch('/api/research');
      if (!response.ok) throw new Error('Зерттеу нәтижесін жүктеу мүмкін болмады.');
      renderResearch(await response.json());
    } catch (error) {
      $('#research-deployment').textContent = error.message;
      $('#research-comparison').innerHTML = `<tr><td colspan="3">${escapeHTML(error.message)}</td></tr>`;
      researchLoading = null;
    }
  })();
  return researchLoading;
}

const reviewExamples = {
  positive: 'The banana bread was moist and delicious. I would happily bake it again.',
  critical: 'These muffins were awful. They came out dry and tasted bad. I will not make them again.',
};

function reviewChoice(candidate) {
  const label = candidate.label === 'low_rating' ? 'Төмен бағаға ұқсайды' : 'Жоғары бағаға ұқсайды';
  return `${label} · ұпай ${researchValue(candidate.low_rating_score)} / шек ${researchValue(candidate.threshold)}`;
}

async function classifyReview() {
  $('#review-error').hidden = true;
  $('#review-output').hidden = true;
  const button = $('#classify-review');
  button.disabled = true;
  try {
    const response = await fetch('/api/review', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({text: $('#review-input').value})});
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Пікірді талдау мүмкін болмады.');
    $('#review-verdict').textContent = body.label === 'low_rating' ? 'Төмен бағаға ұқсайды' : 'Жоғары бағаға ұқсайды';
    $('#review-verdict-note').textContent = `Валидацияда таңдалған үлгі: ${body.model === 'baseline' ? 'сөздер ғана' : 'сөздер + таңбалар'}. Бұл нақты рейтингті немесе тұтынушы сұранысын анықтамайды.`;
    $('#review-baseline').textContent = reviewChoice(body.candidates.baseline);
    $('#review-expanded').textContent = reviewChoice(body.candidates.expanded);
    $('#review-output').hidden = false;
  } catch (error) {
    $('#review-error').textContent = error.message;
    $('#review-error').hidden = false;
  } finally { button.disabled = false; }
}

function stat(label, value, note, highlight=false) {
  return `<div class="stat${highlight ? ' highlight' : ''}"><div class="stat-label">${escapeHTML(label)}</div><div class="stat-value">${escapeHTML(value)}</div><div class="stat-note">${escapeHTML(note)}</div></div>`;
}

function renderChart(rows) {
  const width=680, height=235, left=43, right=14, top=20, bottom=33;
  const ceiling=Math.ceil(Math.max(...rows.flatMap(r => [r.actual,r.model,r.baseline]),1)/50)*50;
  const x=(i)=>left+i*(width-left-right)/(rows.length-1);
  const y=(v)=>top+(1-v/ceiling)*(height-top-bottom);
  let svg=`<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="21 күндегі сұраныс, модель және өткен апта болжамының графигі"><title>Сұраныс пен болжам салыстыруы</title>`;
  for(let i=0;i<5;i++){
    const value=ceiling*i/4;
    svg+=`<line x1="${left}" y1="${y(value)}" x2="${width-right}" y2="${y(value)}" stroke="#e5d8c8"/><text x="${left-8}" y="${y(value)+4}" text-anchor="end" fill="#715f53" font-size="10">${Math.round(value)}</text>`;
  }
  const points=(key)=>rows.map((r,i)=>`${x(i)},${y(r[key])}`).join(' ');
  svg+=`<polygon points="${left},${y(0)} ${points('actual')} ${width-right},${y(0)}" fill="#f5e8d5"/>`;
  for(const [key,color,dash] of [['actual','#b9894c',''],['baseline','#81906c','4 5'],['model','#963e29','']]){
    svg+=`<polyline points="${points(key)}" fill="none" stroke="${color}" stroke-width="${key==='model'?2.5:1.6}" stroke-dasharray="${dash}" stroke-linejoin="round"/>`;
  }
  for(const i of [0,5,10,15,20]){
    svg+=`<text x="${x(i)}" y="${height-10}" text-anchor="middle" fill="#715f53" font-size="10">${rows[i].date.slice(5).replace('-','/')}</text>`;
  }
  $('#chart').innerHTML=svg+'</svg>';
}

const STORE = 'israptama.csv';
let approved = [];
const storage = {
  get() { try { return localStorage.getItem(STORE); } catch { return null; } },
  set(v) { try { localStorage.setItem(STORE, v); return true; } catch { return false; } },
  clear() { try { localStorage.removeItem(STORE); } catch { /* storage unavailable */ } },
};

function renderApproved() {
  const units=approved.reduce((t,v)=>t+v,0);
  const costs=analysis.products.map((p,i)=>approved[i]*p.cost);
  document.querySelectorAll('[data-cost]').forEach((cell,i)=>{cell.textContent=money(costs[i]);});
  const changed=analysis.products.filter((p,i)=>approved[i]!==p.quantity).length;
  $('#approved-total').textContent=`Бекітілгені: ${number(units)} дана · өндіріс құны ${money(costs.reduce((t,v)=>t+v,0))}${changed?` · қолмен өзгертілген өнім: ${changed}`:''}`;
  $('#hero-quantity-value').textContent=`${number(units)} дана`;
  $('#reset-approved').hidden=!changed;
}

function render(result) {
  analysis=result;
  approved=result.products.map(p=>p.quantity);
  const simulated = result.synthetic;
  const observedOnly = !simulated || result.uploaded_sample;
  $('#source-label').textContent=result.uploaded_sample?'ЖҮКТЕЛГЕН ЖАСАНДЫ ҮЛГІ':simulated?'ЖАСАНДЫ ТАРИХ · ДЕМО':'ЖҮКТЕЛГЕН ДЕРЕКТЕР';
  $('#source-note').textContent=result.uploaded_sample?'Жүктелген файл — жасанды үлгі. Нәтиже нақты наубайхана үнемін білдірмейді.':simulated?`Бастапқы экран ${result.days} күндік жасанды сатылым тарихына сүйенеді. Бұл нақты бизнес нәтижесі емес.`:'Бағалау байқалған сатылымға сүйенеді. Өнім жетіспеген күндерде шынайы сұраныс белгісіз.';
  $('#workspace-name').replaceChildren(document.createTextNode(simulated?'Астана · демо наубайхана':'Жүктелген деректер'));
  const localLabel=document.createElement('small');localLabel.textContent=hosted?'Vercel-де өңделеді':'Жергілікті режим';$('#workspace-name').append(localLabel);
  $('#buffer').value=result.buffer;
  $('#buffer-value').textContent=`${result.buffer}%`;
  $('#plan-subtitle').textContent=`${dateLabel(result.next_date)} · ${result.days} күндік тарих · ${result.products.length} өнім · қолданылған қосымша қор: ${result.buffer}%`;
  const quantity=result.products.reduce((total,p)=>total+p.quantity,0);
  const demand=result.products.reduce((total,p)=>total+p.forecast,0);
  const cost=result.products.reduce((total,p)=>total+p.production_cost,0);
  $('#plan-stats').innerHTML=stat('Пісіруге ұсынылатын көлем',`${number(quantity)} дана`,'Барлық өнімдер бойынша',true)+stat('Сұраныс болжамы',`${number(demand)} дана`,'Болжам; нақты тапсырыс емес')+stat('Жоспарланған өндіріс құны',money(cost),'Өнімдердің айнымалы өзіндік құны');
  const productArt=(name)=>({ 'Круассан':'croissant','Нан':'bread','Самса':'samsa' }[name]);
  $('#products').innerHTML=result.products.map((p)=>`<tr><td><div class="product-name"><span class="product-icon" aria-hidden="true">${productArt(p.name)?`<img src="/assets/${productArt(p.name)}.svg" alt="" width="52" height="44">`:'✳'}</span><span>${escapeHTML(p.name)}<small>БАҒАСЫ ${money(p.price)}</small></span></div></td><td data-label="Сұраныс болжамы">${number(p.forecast)} дана</td><td data-label="Болжам ауқымы">${number(p.lower)}–${number(p.upper)}</td><td data-label="Пісіру ұсынысы"><span class="quantity-pill">${number(p.quantity)} дана</span></td><td data-label="Бекітілген саны"><input class="approved" type="number" inputmode="numeric" min="0" max="1000000" step="1" value="${p.quantity}" aria-label="${escapeHTML(p.name)}: бекітілген саны"></td><td data-label="Өндіріс құны" data-cost>${money(p.production_cost)}</td></tr>`).join('');
  renderApproved();
  $('#product-count').textContent=`${result.products.length} өнім`;
  $('#actual-label').textContent=observedOnly?'Байқалған сатылым':'Үлгідегі сұраныс';
  renderChart(result.chart);
  $('#evaluation-period').textContent=`${dateLabel(result.evaluation_start)} — ${dateLabel(result.end_date)} · ${result.evaluation_days} күн`;
  $('#evidence-note').textContent=observedOnly?'Бұл — байқалған сатылымды сұраныстың төменгі шегі ретінде алған сценарий. Нақты жоғалған сатылым мен үнемді осы деректерден анықтау мүмкін емес.':'Жасанды сұраныс негізіндегі симуляция. Әр күннің шынайы үлгі сұранысы тек бағалауға қолданылады; модельге берілмейді.';
  const m=result.metrics.model, b=result.metrics.baseline;
  const wape=(v)=>v===null?'—':`${number(v)}%`;
  $('#evaluation-stats').innerHTML=stat('Сценарийдегі пайда айырмасы',`${result.profit_delta>=0?'+':''}${money(result.profit_delta)}`,'Israptama − өткен апта тәсілі',true)+stat('Болжам қатесі · WAPE',wape(m.wape),'Төмен мән жақсы; дәлдік пайызы емес')+stat('Сценарийдегі артық өнім',`${number(m.waste)} дана`,'Соңғы 21 күн бойынша');
  const comparison=[['Болжам қатесі · WAPE',wape(b.wape),wape(m.wape)],['Маржалық пайда · сценарий',money(b.profit),money(m.profit)],['Сатылмаған өнім · сценарий',`${number(b.waste)} дана`,`${number(m.waste)} дана`],['Өтелмеген сұраныс · сценарий',`${number(b.missed)} дана`,`${number(m.missed)} дана`]];
  $('#comparison').innerHTML=comparison.map(r=>`<tr>${r.map(c=>`<td>${escapeHTML(c)}</td>`).join('')}</tr>`).join('');
  $('#stockout-note').textContent=`Тексеріс кезеңіндегі ${result.evaluation_rows} өнім-күннің ${result.stockout_rows}-інде барлық пісірілген өнім сатылған. Мұндай күндерде сатылым сұранысты толық көрсетпеуі мүмкін.`;
  $('#dataset-summary').textContent=`${simulated?'Жасанды үлгі':'Жүктелген кесте'} · ${result.rows} жол · ${result.days} күн · ${result.products.length} өнім · ${dateLabel(result.start_date)} — ${dateLabel(result.end_date)}`;
}

function busy(value) {
  $('#loading').hidden=!value;
  for(const id of ['recalculate','print-plan','download-plan','download-plan-ready','download-report','reset-sample']) $( `#${id}`).disabled=value || ((id.startsWith('download')||id.startsWith('print'))&&!analysis);
  $('#csv-file').disabled=value;
  $('#buffer').disabled=value;
}

async function requestAnalysis(csv, buffer) {
  const response=await fetch('/api/analyze',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({csv,buffer})});
  const body=await response.json();
  if(!response.ok) throw new Error(body.error || 'Талдау орындалмады.');
  return body;
}

async function update(csv=uploadedCSV, buffer=Number($('#buffer').value)) {
  $('#error').hidden=true;
  busy(true);
  try {
    const result=await requestAnalysis(csv,buffer);
    uploadedCSV=csv;
    render(result);
    return true;
  } catch(error) {
    $('#error').textContent=error.message;
    $('#error').hidden=false;
    return false;
  } finally { busy(false); }
}

function download(name,text,type) {
  const url=URL.createObjectURL(new Blob([text],{type}));
  const link=document.createElement('a');link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function csvCell(value) {
  let text=String(value);
  if(/^[=+\-@\t\r]/.test(text)) text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}

function renderUploadSuccess(fileName, result) {
  const sample = Boolean(result.synthetic);
  $('#upload-success-title').textContent=sample?'Жасанды үлгі жүктелді. Жоспар дайын.':'Деректер жүктелді. Ертеңгі жоспар дайын.';
  $('#upload-success-details').textContent=`${fileName} · ${number(result.rows)} жол · ${result.products.length} өнім · ${dateLabel(result.start_date)} — ${dateLabel(result.end_date)}. ${dateLabel(result.next_date)} күніне ұсыныс дайын.`;
  $('#upload-success-note').textContent=`${sample?'Бұл — жасанды үлгі, нақты бизнес нәтижесі емес. ':''}${hosted?'Файл Vercel серверінде осы сұрау кезінде өңделеді.':'Файл осы компьютерде өңделеді.'} Сервер сақтамайды. Бетті жаңартқаннан кейін де қалуы үшін «Деректер» бөлімінде есте сақтауды қосыңыз.`;
  $('#upload-success').hidden=false;
}

document.querySelectorAll('.nav-item').forEach(button=>button.addEventListener('click',()=>showView(button.dataset.view)));
if (hosted) {
  $('.review-action-row > span').textContent='Vercel-де өңделеді · қолданба сақтамайды';
  $('.upload-panel .privacy').textContent='Файл Vercel серверінде осы сұрау кезінде өңделеді. Қолданба оны сақтамайды.';
}
document.querySelectorAll('[data-open-view]').forEach(button=>button.addEventListener('click',()=>showView(button.dataset.openView)));
document.querySelectorAll('[data-review-example]').forEach(button=>button.addEventListener('click',()=>{
  $('#review-input').value = reviewExamples[button.dataset.reviewExample];
  $('#review-error').hidden = true;
  $('#review-output').hidden = true;
  $('#review-input').focus();
}));
$('#classify-review').addEventListener('click',classifyReview);
$('#buffer').addEventListener('input',()=>{$('#buffer-value').textContent=`${$('#buffer').value}%`;});
$('#recalculate').addEventListener('click',()=>update());
$('#reset-sample').addEventListener('click',async()=>{
  if(await update(null,0)){
    $('#upload-success').hidden=true;
    storage.clear();$('#remember').checked=false;
    $('#buffer').value=0;$('#buffer-value').textContent='0%';$('#csv-file').value='';$('#file-name').textContent='Файл таңдалмады';
  }
});
$('#csv-file').addEventListener('change',async(event)=>{
  const file=event.target.files[0];if(!file)return;
  $('#upload-success').hidden=true;
  if(file.size>2_000_000){$('#error').textContent='CSV файлы 2 МБ-тан аспауы керек.';$('#error').hidden=false;$('#error').scrollIntoView({block:'center'});event.target.value='';return;}
  try {
    const text=await file.text();
    if(await update(text)){
      remember(text);
      $('#file-name').textContent=file.name;
      renderUploadSuccess(file.name,analysis);
      showView('plan');
      $('#upload-success').scrollIntoView({block:'start'});
    } else $('#error').scrollIntoView({block:'center'});
  } catch(error){$('#error').textContent=error.message;$('#error').hidden=false;$('#error').scrollIntoView({block:'center'});}
  event.target.value='';
});
$('#download-plan-ready').addEventListener('click',()=>$('#download-plan').click());
$('#download-plan').addEventListener('click',()=>{
  if(!analysis)return;
  const rows=[['source','date','product','forecast','recommended','approved','unit_price_kzt','unit_cost_kzt','approved_production_cost_kzt'],...analysis.products.map((p,i)=>[analysis.synthetic?'SYNTHETIC_DEMO':'USER_UPLOADED_UNVERIFIED',analysis.next_date,p.name,p.forecast,p.quantity,approved[i],p.price,p.cost,approved[i]*p.cost])];
  download(`israptama-${analysis.synthetic?'DEMO-':''}plan-${analysis.next_date}.csv`,'\ufeff'+rows.map(r=>r.map(csvCell).join(',')).join('\r\n'),'text/csv;charset=utf-8');
});
$('#download-report').addEventListener('click',()=>{
  if(!analysis)return;
  download(`israptama-${analysis.synthetic?'DEMO-':''}evaluation.json`,JSON.stringify({notice:analysis.synthetic?'SYNTHETIC SIMULATION. NOT REAL BUSINESS SAVINGS.':'OBSERVED SALES LOWER-BOUND SCENARIO. NOT VERIFIED SAVINGS.',assumptions:'No carryover or salvage. Revenue minus all variable production costs. Fixed costs excluded.',...analysis},null,2),'application/json');
});
function remember(text) {
  if(!$('#remember').checked){storage.clear();return;}
  if(!storage.set(text)){
    $('#remember').checked=false;
    $('#error').textContent='Браузер файлды сақтай алмады. Жоспар дайын, бірақ келесі жолы файлды қайта жүктеңіз.';
    $('#error').hidden=false;
  }
}

$('#products').addEventListener('input',(event)=>{
  if(!event.target.matches('.approved'))return;
  const index=[...document.querySelectorAll('.approved')].indexOf(event.target);
  const value=Math.floor(Number(event.target.value));
  approved[index]=Number.isFinite(value)?Math.min(Math.max(value,0),1000000):0;
  renderApproved();
});
$('#products').addEventListener('change',(event)=>{
  if(event.target.matches('.approved'))event.target.value=approved[[...document.querySelectorAll('.approved')].indexOf(event.target)];
});
$('#reset-approved').addEventListener('click',()=>{
  approved=analysis.products.map(p=>p.quantity);
  document.querySelectorAll('.approved').forEach((input,i)=>{input.value=approved[i];});
  renderApproved();
});
$('#print-plan').addEventListener('click',()=>{showView('plan');window.print();});
$('#remember').addEventListener('change',()=>{
  if(!$('#remember').checked)storage.clear();
  else if(uploadedCSV)remember(uploadedCSV);
});

(async()=>{
  const saved=storage.get();
  if(saved){
    $('#remember').checked=true;
    if(await update(saved,0))return;
    storage.clear();$('#remember').checked=false;
  }
  const problem=$('#error').textContent, failed=!$('#error').hidden;
  await update(null,0);
  if(failed){$('#error').textContent=`Сақталған файл ашылмады, үлгі көрсетілді. ${problem}`;$('#error').hidden=false;}
})();
