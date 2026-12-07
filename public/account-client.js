(() => {
  "use strict";
  const script = document.currentScript;
  if (!script || document.getElementById("k2id-launcher")) return;
  const API = String(script.dataset.api || "").replace(/\/+$/, "");
  const APP = script.dataset.app === "docu-blend" ? "docu-blend" : "k2-x";
  if (!API) return;
  const KEY = "k2x_identity_session_v1";
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = new URL("/account-client.css", location.href).href;
  document.head.append(css);
  const make = (tag, attrs, text) => {
    const n = document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k,v]) => {
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else n.setAttribute(k, String(v));
    });
    if (text) n.textContent = text;
    return n;
  };
  const bytes = n => n < 1024 ? n+" B" : n < 1048576 ? (n/1024).toFixed(1)+" KB" : (n/1048576).toFixed(1)+" MB";
  const date = n => new Date(Number(n)*1000).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});
  const days = n => Math.max(0,Math.ceil((Number(n)*1000-Date.now())/86400000));
  const getToken = () => { try{return sessionStorage.getItem(KEY)||"";}catch{return "";} };
  const setToken = t => { try{sessionStorage.setItem(KEY,t);}catch{} };
  const clearToken = () => { try{sessionStorage.removeItem(KEY);}catch{} };
  const api = async (path, opts={}) => {
    const headers = new Headers(opts.headers || {});
    headers.set("X-App-ID",APP);
    if (getToken()) headers.set("Authorization","Bearer "+getToken());
    if (opts.json !== undefined) { headers.set("Content-Type","application/json"); opts.body=JSON.stringify(opts.json); delete opts.json; }
    const response = await fetch(API+path,{...opts,headers,credentials:"omit",cache:"no-store"});
    const data = (response.headers.get("content-type")||"").includes("json") ? await response.json().catch(()=>({})) : {};
    if (!response.ok) throw new Error(data.error || "Request failed ("+response.status+").");
    return {response,data};
  };
  const launcher = make("button",{id:"k2id-launcher",type:"button","aria-haspopup":"dialog","aria-expanded":"false"});
  launcher.innerHTML = "<span class='k2id-launch-icon' aria-hidden='true'>♤</span><span>Account &amp; storage</span>";
  const overlay = make("div",{id:"k2id-overlay",class:"k2id-overlay",hidden:"",role:"presentation"});
  overlay.innerHTML = [
    "<section class='k2id-dialog' role='dialog' aria-modal='true' aria-labelledby='k2id-title' tabindex='-1'>",
    "<header class='k2id-header'><div><div class='k2id-brand'>K210209♤ STUDIOS</div><h2 id='k2id-title'>Your account</h2><p class='k2id-subtitle'>One account across your Studio apps</p></div><button class='k2id-close' type='button' aria-label='Close account panel'>×</button></header>",
    "<div class='k2id-notice' role='status' aria-live='polite' hidden></div>",
    "<div class='k2id-body'><section class='k2id-auth' data-view='auth'>",
    "<div class='k2id-auth-tabs' role='tablist' aria-label='Account access'><button type='button' class='active' data-tab='login' role='tab' aria-selected='true'>Sign in</button><button type='button' data-tab='register' role='tab' aria-selected='false'>Create account</button></div>",
    "<form class='k2id-form' data-form='login'><h3>Welcome back</h3><label>Email address<input name='email' type='email' autocomplete='email' required maxlength='320' placeholder='you@example.com'></label><label>Password<input name='password' type='password' autocomplete='current-password' required minlength='12' maxlength='128'></label><button class='k2id-primary' type='submit'>Sign in</button><button class='k2id-link' type='button' data-action='forgot'>Forgot password?</button><button class='k2id-link' type='button' data-action='resend'>Resend verification email</button></form>",
    "<form class='k2id-form' data-form='register' hidden><h3>Create your Studio account</h3><p class='k2id-help'>Verify your email before signing in. Passwords must contain at least 12 characters.</p><label>Email address<input name='email' type='email' autocomplete='email' required maxlength='320' placeholder='you@example.com'></label><label>Password<input name='password' type='password' autocomplete='new-password' required minlength='12' maxlength='128'></label><label>Confirm password<input name='confirm' type='password' autocomplete='new-password' required minlength='12' maxlength='128'></label><button class='k2id-primary' type='submit'>Create account</button></form>",
    "<form class='k2id-form' data-form='forgot' hidden><h3>Reset your password</h3><p class='k2id-help'>We’ll send a time-limited reset link when an eligible account exists.</p><label>Email address<input name='email' type='email' autocomplete='email' required maxlength='320'></label><button class='k2id-primary' type='submit'>Send reset link</button><button class='k2id-link' type='button' data-action='back'>Back to sign in</button></form>",
    "<form class='k2id-form' data-form='resend' hidden><h3>Resend verification</h3><p class='k2id-help'>Enter the email address used to create your account.</p><label>Email address<input name='email' type='email' autocomplete='email' required maxlength='320'></label><button class='k2id-primary' type='submit'>Send verification email</button><button class='k2id-link' type='button' data-action='back'>Back to sign in</button></form>",
    "</section>",
    "<section class='k2id-account' data-view='account' hidden><div class='k2id-profile'><div class='k2id-avatar'>♤</div><div class='k2id-profile-copy'><strong data-email></strong><span>Verified Studio account</span></div><button class='k2id-quiet' type='button' data-action='logout'>Sign out</button></div>",
    "<div class='k2id-storage-card'><div class='k2id-section-heading'><div><span class='k2id-kicker'>SHARED STORAGE</span><h3>Your 50 MiB allocation</h3></div><strong data-usage>0 MB / 50 MB</strong></div><div class='k2id-meter' role='progressbar' aria-label='Shared storage used' aria-valuemin='0' aria-valuemax='100' aria-valuenow='0'><span data-bar></span></div><div class='k2id-storage-foot'><span data-remaining>50 MB available</span><span>Shared by both apps</span></div><p class='k2id-storage-note'>Files are kept for seven days. Files approaching expiry are flagged here; quota is released only after storage confirms removal.</p></div>",
    "<div class='k2id-files-head'><div><span class='k2id-kicker'>YOUR FILES</span><h3>Shared file library</h3></div><button type='button' class='k2id-quiet' data-action='refresh'>Refresh</button></div>",
    "<label class='k2id-file-label'><span class='k2id-plus'>＋</span><span><strong>Upload a file</strong><small>PDF, Office, text, CSV, JSON, PNG, JPG, WebP or GIF · max 50 MiB</small></span><input type='file' data-upload accept='.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.webp,.gif'></label>",
    "<div class='k2id-file-list' data-files><div class='k2id-empty'>Loading your files…</div></div><div class='k2id-account-foot'>Your library is private to your account. Both Studio apps share the same allowance.</div></section></div>",
    "<footer class='k2id-footer'><span>Secure account services</span><span>K210209♤ Studios</span></footer></section>"
  ].join("");
  document.body.append(launcher,overlay);
  const notice=overlay.querySelector(".k2id-notice"), auth=overlay.querySelector("[data-view=auth]"), account=overlay.querySelector("[data-view=account]");
  let busy=false;
  function say(msg,kind){notice.textContent=msg;notice.dataset.kind=kind||"info";notice.hidden=!msg;}
  function formShow(name){overlay.querySelectorAll("[data-form]").forEach(f=>f.hidden=f.dataset.form!==name);overlay.querySelectorAll("[data-tab]").forEach(b=>{const on=b.dataset.tab===name;b.classList.toggle("active",on);b.setAttribute("aria-selected",String(on));});say("");}
  function showAuth(name){auth.hidden=false;account.hidden=true;formShow(name||"login");launcher.dataset.signedIn="false";}
  function busySet(value){busy=value;overlay.querySelectorAll("button[type=submit],[data-upload]").forEach(b=>b.disabled=value);}
  function fileList(files){
    const target=overlay.querySelector("[data-files]");target.replaceChildren();
    if(!files.length){target.append(make("div",{class:"k2id-empty",text:"No files stored yet. Upload a file to access it from either Studio app."}));return;}
    files.forEach(file=>{
      const soon=days(file.expires_at)<=1;
      const card=make("article",{class:"k2id-file"});
      const info=make("div",{class:"k2id-file-info"});
      info.append(make("strong",{class:"k2id-file-name",text:file.file_name}),make("span",{class:"k2id-file-meta",text:(file.app_id==="docu-blend"?"Docu Blend Studio":"K2-X")+" · "+bytes(file.size_bytes)}),make("span",{class:"k2id-expiry"+(soon?" soon":""),text:soon?"Expires within 24 hours":"Expires "+date(file.expires_at)}));
      const actions=make("div",{class:"k2id-file-actions"});
      const down=make("button",{type:"button",class:"k2id-quiet",text:"Download"});
      down.addEventListener("click",()=>downloadFile(file,down));
      const del=make("button",{type:"button",class:"k2id-quiet danger",text:"Delete"});
      del.addEventListener("click",()=>deleteFile(file,del));
      actions.append(down,del);card.append(info,actions);target.append(card);
    });
  }
  async function refresh(){
    const me=(await api("/api/auth/me")).data;
    const data=(await api("/api/storage/files")).data;
    const s=data.storage||me.storage||{},quota=Number(s.quotaBytes||52428800),used=Number(s.usedBytes||0),percent=quota?Math.min(100,used/quota*100):0;
    overlay.querySelector("[data-email]").textContent=me.user.email;
    overlay.querySelector("[data-usage]").textContent=bytes(used)+" / "+bytes(quota);
    overlay.querySelector("[data-remaining]").textContent=bytes(Math.max(0,quota-used))+" available";
    overlay.querySelector("[data-bar]").style.width=percent+"%";
    overlay.querySelector(".k2id-meter").setAttribute("aria-valuenow",String(Math.round(percent)));
    fileList(data.files||[]);auth.hidden=true;account.hidden=false;launcher.dataset.signedIn="true";
  }
  async function downloadFile(file,button){
    button.disabled=true;
    try{const result=await api("/api/storage/download/"+encodeURIComponent(file.id));const blob=await result.response.blob(),url=URL.createObjectURL(blob),a=make("a",{href:url,download:file.file_name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
    catch(e){say(e.message,"error");}finally{button.disabled=false;}
  }
  async function deleteFile(file,button){
    if(!confirm("Delete "+file.file_name+" from shared storage?"))return;
    button.disabled=true;
    try{await api("/api/storage/files/"+encodeURIComponent(file.id),{method:"DELETE"});say("File deleted. Your shared allowance has been updated.","success");await refresh();}
    catch(e){say(e.message,"error");button.disabled=false;}
  }
  async function submit(form){
    if(busy)return;
    const v=Object.fromEntries(new FormData(form).entries()),type=form.dataset.form;busySet(true);
    try{
      if(type==="register"){
        if(v.password!==v.confirm)throw new Error("The passwords do not match.");
        await api("/api/auth/register",{method:"POST",json:{email:v.email,password:v.password}});
        form.reset();formShow("login");say("Account created. Check your inbox for the verification link, then sign in.","success");
      }else if(type==="login"){
        const data=(await api("/api/auth/login",{method:"POST",json:{email:v.email,password:v.password}})).data;
        setToken(data.token);form.reset();await refresh();say("You are signed in. Your storage is shared across both apps.","success");
      }else if(type==="forgot"){
        await api("/api/auth/forgot",{method:"POST",json:{email:v.email}});form.reset();say("If an eligible account exists, a password-reset link will be sent.","success");
      }else if(type==="resend"){
        await api("/api/auth/resend",{method:"POST",json:{email:v.email}});form.reset();say("If an unverified account exists, a new verification email will be sent.","success");
      }
    }catch(e){say(e.message+(e.message.includes("Verify your email")?" Use the resend option if needed.":""),"error");}
    finally{busySet(false);}
  }
  async function upload(file){
    if(!file||busy)return;
    if(file.size>52428800){say("This file exceeds the 50 MiB account allowance.","error");return;}
    busySet(true);
    say("Preparing "+file.name+"…");
    let uploadId="";
    try{
      const begun=(await api("/api/storage/upload/begin",{method:"POST",json:{fileName:file.name,sizeBytes:file.size}})).data.upload;
      uploadId=begun.id;
      const chunkSize=Number(begun.chunkSizeBytes),chunkCount=Number(begun.chunkCount);
      if(!uploadId||!Number.isSafeInteger(chunkSize)||chunkSize<1||!Number.isSafeInteger(chunkCount)||chunkCount<1)throw new Error("The storage service returned an invalid upload plan.");
      for(let index=0;index<chunkCount;index++){
        const chunk=file.slice(index*chunkSize,Math.min(file.size,(index+1)*chunkSize));
        await api("/api/storage/upload/"+encodeURIComponent(uploadId)+"/chunks/"+index,{method:"PUT",headers:{"Content-Type":"application/octet-stream"},body:chunk});
        const progress=Math.round(((index+1)/chunkCount)*100);
        say("Uploading "+file.name+" · "+progress+"% ("+(index+1)+"/"+chunkCount+")");
      }
      await api("/api/storage/upload/"+encodeURIComponent(uploadId)+"/complete",{method:"POST",json:{}});
      uploadId="";
      say("Upload complete. The file is shared by both apps and expires in seven days.","success");
      await refresh();
    }catch(e){
      if(uploadId){
        const listed=await api("/api/storage/files").catch(()=>null);
        const saved=listed?.data?.files?.some(item=>item.id===uploadId);
        if(saved){
          uploadId="";
          say("The file was saved successfully. Your file list has been refreshed.","success");
          await refresh();
          return;
        }
        await api("/api/storage/upload/"+encodeURIComponent(uploadId),{method:"DELETE"}).catch(()=>{});
      }
      say(e.message,"error");
    }finally{
      busySet(false);
      overlay.querySelector("[data-upload]").value="";
    }
  }
  function open(){
    overlay.hidden=false;document.body.classList.add("k2id-lock-scroll");launcher.setAttribute("aria-expanded","true");
    if(getToken())refresh().catch(()=>{clearToken();showAuth("login");});else showAuth("login");
    overlay.querySelector(".k2id-close").focus({preventScroll:true});
  }
  function close(){overlay.hidden=true;document.body.classList.remove("k2id-lock-scroll");launcher.setAttribute("aria-expanded","false");launcher.focus({preventScroll:true});}
  launcher.addEventListener("click",open);
  overlay.querySelector(".k2id-close").addEventListener("click",close);
  overlay.addEventListener("click",e=>{if(e.target===overlay)close();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!overlay.hidden)close();if(e.key==="Tab"&&!overlay.hidden){const f=[...overlay.querySelectorAll("button:not(:disabled),input:not(:disabled)")].filter(n=>!n.hidden);if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f[f.length-1].focus();}else if(!e.shiftKey&&document.activeElement===f[f.length-1]){e.preventDefault();f[0].focus();}}});
  overlay.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>formShow(b.dataset.tab)));
  overlay.querySelectorAll("[data-form]").forEach(f=>f.addEventListener("submit",e=>{e.preventDefault();submit(f);}));
  overlay.querySelectorAll("[data-action]").forEach(b=>b.addEventListener("click",async()=>{
    const a=b.dataset.action;
    if(a==="forgot"||a==="resend"||a==="back")formShow(a==="back"?"login":a);
    else if(a==="logout"){try{await api("/api/auth/logout",{method:"POST"});}catch{}clearToken();showAuth("login");say("You have been signed out.","success");}
    else if(a==="refresh"){b.disabled=true;try{await refresh();say("Your file list is up to date.","success");}catch(e){say(e.message,"error");}finally{b.disabled=false;}}
  }));
  overlay.querySelector("[data-upload]").addEventListener("change",e=>upload(e.target.files&&e.target.files[0]));
  fetch(API+"/api/health",{cache:"no-store"}).catch(()=>{launcher.title="Account service may be unavailable";});
})();