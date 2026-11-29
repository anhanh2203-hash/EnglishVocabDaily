'use strict';
const $=(s)=>document.querySelector(s),$$=(s)=>[...document.querySelectorAll(s)];
const esc=(s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dt=(n)=>n?new Date(n).toLocaleString('vi-VN'):'—';
const score=(n)=>n===null||n===undefined?'—':Number(n).toLocaleString('vi-VN',{maximumFractionDigits:1})+'/10';
let me=null,classes=[],assignments=[],dashboard=null,currentAttempt=null,currentQuestion=0,interval=null,saveTimer=null,serverOffset=0,alreadySubmitting=false,saveInFlight=Promise.resolve();
const draftKey=id=>`evd-draft-${me?.id||'anon'}-${id}`;
const saveLocal=()=>{if(!currentAttempt)return;try{localStorage.setItem(draftKey(currentAttempt.id),JSON.stringify({answers:currentAttempt.answers,at:Date.now()}))}catch{}};
const clearLocal=id=>{try{localStorage.removeItem(draftKey(id))}catch{}};
function updateOnline(){const banner=$('#connectionNotice');if(banner)banner.classList.toggle('hidden',navigator.onLine)}
window.addEventListener('online',()=>{updateOnline();if(currentAttempt)saveDraft().catch(showError)});window.addEventListener('offline',updateOnline);updateOnline();
const views=['landing','studentView','quizView','resultView','teacherView'];
function show(id){views.forEach(v=>$('#'+v).classList.toggle('hidden',v!==id));window.scrollTo({top:0,behavior:'auto'})}
function notify(msg,ok=false){const el=$('#notice');el.textContent=msg;el.classList.remove('hidden');el.classList.toggle('ok',ok);window.scrollTo({top:0,behavior:'smooth'});clearTimeout(notify.timeout);notify.timeout=setTimeout(()=>el.classList.add('hidden'),6500)}
async function api(url,method='GET',data){const r=await fetch(url,{method,headers:{...(data?{'Content-Type':'application/json'}:{})},credentials:'same-origin',body:data?JSON.stringify(data):undefined});let result;try{result=await r.json()}catch{throw Error('Phản hồi máy chủ không hợp lệ.')};if(!r.ok)throw Error(result.error||'Có lỗi xảy ra.');return result}
function showError(e){console.error('[English Daily]',e);notify(e?.message||'Có lỗi xảy ra. Vui lòng tải lại trang rồi thử lại.')}
function formValue(form,key){return new FormData(form).get(key)}
async function init(){try{const response=await api('/api/me');me=response.user;$('#logoutBtn').classList.toggle('hidden',!me);$('#userLabel').textContent=me?.displayName||'';if(me?.role==='teacher')await loadTeacher();else if(me?.role==='student')await loadStudent();else show('landing')}catch(e){showError(e);show('landing')}}
$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/login','POST',{username:formValue(e.target,'username'),password:formValue(e.target,'password')});e.target.reset();await init()}catch(err){showError(err)}});
$('#quickJoinForm').addEventListener('submit',async e=>{e.preventDefault();const btn=e.target.querySelector('[type="submit"]');btn.disabled=true;try{const data=Object.fromEntries(new FormData(e.target));const joined=await api('/api/quick-join','POST',data);await init();notify(`Đã vào lớp ${joined.className}. Chọn bài “${joined.examTitle}” để làm.`,true);const card=$(`[data-assignment-id="${joined.assignmentId}"]`);if(card)card.scrollIntoView({behavior:'smooth',block:'center'});}catch(err){showError(err)}finally{btn.disabled=false}});
$('#showRegister').addEventListener('click',()=>{$('#registerForm').classList.toggle('hidden')});
$('#registerForm').addEventListener('submit',async e=>{e.preventDefault();const data=Object.fromEntries(new FormData(e.target));try{await api('/api/register','POST',data);e.target.reset();$('#registerForm').classList.add('hidden');notify('Đăng ký thành công! Hãy đăng nhập bằng tài khoản vừa tạo.',true)}catch(err){showError(err)}});
$('#logoutBtn').addEventListener('click',async()=>{try{await api('/api/logout','POST');stopQuiz();me=null;await init()}catch(e){showError(e)}});
async function loadStudent(){show('studentView');$('#studentName').textContent=me.displayName;$('#studentSubtitle').textContent=`Lớp ${me.className||'—'} · Khối ${me.grade||'—'}`;const data=await api('/api/student/assignments');const root=$('#studentAssignments');root.replaceChildren();if(!data.assignments.length){root.innerHTML='<div class="card empty">Hiện chưa có bài kiểm tra nào. Em hãy hỏi giáo viên nhé.</div>';return}
 for(const a of data.assignments){const remaining=Math.max(0,a.max_attempts-a.used_attempts);const canStart=remaining>0||a.active_attempts>0;const deadline=a.due_at&&a.due_at<Date.now();const c=document.createElement('article');c.className='card assignment-card';c.dataset.assignmentId=String(a.id);c.innerHTML=`<span class="unit">${esc(a.unit)}</span><h3>${esc(a.title)}</h3><div class="meta"><span>◷ ${Math.round(a.duration_sec/60)} phút</span><span>☷ ${a.question_count||20} câu</span><span>↻ ${a.used_attempts}/${a.max_attempts} lượt đã dùng</span></div><div>Điểm cao nhất: <span class="score">${score(a.best_score)}</span></div><div class="meta">${a.due_at?'Hạn nộp: '+dt(a.due_at):'Không giới hạn hạn nộp'}</div>`;
 const btn=document.createElement('button');btn.className='button primary full';btn.textContent=canStart&&!deadline?'Bắt đầu / Tiếp tục →':deadline?'Đã hết hạn':'Đã hết lượt làm';btn.disabled=!(canStart&&!deadline);btn.addEventListener('click',()=>startQuiz(a.id));c.append(btn);
 if(a.completed_attempts){const resultBtn=document.createElement('button');resultBtn.className='button outline full';resultBtn.textContent='Xem kết quả gần đây';resultBtn.addEventListener('click',async()=>{try{const r=await api('/api/student/results/'+a.id);displayResult(r.result)}catch(e){showError(e)}});c.append(resultBtn)}root.append(c)}
}
async function startQuiz(id){try{const data=await api(`/api/student/assignments/${id}/start`,'POST',{});const response=await api(`/api/student/attempts/${data.attemptId}`);if(response.result){displayResult(response.result);return}currentAttempt=response.attempt;try{const local=JSON.parse(localStorage.getItem(draftKey(currentAttempt.id))||'null');if(local?.answers&&typeof local.answers==='object'){currentAttempt.answers={...currentAttempt.answers,...local.answers}}}catch{};serverOffset=currentAttempt.serverNow-Date.now();currentQuestion=0;alreadySubmitting=false;show('quizView');$('#quizTitle').textContent=currentAttempt.title;renderQuiz();clearInterval(interval);interval=setInterval(tick,350);tick()}catch(e){showError(e);await loadStudent()}}
function renderQuiz(){if(!currentAttempt)return;if('speechSynthesis' in window)speechSynthesis.cancel();const q=currentAttempt.questions[currentQuestion],answers=currentAttempt.answers;$('#questionCount').textContent=`CÂU ${currentQuestion+1} / ${currentAttempt.questions.length} · ${q.type==='listen-word'?'NGHE TỪ':q.type==='listen-sentence'?'NGHE CÂU':q.type==='listen-dictation'?'NGHE CHÉP CHÍNH TẢ':q.type==='listen-gap'?'NGHE ĐIỀN TỪ':q.type==='context'?'TỪ TRONG NGỮ CẢNH':q.type==='vi-en'?'VIỆT → ANH':q.type==='write-meaning'?'VIẾT NGHĨA TIẾNG VIỆT':q.type==='fill-word'?'ĐIỀN TỪ VÀO CÂU':'ANH → VIỆT'}`;$('#questionPrompt').textContent=q.prompt;const listening=['listen-word','listen-sentence','listen-dictation','listen-gap'].includes(q.type);$('#listeningControls').classList.toggle('hidden',!listening);$('#listenStatus').textContent=listening?'Nhấn nút nghe để phát âm bằng thiết bị của em.':' ';const options=$('#options');options.replaceChildren();if(['write-meaning','fill-word','listen-dictation','listen-gap'].includes(q.type)){
 const wrap=document.createElement('label');wrap.className='written-answer';wrap.textContent=q.type==='listen-dictation'?'Nghe và chép lại nguyên câu tiếng Anh: ':q.type==='listen-gap'?'Nghe và điền từ/cụm từ còn thiếu: ':q.type==='fill-word'?'Điền từ hoặc cụm từ tiếng Anh vào chỗ trống: ':'Viết nghĩa tiếng Việt (có thể dùng nghĩa tương đương): ';
 const input=document.createElement('textarea');input.rows=3;input.maxLength=500;input.placeholder=q.type==='listen-dictation'?'Gõ lại nguyên câu vừa nghe...':q.type==='listen-gap'?'Gõ từ nghe được...':q.type==='fill-word'?'Nhập từ tiếng Anh...':'Ví dụ: nhất quyết';input.value=typeof answers[String(q.id)]==='string'?answers[String(q.id)]:'';
 input.addEventListener('input',()=>{const v=input.value.trim();if(v)currentAttempt.answers[String(q.id)]=v;else delete currentAttempt.answers[String(q.id)];queueSave();$('#quizProgress').textContent=`${Object.keys(currentAttempt.answers).length} / ${currentAttempt.questions.length} câu đã trả lời`;$('#quizBar').style.width=(Object.keys(currentAttempt.answers).length/currentAttempt.questions.length*100)+'%';const dot=$('#questionDots').children[currentQuestion];if(dot)dot.classList.toggle('done',Boolean(v));});
 wrap.append(input);options.append(wrap);
 }else q.options.forEach((op,i)=>{const b=document.createElement('button');b.className='option'+(answers[String(q.id)]===i?' selected':'');b.innerHTML=`<span class="letter">${'ABCD'[i]}</span><span>${esc(op)}</span>`;b.addEventListener('click',()=>{currentAttempt.answers[String(q.id)]=i;renderQuiz();queueSave()});options.append(b)});
 const answered=Object.keys(answers).length;$('#quizProgress').textContent=`${answered} / ${currentAttempt.questions.length} câu đã trả lời`;$('#quizBar').style.width=(answered/currentAttempt.questions.length*100)+'%';$('#prevQuestion').disabled=currentQuestion===0;$('#nextQuestion').textContent=currentQuestion===currentAttempt.questions.length-1?'Đến câu 1 →':'Câu tiếp →';const dots=$('#questionDots');dots.replaceChildren();currentAttempt.questions.forEach((x,i)=>{const b=document.createElement('button');b.className='dot'+(answers[String(x.id)]!==undefined?' done':'')+(currentQuestion===i?' current':'');b.textContent=i+1;b.title=`Câu ${i+1}`;b.addEventListener('click',()=>{currentQuestion=i;renderQuiz()});dots.append(b)})}
function queueSave(){saveLocal();$('#saveState').textContent='Đang lưu câu trả lời...';clearTimeout(saveTimer);saveTimer=setTimeout(()=>saveDraft().catch(showError),500)}
async function saveDraft(){if(!currentAttempt)return;const id=currentAttempt.id,answers={...currentAttempt.answers};saveInFlight=saveInFlight.catch(()=>{}).then(async()=>{await api(`/api/student/attempts/${id}/save`,'POST',{answers});if(currentAttempt?.id===id){$('#saveState').textContent='Đã lưu lên máy chủ';if(JSON.stringify(currentAttempt.answers)===JSON.stringify(answers))clearLocal(id)}});return saveInFlight}
function tick(){if(!currentAttempt)return;const seconds=Math.max(0,Math.ceil((currentAttempt.expiresAt-(Date.now()+serverOffset))/1000));$('#timer').textContent=`${String(Math.floor(seconds/60)).padStart(2,'0')}:${String(seconds%60).padStart(2,'0')}`;$('#timer').classList.toggle('urgent',seconds<=60);if(seconds===0)submitQuiz(true)}
function stopQuiz(){clearInterval(interval);clearTimeout(saveTimer);interval=null;currentAttempt=null;alreadySubmitting=false}
async function submitQuiz(automatic=false){if(!currentAttempt||alreadySubmitting)return;const unanswered=currentAttempt.questions.length-Object.keys(currentAttempt.answers).length;if(!automatic&&!confirm(`Nộp bài ngay? ${unanswered?`Em còn ${unanswered} câu chưa trả lời.`:`Em đã trả lời đủ ${currentAttempt.questions.length} câu.`}`))return;alreadySubmitting=true;clearTimeout(saveTimer);try{const id=currentAttempt.id;await saveInFlight.catch(()=>{});const response=await api(`/api/student/attempts/${id}/submit`,'POST',{answers:currentAttempt.answers});clearLocal(id);stopQuiz();displayResult(response.result);if(automatic)notify('Hết giờ. Hệ thống đã chấm những đáp án đã lưu.',true)}catch(e){alreadySubmitting=false;showError(e)}}
// Local device speech: never sends student answers or question text to third-party TTS services from app code.
// Browsers may use their own provider voices. Prefer device-provided natural voices when available.
const voicePicker=$('#englishVoice');
function englishVoices(){
 if(!('speechSynthesis' in window))return [];
 return speechSynthesis.getVoices().filter(v=>/^en(?:-|$)/i.test(v.lang||''));
}
function voiceScore(v){
 const n=(v.name||'').toLowerCase();let score=0;
 if(/natural|neural|enhanced|premium|online|siri|google uk english|microsoft.*(online|natural)/.test(n))score+=120;
 if(/en-gb/i.test(v.lang||''))score+=45;
 else if(/en-us/i.test(v.lang||''))score+=35;
 if(/female|aria|jenny|sonia|libby|serena|samantha|daniel|ryan|george/.test(n))score+=8;
 if(v.localService)score+=5;
 if(/compact|espeak/.test(n))score-=50;
 return score;
}
function refreshEnglishVoices(){
 if(!voicePicker)return;
 const prev=voicePicker.value;
 const voices=englishVoices().sort((a,b)=>voiceScore(b)-voiceScore(a));
 voicePicker.replaceChildren();
 const auto=document.createElement('option');auto.value='';auto.textContent='Tự chọn giọng rõ nhất (ưu tiên Anh-Anh)';voicePicker.append(auto);
 for(const v of voices){const item=document.createElement('option');item.value=v.voiceURI;item.textContent=`${v.name} (${v.lang})`;voicePicker.append(item)}
 if([...voicePicker.options].some(o=>o.value===prev))voicePicker.value=prev;
}
if('speechSynthesis' in window){refreshEnglishVoices();speechSynthesis.addEventListener?.('voiceschanged',refreshEnglishVoices)}
function speakListening(slow=false){
 const q=currentAttempt?.questions?.[currentQuestion];if(!q||!['listen-word','listen-sentence','listen-dictation','listen-gap'].includes(q.type))return;
 if(!('speechSynthesis' in window)||!('SpeechSynthesisUtterance' in window)){$('#listenStatus').textContent='Thiết bị chưa hỗ trợ phát giọng đọc. Hãy mở bằng Chrome, Edge hoặc Safari bản mới.';return;}
 try{
  speechSynthesis.cancel();
  const voices=englishVoices();
  const preferred=voices.find(v=>v.voiceURI===voicePicker?.value)||voices.sort((a,b)=>voiceScore(b)-voiceScore(a))[0];
  const utterance=new SpeechSynthesisUtterance(q.audioText);
  utterance.lang=preferred?.lang||'en-GB';utterance.rate=slow?0.76:0.93;utterance.pitch=1;
  if(preferred)utterance.voice=preferred;
  utterance.onerror=()=>{$('#listenStatus').textContent='Không phát được âm thanh. Kiểm tra âm lượng, mạng (nếu giọng trực tuyến) và trình duyệt.';};
  utterance.onstart=()=>{$('#listenStatus').textContent=slow?'Đang đọc chậm, rõ từng từ...':`Đang đọc ${preferred?`bằng giọng ${preferred.name}`:'tiếng Anh'}...`;};
  utterance.onend=()=>{$('#listenStatus').textContent='Có thể nhấn nghe lại hoặc đổi giọng.';};
  speechSynthesis.speak(utterance);
 }catch(e){$('#listenStatus').textContent='Không thể phát âm trên thiết bị này.';}
}
$('#playAudio').addEventListener('click',()=>speakListening(false));
$('#playSlow').addEventListener('click',()=>speakListening(true));
$('#prevQuestion').addEventListener('click',()=>{if(currentQuestion>0){currentQuestion--;renderQuiz()}});$('#nextQuestion').addEventListener('click',()=>{currentQuestion=(currentQuestion+1)%currentAttempt.questions.length;renderQuiz()});$('#submitQuiz').addEventListener('click',()=>submitQuiz(false));$('#backQuiz').addEventListener('click',async()=>{if(currentAttempt){try{await saveDraft()}catch(e){showError(e)}}clearInterval(interval);clearTimeout(saveTimer);currentAttempt=null;await loadStudent()});
function displayResult(result){show('resultView');$('#scoreText').textContent=score(result.score);$('#scoreDesc').textContent=`Em trả lời đúng ${result.correctCount}/${result.total} câu. ${result.score>=8?'Kết quả rất tốt!':'Hãy tiếp tục luyện tập mỗi ngày nhé.'}`;$('#resultMeta').innerHTML=`<span>✓ ${result.correctCount} câu đúng</span><span>◷ Nộp: ${esc(dt(result.submittedAt))}</span>`;$('#reviewNote').textContent=result.reviewAllowed?'Xem lời giải chi tiết bên dưới.':'Giáo viên chưa mở đáp án. Đáp án có thể được công bố sau hạn nộp.';$('#reviewList').replaceChildren();if(result.review){for(const [i,q] of result.review.entries()){const typed=['write-meaning','fill-word','listen-dictation','listen-gap'].includes(q.type),correct=typed?q.isCorrect:q.selected===q.correctIndex;const c=document.createElement('div');c.className='card review-item';const student=typed?(q.selected===null?'Chưa trả lời':esc(q.selected)):(q.selected===null?'Chưa trả lời':esc(q.options[q.selected]));const answers=typed?(q.acceptedMeanings||[]).map(esc).join(' · '):esc(q.options[q.correctIndex]);c.innerHTML=`<strong>Câu ${i+1}: ${esc(q.prompt)}</strong>${q.audioText?`<p>🔊 Nội dung nghe: ${esc(q.audioText)}</p>`:''}<p class="${correct?'good':'bad'}">${correct?'✓ Chính xác':'✕ Chưa đúng'} · Em trả lời: ${student}</p><p>Đáp án được chấp nhận: <strong>${answers}</strong></p><p>${esc(q.explanation)}</p>`;$('#reviewList').append(c)}}}
async function loadTeacher(){show('teacherView');const [a,c]=await Promise.all([api('/api/teacher/assignments'),api('/api/teacher/classes')]);assignments=a.assignments||[];classes=c.classes||[];fillTeacher();activateTab('overview');if(assignments.length)await loadDashboard(assignments[0].id);else await loadDashboard(null)}
function fillTeacher(){const select=$('#assignmentSelect'),classSelect=$('#createAssignmentClass');select.replaceChildren();classSelect.replaceChildren();for(const a of assignments){const o=new Option(`${a.class_name} · ${a.title}`,a.id);select.add(o)}for(const c of classes)classSelect.add(new Option(`${c.name} (khối ${c.grade})`,c.id));const root=$('#classCards');root.replaceChildren();for(const c of classes){const box=document.createElement('div');box.className='class-card';box.innerHTML=`<strong>${esc(c.name)}</strong><small>Khối ${c.grade} · ${c.student_count} học sinh</small><div class="code">${esc(c.code)}</div><small>Mã để học sinh tham gia lớp</small>`;const b=document.createElement('button');b.className='button outline';b.textContent='Sao chép mã';b.addEventListener('click',()=>navigator.clipboard?.writeText(c.code).then(()=>notify('Đã sao chép mã lớp.',true)).catch(()=>notify(`Mã lớp: ${c.code}`)));box.append(b);root.append(box)}}
function activateTab(tab){$$('.side-link').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));['Overview','Classes','Create','Bank'].forEach(name=>$('#tab'+name).classList.toggle('hidden',name.toLowerCase()!==tab))}
$$('.side-link').forEach(b=>b.addEventListener('click',()=>activateTab(b.dataset.tab)));
async function loadDashboard(id){$('#teacherReviewPanel').classList.add('hidden');if(!id){$('#stats').innerHTML='<div class="card empty">Chưa có bài kiểm tra nào.</div>';return}const data=await api('/api/teacher/dashboard?assignmentId='+encodeURIComponent(id));dashboard=data;renderDashboard()}
function renderDashboard(){if(!dashboard)return;const a=dashboard.assignment;$('#selectedQuickCode').textContent=a.access_code||'—';$('#toggleAssignment').textContent=a.is_open?'🔒 Đóng bài kiểm tra':'🔓 Mở lại bài';$('#copyQuickCode').disabled=!a.access_code;const s=dashboard.stats;const fields=[['Tổng học sinh',s.totalStudents,'Sĩ số lớp'],['Đã hoàn thành',s.studentsCompleted,`${s.completionRate}% tổng số`],['Chưa làm',s.studentsMissing,'Cần nhắc nhở'],['Tổng lượt làm',s.totalAttempts,`${s.submittedAttempts} lượt đã nộp`],['Điểm trung bình',score(s.averageScore),'Điểm lần nộp gần nhất'],['Điểm cao nhất',score(s.highestScore),'Trong lớp'],['Điểm thấp nhất',score(s.lowestScore),'Trong lớp'],['Đạt từ 8 điểm',s.aboveEight,'Học sinh']];$('#stats').innerHTML=fields.map(([title,value,foot])=>`<div class="card stat"><div class="stat-label">${esc(title)}</div><div class="stat-value">${esc(value)}</div><div class="stat-foot">${esc(foot)}</div></div>`).join('');const max=Math.max(1,...dashboard.daily.map(x=>x.count));$('#dailyChart').innerHTML=dashboard.daily.map(x=>`<div class="bar-col"><span class="bar-value">${x.count}</span><div class="bar" style="height:${Math.max(3,x.count/max*108)}px"></div><span class="bar-label">${esc(x.date.slice(5))}</span></div>`).join('');$('#hardWords').innerHTML=dashboard.hardest.length?dashboard.hardest.map(x=>`<div class="word-line"><span>${esc(x.word)}</span><strong>${x.count} lần sai</strong></div>`).join(''):'<p class="muted">Chưa có dữ liệu câu sai.</p>';
 const keyword=$('#studentSearch').value.toLowerCase().trim();const rows=dashboard.students.filter(r=>r.name.toLowerCase().includes(keyword)||r.username.toLowerCase().includes(keyword));$('#studentsTable').innerHTML=rows.length?rows.map(r=>`<tr><td>${esc(r.name)}</td><td>${esc(r.username)}</td><td>${r.attempts} / ${dashboard.assignment.max_attempts}</td><td>${score(r.bestScore)}</td><td>${score(r.latestScore)}</td><td><span class="status ${r.completed?'':r.attempts?'active':'pending'}">${esc(r.status)}</span></td></tr>`).join(''):'<tr><td colspan="6" class="empty">Không có học sinh phù hợp.</td></tr>';
 $('#attemptsTable').innerHTML=dashboard.attempts.length?dashboard.attempts.map(t=>`<tr><td>${esc(t.name)}</td><td>${esc(dt(t.started_at))}</td><td>${esc(dt(t.submitted_at))}</td><td>${score(t.score)}</td><td>${t.status==='submitted'?'Đã nộp':'Đang làm'}</td><td>${t.status==='submitted'?`<button type="button" class="button outline" data-review-attempt="${Number(t.id)}">Xem bài làm</button>`:'—'}</td></tr>`).join(''):'<tr><td colspan="6" class="empty">Chưa có lượt làm.</td></tr>'}
$('#copyQuickCode').addEventListener('click',async()=>{if(!dashboard?.assignment?.access_code)return;const a=dashboard.assignment;const message=`BÀI KIỂM TRA: ${a.title}\nLink: ${location.origin}\nMã bài: ${a.access_code}\nHọc sinh chọn Vào làm bài bằng mã, điền họ tên và mã học sinh riêng (không cần mật khẩu).`;try{await navigator.clipboard.writeText(message);notify('Đã sao chép thông tin gửi học sinh!',true)}catch{notify(message)}});
$('#toggleAssignment').addEventListener('click',async()=>{if(!dashboard)return;const a=dashboard.assignment;const text=a.is_open?'Đóng bài này để ngăn lượt làm mới?':'Mở lại bài này?';if(!confirm(text))return;try{await api('/api/teacher/assignments/'+a.id+'/status','PATCH',{isOpen:!a.is_open});await loadDashboard(a.id);notify('Đã cập nhật trạng thái bài kiểm tra.',true)}catch(e){showError(e)}});
$('#assignmentSelect').addEventListener('change',e=>loadDashboard(Number(e.target.value)).catch(showError));$('#studentSearch').addEventListener('input',renderDashboard);$('#refreshDashboard').addEventListener('click',()=>loadDashboard(Number($('#assignmentSelect').value)).then(()=>notify('Đã cập nhật dữ liệu.',true)).catch(showError));$('#backupDb').addEventListener('click',()=>{if(confirm('Tải toàn bộ dữ liệu học sinh và điểm số dưới dạng bản sao lưu SQLite? Hãy giữ file ở nơi riêng tư, an toàn.'))window.location.href='/api/teacher/backup'});
$('#openExamCleanup').addEventListener('click',async()=>{const panel=$('#cleanupPanel');panel.classList.remove('hidden');$('#cleanupStatus').textContent='';try{const d=await api('/api/teacher/exam-cleanup-preview');$('#cleanupCounts').textContent=`Sẽ xóa: ${d.assignments} bài kiểm tra, ${d.attempts} lượt làm/điểm, ${d.questions} câu hỏi. ${d.singleTeacher?'Toàn bộ ngân hàng câu hỏi trong website.':'Chỉ các câu hỏi do tài khoản này tạo; câu hỏi chung vẫn được giữ.'}`}catch(e){showError(e)}});
$('#cancelExamCleanup').addEventListener('click',()=>$('#cleanupPanel').classList.add('hidden'));
$('#confirmExamCleanup').addEventListener('click',async()=>{const btn=$('#confirmExamCleanup');if($('#cleanupPhrase').value.trim()!=='XOA BAI KIEM TRA'||!$('#cleanupBackupConfirm').checked){notify('Hãy sao lưu, đánh dấu xác nhận và nhập đúng XOA BAI KIEM TRA.');return}if(!confirm('XÓA VĨNH VIỄN toàn bộ bài kiểm tra thử, điểm/lượt làm và ngân hàng câu hỏi đã hiển thị? Flashcard và tài khoản lớp học được giữ nguyên.'))return;btn.disabled=true;try{const r=await api('/api/teacher/exam-cleanup','POST',{confirm:$('#cleanupPhrase').value.trim(),password:$('#cleanupPassword').value,acknowledgeBackup:true});$('#cleanupStatus').textContent=`Đã xóa ${r.deleted.assignments} bài, ${r.deleted.attempts} lượt làm, ${r.deleted.questions} câu hỏi. Đã sao lưu trên máy chủ: ${r.backupFile}`;$('#cleanupPassword').value='';$('#cleanupPhrase').value='';$('#cleanupBackupConfirm').checked=false;dashboard=null;await loadTeacher();$('#cleanupPanel').classList.remove('hidden');notify('Đã dọn dữ liệu bài kiểm tra. Flashcard được giữ nguyên.',true)}catch(e){showError(e)}finally{btn.disabled=false}});
$('#exportCsv').addEventListener('click',()=>{const id=$('#assignmentSelect').value;if(id)window.location.href='/api/teacher/export?assignmentId='+encodeURIComponent(id)});
$('#createClassForm').addEventListener('submit',async e=>{e.preventDefault();try{const name=formValue(e.target,'name'),grade=Number(formValue(e.target,'grade'));const r=await api('/api/teacher/classes','POST',{name,grade});e.target.reset();const c=await api('/api/teacher/classes');classes=c.classes;fillTeacher();activateTab('classes');notify(`Đã tạo lớp. Mã tham gia: ${r.code}`,true)}catch(err){showError(err)}});
$('#createAssignmentForm').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target);try{const r=await api('/api/teacher/assignments','POST',{classId:Number(f.get('classId')),title:f.get('title'),unit:f.get('unit'),dueAt:f.get('dueAt')?new Date(f.get('dueAt')).toISOString():null,reviewEnabled:f.has('reviewEnabled'),questionCount:Number(f.get('questionCount')),durationMinutes:Number(f.get('durationMinutes')),maxAttempts:Number(f.get('maxAttempts'))});const a=await api('/api/teacher/assignments');assignments=a.assignments;fillTeacher();$('#assignmentSelect').value=String(r.id);activateTab('overview');await loadDashboard(r.id);e.target.reset();notify('Đã giao bài cho lớp thành công.',true)}catch(err){showError(err)}});
init();

// Ngân hàng câu hỏi do giáo viên xác minh. Lưu tập trung phía máy chủ.
async function loadBank(){
 const grade=Number($('#bankGrade').value),data=await api('/api/teacher/question-bank?grade='+grade);
 renderBankRecent(data.recent);$('#bankUnits').innerHTML=data.units.length?data.units.map(x=>`<div class="word-line"><span>${esc(x.unit)}</span><strong>${x.count} câu ${x.count>=5?'✓ Có thể giao bài (tối thiểu 5 câu)':'· Cần ít nhất 5 câu'}</strong></div>`).join(''):'<p class="muted">Chưa có câu hỏi cho khối này.</p>';
}
$('#bankGrade').addEventListener('change',()=>loadBank().catch(showError));
$$('.side-link').filter(b=>b.dataset.tab==='bank').forEach(b=>b.addEventListener('click',()=>loadBank().catch(showError)));
$('#questionBankForm').addEventListener('submit',async e=>{
 e.preventDefault();const f=new FormData(e.target),raw=String(f.get('questions')||'').trim();
 try{
  const questions=raw.split(/\r?\n/).filter(x=>x.trim()).map((line,i)=>{
   const parts=line.split('\t').map(s=>s.trim());
   if(![8,10].includes(parts.length))throw Error(`Dòng ${i+1} phải có đúng 8 cột (trắc nghiệm) hoặc 10 cột (nghe/viết nghĩa/điền từ), ngăn bằng TAB.`);
   const [word,prompt,a,b,c,d,correct,explanation]=parts,answer='ABCD'.indexOf(correct.toUpperCase());
   if(answer<0)throw Error(`Dòng ${i+1}: đáp án phải là A, B, C hoặc D.`);
   return {word,prompt,options:[a,b,c,d],answer,explanation,type:parts[8]||'context',audioText:parts[9]||''};
  });
  const result=await api('/api/teacher/question-bank','POST',{grade:Number(f.get('grade')),unit:String(f.get('unit')).trim(),questions});
  e.target.querySelector('textarea').value='';$('#bankStatus').textContent=`Đã thêm ${result.created} câu, bỏ qua ${result.skipped} câu trùng. Chủ đề hiện có ${result.count} câu. ${result.ready?'Có thể giao bài từ 5 câu trở lên!':'Cần ít nhất 5 câu trước khi giao bài.'}`;
  await loadBank();notify('Đã lưu ngân hàng câu hỏi!',true);
 }catch(err){showError(err)}
});

// Manage teacher-owned questions only; existing attempts are immutable.
function renderBankRecent(rows){
 const el=$('#bankRecent');el.replaceChildren();
 if(!rows.length){el.innerHTML='<p class="muted">Chưa có câu hỏi tự tạo.</p>';return}
 for(const q of rows){const c=document.createElement('details');c.className='bank-item';
  const summary=document.createElement('summary');summary.textContent=`${q.unit} · ${q.word}: ${q.prompt}`;c.append(summary);
  if(['write-meaning','fill-word','listen-dictation','listen-gap'].includes(q.type)){
    const note=document.createElement('p');note.className='hint';let alt=[];try{const parsed=JSON.parse(q.audio_text||'[]');alt=Array.isArray(parsed)?parsed:(parsed.accepted||[])}catch{}note.textContent=`${q.type==='listen-dictation'?'Nghe chép chính tả':q.type==='listen-gap'?'Nghe điền từ':q.type==='fill-word'?'Dạng điền từ':'Dạng viết nghĩa'} · Đáp án chấp nhận: ${alt.join(' / ')}. Muốn sửa: xóa câu chưa sử dụng rồi nhập lại phiên bản đã duyệt.`;c.append(note);
    const del=document.createElement('button');del.className='button outline';del.type='button';del.textContent='Xóa câu này';del.addEventListener('click',async()=>{if(!confirm('Xóa câu hỏi này?'))return;try{await api('/api/teacher/questions/'+q.id,'DELETE');await loadBank()}catch(e){showError(e)}});c.append(del);el.append(c);continue;
  }
  const form=document.createElement('form');form.className='stack';
  form.innerHTML=`<label>Từ khóa<input name="word" value="${esc(q.word)}" required></label><label>Câu hỏi<input name="prompt" value="${esc(q.prompt)}" required></label>${q.options.map((o,i)=>`<label>Đáp án ${'ABCD'[i]}<input name="option${i}" value="${esc(o)}" required></label>`).join('')}<label>Đáp án đúng<select name="answer">${[0,1,2,3].map(i=>`<option value="${i}" ${q.correct_index===i?'selected':''}>${'ABCD'[i]}</option>`).join('')}</select></label><label>Giải thích<input name="explanation" value="${esc(q.explanation)}"></label><div class="button-row"><button type="submit" class="button primary">Lưu thay đổi</button><button type="button" class="button outline delete-question">Xóa câu này</button></div>`;
  form.addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(form);try{await api('/api/teacher/questions/'+q.id,'PATCH',{word:f.get('word'),prompt:f.get('prompt'),options:[0,1,2,3].map(i=>f.get('option'+i)),answer:Number(f.get('answer')),explanation:f.get('explanation')});notify('Đã sửa câu hỏi.',true);await loadBank()}catch(err){showError(err)}});
  form.querySelector('.delete-question').addEventListener('click',async()=>{if(!confirm('Xóa câu hỏi này? Không thể khôi phục nếu chưa sao lưu.'))return;try{await api('/api/teacher/questions/'+q.id,'DELETE');notify('Đã xóa câu hỏi.',true);await loadBank()}catch(err){showError(err)}});
  c.append(form);el.append(c);
 }
}
$('#vocabMakerForm').addEventListener('submit',async e=>{
 e.preventDefault();const grade=Number($('#bankGrade').value),unit=$('#questionBankForm [name="unit"]').value.trim();
 if(!unit){showError(Error('Hãy điền tên Unit ở biểu mẫu ngân hàng bên dưới trước.'));return}
 try{const text=formValue(e.target,'vocab');const res=await api('/api/teacher/vocab-generate','POST',{grade,unit,text,count:Number(formValue(e.target,'count'))});
 const tsv=res.generated.map(q=>[q.word,q.prompt,...q.options,'ABCD'[q.answer],q.explanation,...(q.type==='listen-word'?[q.type,q.audioText]:[])].join('\t')).join('\n');
 $('#questionBankForm [name="questions"]').value=tsv;
 $('#vocabMakerStatus').textContent=`Đã tạo ${res.generated.length} câu từ–nghĩa và luyện nghe. Xem trước bên dưới, sau đó nhấn Lưu câu hỏi vào ngân hàng. Cần duyệt nghĩa và đáp án trước khi giao bài.`;
 const root=$('#bankReview');root.innerHTML=`<h3>Xem trước ${res.generated.length} câu</h3>`;
 res.generated.slice(0,25).forEach((q,i)=>{const d=document.createElement('div');d.className='bank-item';d.innerHTML=`<strong>${i+1}. ${esc(q.prompt)}</strong><p>${q.options.map((o,j)=>`${'ABCD'[j]}. ${esc(o)}`).join(' · ')}</p><p class="good">Đúng: ${'ABCD'[q.answer]} · ${esc(q.explanation)}</p>`;root.append(d)});
 if(res.generated.length>25){const info=document.createElement('p');info.className='muted';info.textContent=`Đang hiển thị 25/${res.generated.length} câu để xem trước. Tất cả ${res.generated.length} câu đã có trong ô nhập bên dưới.`;root.append(info)} root.scrollIntoView({behavior:'smooth',block:'start'});
 }catch(err){showError(err)}
});

// Build listening MCQs from teacher-supplied word–meaning pairs and studied sentences.
function parsePairs(raw,label){return raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map((line,i)=>{const p=line.split('\t').map(x=>x.trim());if(p.length!==2||!p[0]||!p[1])throw Error(`${label}: dòng ${i+1} cần chính xác 2 cột, ngăn bằng TAB.`);return p});}
function addListeningTSV(rows){const input=$('#questionBankForm [name="questions"]');const existing=input.value.trim();input.value=(existing?existing+'\n':'')+rows.map(q=>[q.word,q.prompt,...q.options,'ABCD'[q.answer],q.explanation,q.type,q.audioText].join('\t')).join('\n');input.scrollIntoView({behavior:'smooth',block:'center'});notify(`Đã tạo ${rows.length} câu nghe. Hãy duyệt và nhấn Lưu câu hỏi vào ngân hàng.`,true);}
function fourChoices(pairs,index){const correct=pairs[index][1];const distractors=pairs.filter((_,i)=>i!==index).map(x=>x[1]);const unique=[...new Set(distractors.filter(x=>x!==correct))];if(unique.length<3)throw Error('Cần tối thiểu 4 nghĩa khác nhau để tạo câu nghe.');const answers=[correct,...unique.slice(0,3)];const shift=index%4;const shuffled=answers.slice(shift).concat(answers.slice(0,shift));return {options:shuffled,answer:shuffled.indexOf(correct)};}
$('#makeListeningWords').addEventListener('click',()=>{try{const pairs=parsePairs($('#vocabMakerForm [name="vocab"]').value,'Từ vựng');if(pairs.length<4)throw Error('Cần ít nhất 4 từ và 4 nghĩa khác nhau.');addListeningTSV(pairs.map(([word,meaning],i)=>({word,prompt:'Nghe từ tiếng Anh và chọn nghĩa tiếng Việt chính xác.',...fourChoices(pairs,i),explanation:`${word} = ${meaning}`,type:'listen-word',audioText:word})));}catch(e){showError(e)}});
$('#makeListeningSentences').addEventListener('click',()=>{try{const pairs=parsePairs($('#listeningSentences').value,'Câu đã học');if(pairs.length<4)throw Error('Cần ít nhất 4 câu và 4 bản dịch khác nhau.');addListeningTSV(pairs.map(([sentence,meaning],i)=>({word:sentence.slice(0,99),prompt:'Nghe câu tiếng Anh và chọn bản dịch tiếng Việt chính xác.',...fourChoices(pairs,i),explanation:`${sentence} = ${meaning}`,type:'listen-sentence',audioText:sentence})));}catch(e){showError(e)}});


// Teacher-only detailed answer review; API authorization is enforced on the server.
$('#attemptsTable').addEventListener('click',async e=>{
 const btn=e.target.closest('[data-review-attempt]');if(!btn)return;
 const id=Number(btn.dataset.reviewAttempt);if(!Number.isSafeInteger(id)||id<=0)return;
 btn.disabled=true;
 try{const data=await api('/api/teacher/attempts/'+id+'/detail');renderTeacherReview(data)}
 catch(err){showError(err)}finally{btn.disabled=false}
});
function renderTeacherReview(data){
 const a=data.attempt,root=$('#teacherReviewPanel');
 $('#teacherReviewTitle').textContent=`Bài làm: ${a.studentName} (${a.studentCode})`;
 $('#teacherReviewMeta').textContent=`${a.className} · ${a.assignmentTitle} · Lượt #${a.id} · Bắt đầu ${dt(a.startedAt)} · Nộp ${dt(a.submittedAt)} · Điểm ${score(a.score)} · Đúng ${a.correctCount}/${a.total}`;
 const list=$('#teacherReviewQuestions');list.replaceChildren();
 for(const q of data.questions){
  const typed=['write-meaning','fill-word','listen-dictation','listen-gap'].includes(q.type);
  const answer=typed?(q.selected===null?'(Bỏ trống)':String(q.selected)):(q.selected===null?'(Bỏ trống)':q.options[q.selected]??'(Không hợp lệ)');
  const expected=typed?q.acceptedMeanings.join(' · '):q.options[q.correctIndex];
  const item=document.createElement('div');item.className='card review-item';
  item.innerHTML=`<strong>Câu ${q.number}. ${esc(q.prompt)}</strong>`+
   (q.audioText?`<p>🔊 Lời đọc: ${esc(q.audioText)}</p>`:'')+
   (!typed?`<p>${q.options.map((v,i)=>`${'ABCD'[i]}. ${esc(v)}`).join(' &nbsp; | &nbsp; ')}</p>`:'')+
   `<p class="${q.isCorrect?'good':'bad'}">${q.isCorrect?'✓ Đúng':'✕ Sai / bỏ trống'} · Học sinh: <strong>${esc(answer)}</strong></p>`+
   `<p>Đáp án: <strong>${esc(expected||'—')}</strong></p><p>${esc(q.explanation||'')}</p>`;
  list.append(item);
 }
 root.classList.remove('hidden');root.scrollIntoView({behavior:'smooth',block:'start'});
}
$('#closeTeacherReview').addEventListener('click',()=>$('#teacherReviewPanel').classList.add('hidden'));
