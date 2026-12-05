const chat = document.getElementById('chat');
const form = document.getElementById('chatForm');
const question = document.getElementById('question');
const requestStatus = document.getElementById('requestStatus');
const sendButton = form.querySelector('.send-btn');

function escapeHtml(s=''){
  return String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
}

function renderInlineMarkdown(value=''){
  const tokens=[];
  const stash=html=>{
    const index=tokens.push(html)-1;
    return `\u0000${index}\u0000`;
  };
  let text=escapeHtml(value);
  text=text.replace(/`([^`\n]+)`/g,(_,code)=>stash(`<code>${code}</code>`));
  text=text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/gi,(_,label,url)=>
    stash(`<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`));
  text=text
    .replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>')
    .replace(/__(.+?)__/g,'<strong>$1</strong>')
    .replace(/~~(.+?)~~/g,'<del>$1</del>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g,'$1<em>$2</em>')
    .replace(/(^|[^_])_([^_\n]+)_(?!_)/g,'$1<em>$2</em>');
  return text.replace(/\u0000(\d+)\u0000/g,(_,index)=>tokens[Number(index)]);
}

function renderMarkdown(value=''){
  const lines=String(value).replace(/\r\n?/g,'\n').split('\n');
  const output=[];
  let paragraph=[];
  let listType='';
  let inCode=false;
  let codeLanguage='';
  let codeLines=[];

  const flushParagraph=()=>{
    if(paragraph.length){output.push(`<p>${paragraph.map(renderInlineMarkdown).join('<br>')}</p>`); paragraph=[];}
  };
  const closeList=()=>{
    if(listType){output.push(`</${listType}>`); listType='';}
  };
  const flushTextBlocks=()=>{flushParagraph(); closeList();};

  for(const line of lines){
    const fence=line.match(/^\s*```([\w-]*)\s*$/);
    if(inCode){
      if(fence){
        const language=codeLanguage ? ` class="language-${codeLanguage}"` : '';
        output.push(`<pre><code${language}>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        codeLines=[]; codeLanguage=''; inCode=false;
      }else{
        codeLines.push(line);
      }
      continue;
    }
    if(fence){flushTextBlocks(); inCode=true; codeLanguage=fence[1].replace(/[^\w-]/g,''); continue;}
    if(!line.trim()){flushTextBlocks(); continue;}

    const heading=line.match(/^(#{1,6})\s+(.+)$/);
    if(heading){
      flushTextBlocks();
      const level=heading[1].length;
      output.push(`<h${level}>${renderInlineMarkdown(heading[2])}</h${level}>`);
      continue;
    }
    if(/^\s*([-*_])\1\1+\s*$/.test(line)){flushTextBlocks(); output.push('<hr>'); continue;}

    const quote=line.match(/^\s*>\s?(.*)$/);
    if(quote){flushTextBlocks(); output.push(`<blockquote>${renderInlineMarkdown(quote[1])}</blockquote>`); continue;}

    const unordered=line.match(/^\s*[-*+]\s+(.+)$/);
    const ordered=line.match(/^\s*\d+\.\s+(.+)$/);
    if(unordered || ordered){
      flushParagraph();
      const nextType=unordered ? 'ul' : 'ol';
      if(listType!==nextType){closeList(); listType=nextType; output.push(`<${listType}>`);}
      output.push(`<li>${renderInlineMarkdown((unordered || ordered)[1])}</li>`);
      continue;
    }

    closeList();
    paragraph.push(line);
  }

  if(inCode){output.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);}
  flushTextBlocks();
  return output.join('');
}

function sourceDescription(source=''){
  const labels={
    private_kb:'Marasoft Pay ERP guide',
    web_search:'Web reference',
    web:'Web reference',
    direct:'General support',
    insufficient_evidence:'No matching guide found',
  };
  return labels[source] || '';
}

function addMessage(role, text, source='', citations=[]){
  const wrap=document.createElement('article');
  if(role==='user'){
    wrap.className='question-message';
    wrap.innerHTML=`<div class="question-text">${renderMarkdown(text)}</div>`;
  }else{
    wrap.className='answer-message';
    const label=sourceDescription(source);
    const citeHtml=citations.length
      ? `<div class="citations"><strong>References</strong><br>${citations.map(c=>c.url?`<a href="${escapeHtml(c.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(c.title)}</a>`:escapeHtml(c.title)).join('<br>')}</div>`
      : '';
    wrap.innerHTML=`<div class="answer-heading"><img src="/static/images/marasoft-pay-icon.png" alt=""><strong>ERP Help Desk</strong>${label?`<span class="source-label">${escapeHtml(label)}</span>`:''}</div><div class="answer-content">${renderMarkdown(text)}</div>${citeHtml}`;
  }
  chat.appendChild(wrap);
  wrap.scrollIntoView({behavior:'smooth',block:'nearest'});
}

async function askAgent(q){
  if(sendButton.disabled) return;
  document.querySelector('.welcome-card')?.remove();
  addMessage('user',q);
  question.value='';
  requestStatus.textContent='Looking through the available guides\u2026';
  sendButton.disabled=true;
  document.querySelectorAll('[data-question]').forEach(button=>button.disabled=true);
  sendButton.textContent='Searching\u2026';
  try{
    const res=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:q})});
    const data=await res.json(); if(!res.ok) throw new Error(data.detail||'Request failed');
    addMessage('assistant',data.answer,data.source_used,data.citations||[]);
    requestStatus.textContent=`Response ready \u00b7 ${sourceDescription(data.source_used) || 'Support guidance'}`;
  }catch(e){
    addMessage('assistant','We couldn\u2019t retrieve guidance just now. Please try again in a moment.');
    requestStatus.textContent='Unable to retrieve guidance';
  }
  finally{
    sendButton.disabled=false;
    sendButton.innerHTML='Find steps <span aria-hidden="true">&rarr;</span>';
    document.querySelectorAll('[data-question]').forEach(button=>button.disabled=false);
  }
}
form.addEventListener('submit',e=>{e.preventDefault(); const q=question.value.trim(); if(q) askAgent(q);});
question.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&!e.shiftKey){e.preventDefault(); form.requestSubmit();}
});
document.querySelectorAll('[data-question]').forEach(button=>button.addEventListener('click',()=>askAgent(button.dataset.question)));

const modal=document.getElementById('uploadModal');
const closeUploadButton=document.getElementById('closeUpload');
let uploadOpener=null;
function closeUploadModal(){
  modal.classList.add('hidden');
  uploadOpener?.focus();
}
document.querySelectorAll('[data-open-upload]').forEach(button=>button.addEventListener('click',()=>{
  uploadOpener=button;
  modal.classList.remove('hidden');
  document.getElementById('adminKey').focus();
}));
closeUploadButton.addEventListener('click',closeUploadModal);
modal.addEventListener('click',event=>{if(event.target===modal) closeUploadModal();});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!modal.classList.contains('hidden')) closeUploadModal();});
document.getElementById('uploadBtn').onclick=async()=>{
  const file=document.getElementById('fileInput').files[0]; const key=document.getElementById('adminKey').value; const status=document.getElementById('uploadStatus');
  if(!file){status.textContent='Choose a file first.'; return;}
  const button=document.getElementById('uploadBtn');
  button.disabled=true; button.textContent='Adding guide\u2026'; status.textContent='Uploading and adding the guide to the library\u2026';
  const fd=new FormData(); fd.append('file',file);
  try{
    const r=await fetch('/api/ingest',{method:'POST',headers:{'X-Admin-Key':key},body:fd});
    const d=await r.json();
    if(!r.ok) throw new Error(d.detail||'Upload failed');
    status.textContent=`Added ${d.file} to the help library.`;
  }catch(e){status.textContent=`Could not add this guide: ${e.message}`;}
  finally{button.disabled=false; button.textContent='Add to help library';}
};
