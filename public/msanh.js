(() => {
  const grid = document.getElementById('msGradeGrid');
  if(!grid)return;
  const texts = {6:'Từ vựng cơ bản, phát âm, nghe từ và bài kiểm tra ngắn.',7:'Từ vựng Global Success, chủ đề quen thuộc và ngữ pháp nền tảng.',8:'Học theo Unit, luyện viết từ và hiểu từ trong ngữ cảnh.',9:'Ôn từ vựng, ngữ pháp và chuyên đề luyện thi vào lớp 10.',10:'Tăng cường từ vựng, collocations và bài tập vận dụng.',11:'Luyện phản xạ, đọc hiểu và từ vựng theo chủ đề nâng cao.',12:'Ôn tập từ vựng, đọc hiểu và luyện đề theo mục tiêu tốt nghiệp.'};
  const title=document.getElementById('msSelectedTitle');const detail=document.getElementById('msSelectedText');
  function pick(grade,scroll){if(!texts[grade])return;grid.querySelectorAll('.ms-grade').forEach(b=>{let on=b.dataset.grade===grade;b.classList.toggle('chosen',on);b.setAttribute('aria-pressed',String(on))});title.textContent='Đã chọn lớp '+grade;detail.textContent=texts[grade]+' Đăng nhập để xem đúng bài giáo viên đã giao cho lớp em.';try{localStorage.setItem('msanh_grade',grade)}catch(_){}if(scroll)document.getElementById('msSelected').scrollIntoView({behavior:'smooth',block:'center'})}
  grid.querySelectorAll('.ms-grade').forEach(b=>b.addEventListener('click',()=>pick(b.dataset.grade,true)));
  try{const saved=localStorage.getItem('msanh_grade');if(saved)pick(saved,false)}catch(_){}
})();
