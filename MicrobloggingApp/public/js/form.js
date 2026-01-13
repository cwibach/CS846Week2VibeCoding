document.addEventListener('DOMContentLoaded', ()=>{
  const textarea = document.querySelector('textarea[name="content"]');
  const counter = document.getElementById('charCount');
  if(!textarea || !counter) return;
  const max = 280;
  const update = ()=>{ const v = textarea.value.length; counter.textContent = `${v}/${max}`; if(v>max) counter.style.color='red'; else counter.style.color=''; }
  textarea.addEventListener('input', update);
  update();
});