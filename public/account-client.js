(() => {
  "use strict";
  const script = document.currentScript;
  if (!script || document.getElementById("k2id-launcher")) return;
  const SUPABASE_URL = String(script.dataset.supabaseUrl || "").replace(/\/+$/, "");
  const SUPABASE_KEY = String(script.dataset.supabaseKey || "");
  const BUCKET = "studio-shared";
  const TERMS_VERSION = "2026-12-08-v2";
  const APP = script.dataset.app === "docu-blend" ? "docu-blend" : "k2-x";
  if (!SUPABASE_URL || !SUPABASE_KEY) return;
  const KEY = "k210209_studio_supabase_session_v1";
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
  const date = n => new Date(Number.isFinite(Number(n)) && String(n).trim()!=="" ? Number(n)*1000 : n).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});
  const days = n => Math.max(0,Math.ceil((new Date(Number.isFinite(Number(n)) && String(n).trim()!=="" ? Number(n)*1000 : n).getTime()-Date.now())/86400000));
  const readSession = () => { try { return JSON.parse(localStorage.getItem(KEY)||"null"); } catch { return null; } };
  const setToken = data => {
    if (!data || !data.access_token) return;
    const expiresAt = Number(data.expires_at || (Math.floor(Date.now()/1000) + Number(data.expires_in || 3600)));
    try { localStorage.setItem(KEY, JSON.stringify({access_token:data.access_token,refresh_token:data.refresh_token||"",expires_at:expiresAt,user:data.user||null})); window.dispatchEvent(new CustomEvent("k2id:session-updated")); } catch {}
  };
  const getToken = () => readSession()?.access_token || "";
  const clearToken = () => { try { localStorage.removeItem(KEY); } catch {} };
  const responseData = async response => {
    const type = response.headers.get("content-type") || "";
    if (type.includes("json")) return await response.json().catch(()=>({}));
    const text = await response.text().catch(()=> "");
    return text ? {message:text} : {};
  };
  const fail = (data, response) => {
    const error = new Error(data.error_description || data.msg || data.message || data.error || ("Request failed ("+response.status+")."));
    error.status = response.status;
    return error;
  };
  const authRequest = async (path, json, token) => {
    const headers = new Headers({"apikey":SUPABASE_KEY});
    if (json !== undefined) headers.set("Content-Type","application/json");
    if (token) headers.set("Authorization","Bearer "+token);
    const response = await fetch(SUPABASE_URL+path,{method:"POST",headers,body:json===undefined?undefined:JSON.stringify(json),cache:"no-store"});
    const data = await responseData(response);
    if (!response.ok) throw fail(data,response);
    return {response,data};
  };
  let refreshPromise = null;
  const refreshSession = async () => {
    if (refreshPromise) return refreshPromise;
    const current = readSession();
    if (!current?.refresh_token) { clearToken(); throw new Error("Your session has expired. Please sign in again."); }
    refreshPromise = (async () => {
      try {
        const result = await authRequest("/auth/v1/token?grant_type=refresh_token",{refresh_token:current.refresh_token});
        setToken(result.data);
        return readSession();
      } catch (error) {
        clearToken();
        throw error;
      } finally {
        refreshPromise = null;
      }
    })();
    return refreshPromise;
  };
  const ensureSession = async () => {
    let session = readSession();
    if (!session?.access_token) throw new Error("Please sign in to continue.");
    if (Number(session.expires_at||0)*1000 < Date.now()+60000) session = await refreshSession();
    return session;
  };
  const api = async (path, opts={}, retried=false) => {
    const session = await ensureSession();
    const headers = new Headers(opts.headers || {});
    headers.set("apikey",SUPABASE_KEY);
    headers.set("Authorization","Bearer "+session.access_token);
    const rawResponse = opts.rawResponse === true;
    if (opts.json !== undefined) { headers.set("Content-Type","application/json"); opts = {...opts,body:JSON.stringify(opts.json)}; delete opts.json; }
    if (opts.rawResponse !== undefined) { opts = {...opts}; delete opts.rawResponse; }
    const response = await fetch(SUPABASE_URL+path,{...opts,headers,cache:"no-store"});
    if (response.status===401 && !retried && session.refresh_token) {
      await refreshSession();
      return api(path,{...opts,rawResponse},true);
    }
    if (rawResponse) {
      if (!response.ok) throw fail(await responseData(response.clone()),response);
      return {response,data:null};
    }
    const data = await responseData(response);
    if (!response.ok) throw fail(data,response);
    return {response,data};
  };
  async function adminRequest(path,options={}){
    const session=await ensureSession();
    const headers=new Headers({"apikey":SUPABASE_KEY,"Authorization":"Bearer "+session.access_token});
    if(options.json!==undefined)headers.set("Content-Type","application/json");
    const response=await fetch(SUPABASE_URL+"/functions/v1/studio-admin"+path,{method:options.method||"GET",headers,body:options.json===undefined?undefined:JSON.stringify(options.json),cache:"no-store"});
    const data=await responseData(response);
    if(!response.ok)throw fail(data,response);
    return data;
  }
  function renderAdminUsers(users){
    const target=overlay.querySelector("[data-admin-users]");target.replaceChildren();
    if(!users.length){target.append(make("div",{class:"k2id-empty",text:"No accounts found on this page."}));return;}
    users.forEach(user=>{
      const card=make("article",{class:"k2id-file"});
      const info=make("div",{class:"k2id-file-info"});
      info.append(make("strong",{class:"k2id-file-name",text:user.email||user.id}));
      info.append(make("span",{class:"k2id-file-meta",text:"Used "+bytes(user.storage_used_bytes)+" of "+bytes(user.quota_bytes)}));
      const usageBar=make("div",{class:"k2id-admin-meter"});const usageFill=make("span",{});usageFill.style.width=Math.min(100,Number(user.storage_used_bytes||0)/Math.max(1,Number(user.quota_bytes||52428800))*100)+"%";usageBar.append(usageFill);info.append(usageBar);
      info.append(make("span",{class:"k2id-file-meta",text:user.email_confirmed_at?"Email verified":"Email not verified"}));
      if(user.banned_until)info.append(make("span",{class:"k2id-expiry soon",text:"Suspended until "+date(user.banned_until)}));
      const actions=make("div",{class:"k2id-file-actions"});
      const quota=make("button",{type:"button",class:"k2id-quiet",text:"Change limit"});
      quota.addEventListener("click",async()=>{
        const current=(Number(user.quota_bytes)/1048576).toFixed(0);
        const value=prompt("New storage allowance (MiB). You can enter a decimal value. It cannot be lower than the user's current usage.",current);
        if(value===null)return;
        const mb=Number(value);
        const quotaBytes=Math.round(mb*1048576);if(!Number.isFinite(mb)||mb<=0||!Number.isSafeInteger(quotaBytes)){say("Enter a positive MiB value within the supported storage range.","error");return;}
        quota.disabled=true;
        try{await adminRequest("/users/"+encodeURIComponent(user.id)+"/quota",{method:"PATCH",json:{quota_bytes:quotaBytes}});say("Storage allowance updated.","success");await loadAdmin();}
        catch(e){say(e.message,"error");}finally{quota.disabled=false;}
      });
      const ban=make("button",{type:"button",class:"k2id-quiet",text:user.banned_until?"Restore":"Suspend"});
      ban.addEventListener("click",async()=>{
        const action=user.banned_until?"unban":"ban";
        if(!confirm((action==="ban"?"Suspend":"Restore")+" "+(user.email||"this account")+"?"))return;
        ban.disabled=true;
        try{await adminRequest("/users/"+encodeURIComponent(user.id)+"/"+action,{method:"POST",json:{}});say("Account status updated.","success");await loadAdmin();}
        catch(e){say(e.message,"error");}finally{ban.disabled=false;}
      });
      const remove=make("button",{type:"button",class:"k2id-quiet danger",text:"Delete"});
      remove.addEventListener("click",async()=>{
        if(!confirm("Permanently delete "+(user.email||"this account")+" and its stored files? This cannot be undone."))return;
        remove.disabled=true;
        try{await adminRequest("/users/"+encodeURIComponent(user.id),{method:"DELETE"});say("Account and its stored files deleted.","success");await loadAdmin();}
        catch(e){say(e.message,"error");remove.disabled=false;}
      });
      actions.append(quota,ban,remove);card.append(info,actions);target.append(card);
    });
  }
  async function loadAdmin(){
    const search=overlay.querySelector("[data-admin-search]")?.value||"";
    const result=await adminRequest("/users?per_page=50&search="+encodeURIComponent(search));
    renderAdminUsers(result.users||[]);
    const audit=await adminRequest("/audit");
    const target=overlay.querySelector("[data-admin-audit]");target.replaceChildren();
    (audit.events||[]).slice(0,12).forEach(event=>{
      target.append(make("div",{class:"k2id-admin-audit-row",text:event.action.replace(/_/g," ")+" · "+(event.target_user_id||"platform")+" · "+date(event.created_at)}));
    });
    if(!audit.events?.length)target.append(make("div",{class:"k2id-empty",text:"No administrator actions recorded yet."}));
  }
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
    "<form class='k2id-form' data-form='reset' hidden><h3>Choose a new password</h3><p class='k2id-help'>Use at least 12 characters. Your new password will replace the previous one.</p><label>New password<input name='password' type='password' autocomplete='new-password' required minlength='12' maxlength='128'></label><label>Confirm new password<input name='confirm' type='password' autocomplete='new-password' required minlength='12' maxlength='128'></label><button class='k2id-primary' type='submit'>Update password</button></form>",
    "<form class='k2id-form' data-form='resend' hidden><h3>Resend verification</h3><p class='k2id-help'>Enter the email address used to create your account.</p><label>Email address<input name='email' type='email' autocomplete='email' required maxlength='320'></label><button class='k2id-primary' type='submit'>Send verification email</button><button class='k2id-link' type='button' data-action='back'>Back to sign in</button></form>",
    "</section>",
    "<section class='k2id-account' data-view='account' hidden><div class='k2id-profile'><div class='k2id-avatar'>♤</div><div class='k2id-profile-copy'><strong data-email></strong><span>Verified Studio account</span></div><button class='k2id-quiet' type='button' data-action='logout'>Sign out</button></div>",
    "<section class='k2id-storage-card k2id-admin' data-admin hidden><div class='k2id-files-head'><div><span class='k2id-kicker'>STUDIO ADMINISTRATION</span><h3>Account management</h3></div><button type='button' class='k2id-quiet' data-admin-refresh>Refresh</button></div><label class='k2id-admin-search-label'>Find an account<input type='search' data-admin-search placeholder='Search by email' autocomplete='off'></label><button type='button' class='k2id-quiet' data-admin-search-button>Search accounts</button><div class='k2id-file-list' data-admin-users><div class='k2id-empty'>Loading administrator tools…</div></div><div class='k2id-admin-audit'><strong>Recent administrator activity</strong><div class='k2id-file-list' data-admin-audit></div></div></section>",
    "<section class='k2id-storage-card k2id-platform-stats' aria-label='Studio storage overview'><div class='k2id-files-head'><div><span class='k2id-kicker'>STUDIO OVERVIEW</span><h3>Platform capacity</h3></div><span class='k2id-file-meta' data-platform-updated>Live · updating</span></div><div class='k2id-platform-grid'><div><span>Total users</span><strong data-platform-users>—</strong></div><div><span>Total storage</span><strong data-platform-total>—</strong></div><div><span>Storage in use</span><strong data-platform-used>—</strong></div><div><span>Storage remaining</span><strong data-platform-remaining>—</strong></div></div></section>",
    "<div class='k2id-storage-card'><div class='k2id-section-heading'><div><span class='k2id-kicker'>SHARED STORAGE</span><h3>Your 50 MiB allocation</h3></div><strong data-usage>0 MB / 50 MB</strong></div><div class='k2id-meter' role='progressbar' aria-label='Shared storage used' aria-valuemin='0' aria-valuemax='100' aria-valuenow='0'><span data-bar></span></div><div class='k2id-storage-foot'><span data-remaining>50 MB available</span><span>Shared by both apps</span></div><p class='k2id-storage-note'>Files are kept for seven days. Files approaching expiry are flagged here; quota is released only after storage confirms removal.</p></div>",
    "<div class='k2id-files-head'><div><span class='k2id-kicker'>YOUR FILES</span><h3>Shared file library</h3></div><button type='button' class='k2id-quiet' data-action='refresh'>Refresh</button></div>",
    "<label class='k2id-file-label'><span class='k2id-plus'>＋</span><span><strong>Upload a file</strong><small>PDF, Office, text, CSV, JSON, PNG, JPG, WebP or GIF · max 50 MiB</small></span><input type='file' data-upload accept='.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.webp,.gif'></label>",
    "<div class='k2id-file-list' data-files><div class='k2id-empty'>Loading your files…</div></div><div class='k2id-account-foot'>Your library is private to your account. Both Studio apps share the same allowance.</div></section></div>",
    "<footer class='k2id-footer'><span>Secure account services</span><span>K210209♤ Studios</span></footer></section>"
  ].join("");
  document.body.append(launcher,overlay);
  const termsGate=make("div",{id:"k2id-terms-gate",class:"k2id-terms-overlay",hidden:"",role:"presentation"});
  termsGate.innerHTML="<section class='k2id-terms-dialog' role='dialog' aria-modal='true' aria-labelledby='k2id-terms-title'><header class='k2id-terms-header'><span class='k2id-brand'>K210209 STUDIOS</span><h2 id='k2id-terms-title'>Terms and Conditions</h2><p data-terms-description>Review the Studio terms before accessing your account. Your decision is saved to your account and applies across Docu Blend Studio and K2-X.</p></header><div class='k2id-terms-checking' data-terms-checking hidden><span class='k2id-terms-spinner'></span><strong>Checking account acceptance</strong><span>Verifying your saved Terms and Conditions decision…</span></div><iframe class='k2id-terms-frame' src='/terms.html' title='Studio Terms and Conditions'></iframe><div class='k2id-terms-error' data-terms-error role='alert' hidden></div><label class='k2id-terms-check'><input type='checkbox' data-terms-check><span>I have read and agree to the Terms and Conditions.</span></label><footer class='k2id-terms-actions'><button type='button' class='k2id-quiet danger' data-terms-decline>I do not agree</button><button type='button' class='k2id-primary' data-terms-accept disabled>I agree and continue</button></footer></section>";
  document.body.append(termsGate);
  const notice=overlay.querySelector(".k2id-notice"), auth=overlay.querySelector("[data-view=auth]"), account=overlay.querySelector("[data-view=account]");
  let busy=false;
  let adminLiveTimer=null;
  let termsMode="",termsPayload=null,termsResolver=null,termsPendingPromise=null,termsBusy=false;
  function say(msg,kind){notice.textContent=msg;notice.dataset.kind=kind||"info";notice.hidden=!msg;}
  function showTermsGate(mode,payload){
    if(termsPendingPromise)return termsPendingPromise;
    termsMode=mode;termsPayload=payload||{};
    termsGate.classList.remove("is-checking");
    termsGate.querySelector("#k2id-terms-title").textContent="Terms and Conditions";
    termsGate.querySelector("[data-terms-description]").textContent="Review the Studio terms before accessing your account. Your decision is saved to your account and applies across Docu Blend Studio and K2-X.";
    termsGate.querySelector("[data-terms-checking]").hidden=true;
    termsGate.querySelector(".k2id-terms-frame").hidden=false;
    termsGate.querySelector("[data-terms-check]").parentElement.hidden=false;
    termsGate.querySelector(".k2id-terms-actions").hidden=false;
    const checkbox=termsGate.querySelector("[data-terms-check]"),accept=termsGate.querySelector("[data-terms-accept]"),error=termsGate.querySelector("[data-terms-error]");
    checkbox.checked=false;accept.disabled=true;error.hidden=true;error.textContent="";
    accept.textContent=mode==="signup"?"Agree and create account":"I agree and continue";
    termsGate.querySelector("[data-terms-decline]").textContent=mode==="signup"?"Cancel account creation":"Decline and sign out";
    termsGate.hidden=false;document.body.classList.add("k2id-terms-lock");
    termsPendingPromise=new Promise(resolve=>{termsResolver=resolve;});
    return termsPendingPromise;
  }
  function finishTermsGate(result){
    termsGate.hidden=true;document.body.classList.remove("k2id-terms-lock");
    const resolve=termsResolver;termsResolver=null;termsPendingPromise=null;termsPayload=null;termsBusy=false;
    if(resolve)resolve(result);
  }
  async function acceptTermsFromGate(){
    if(termsBusy||!termsGate.querySelector("[data-terms-check]").checked)return;
    termsBusy=true;
    const accept=termsGate.querySelector("[data-terms-accept]"),decline=termsGate.querySelector("[data-terms-decline]"),error=termsGate.querySelector("[data-terms-error]");
    accept.disabled=true;decline.disabled=true;accept.textContent="Saving acceptance…";error.hidden=true;
    try{
      if(termsMode==="signup"){
        const redirect=encodeURIComponent(location.origin);
        const result=await authRequest("/auth/v1/signup?redirect_to="+redirect,{
          email:termsPayload.email,password:termsPayload.password,
          data:{studio_terms_accepted:true,studio_terms_version:TERMS_VERSION}
        });
        finishTermsGate({accepted:true,data:result.data});
      }else{
        const me=termsPayload.user||(await api("/auth/v1/user")).data;
        await api("/rest/v1/studio_terms_acceptances",{method:"POST",headers:{"Prefer":"return=minimal"},json:{
          user_id:me.id,terms_version:TERMS_VERSION,source:"existing_account"
        }});
        finishTermsGate({accepted:true,user:me});
      }
    }catch(e){
      termsBusy=false;accept.disabled=false;decline.disabled=false;
      accept.textContent=termsMode==="signup"?"Agree and create account":"I agree and continue";
      error.textContent=e.message||"Your acceptance could not be saved. Please try again.";error.hidden=false;
    }
  }
  async function declineTermsFromGate(){
    if(termsBusy)return;
    const mode=termsMode;
    if(mode==="existing"){
      termsBusy=true;try{await api("/auth/v1/logout",{method:"POST"});}catch{}clearToken();
    }
    finishTermsGate({accepted:false});
    if(mode==="signup"){
      overlay.querySelector("[data-form=register]")?.reset();formShow("login");
      say("An account cannot be created unless you accept the Terms and Conditions.","error");
    }else{
      showAuth("login");say("You have been signed out. You must accept the Terms and Conditions to use this account.","error");
    }
  }
  async function hasAcceptedTerms(userId){
    const path="/rest/v1/studio_terms_acceptances?select=terms_version&user_id=eq."+encodeURIComponent(userId)+"&terms_version=eq."+encodeURIComponent(TERMS_VERSION);
    const rows=(await api(path)).data||[];
    return rows.some(row=>row.terms_version===TERMS_VERSION);
  }
  function showTermsChecking(){
    if(termsPendingPromise)return;
    termsGate.classList.add("is-checking");
    termsGate.querySelector("#k2id-terms-title").textContent="Checking account access";
    termsGate.querySelector("[data-terms-description]").textContent="We are checking whether this account has accepted the current Studio Terms.";
    termsGate.querySelector("[data-terms-checking]").hidden=false;
    termsGate.querySelector(".k2id-terms-frame").hidden=true;
    termsGate.querySelector("[data-terms-check]").parentElement.hidden=true;
    termsGate.querySelector(".k2id-terms-actions").hidden=true;
    termsGate.hidden=false;document.body.classList.add("k2id-terms-lock");
  }
  function hideTermsChecking(){
    if(termsPendingPromise)return;
    termsGate.hidden=true;termsGate.classList.remove("is-checking");document.body.classList.remove("k2id-terms-lock");
    termsGate.querySelector("#k2id-terms-title").textContent="Terms and Conditions";
    termsGate.querySelector("[data-terms-description]").textContent="Review the Studio terms before accessing your account. Your decision is saved to your account and applies across Docu Blend Studio and K2-X.";
    termsGate.querySelector("[data-terms-checking]").hidden=true;
    termsGate.querySelector(".k2id-terms-frame").hidden=false;
    termsGate.querySelector("[data-terms-check]").parentElement.hidden=false;
    termsGate.querySelector(".k2id-terms-actions").hidden=false;
  }
  async function ensureTermsAccepted(user){
    showTermsChecking();
    try{
      if(await hasAcceptedTerms(user.id)){hideTermsChecking();return true;}
      const result=await showTermsGate("existing",{user});
      return !!result?.accepted;
    }catch(error){hideTermsChecking();throw error;}
  }
  termsGate.querySelector("[data-terms-check]").addEventListener("change",e=>{
    termsGate.querySelector("[data-terms-accept]").disabled=!e.target.checked||termsBusy;
  });
  termsGate.querySelector("[data-terms-accept]").addEventListener("click",acceptTermsFromGate);
  termsGate.querySelector("[data-terms-decline]").addEventListener("click",declineTermsFromGate);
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
    const me=(await api("/auth/v1/user")).data;
    const files=(await api("/rest/v1/studio_files?select=id,app_id,file_name,size_bytes,created_at,expires_at,object_path,mime_type&order=created_at.desc")).data||[];
    const limits=(await api("/rest/v1/studio_storage_limits?select=quota_bytes&user_id=eq."+encodeURIComponent(me.id))).data||[];
    const used=files.reduce((sum,file)=>sum+Number(file.size_bytes||0),0),quota=Number(limits[0]?.quota_bytes||52428800),percent=Math.min(100,used/quota*100);
    overlay.querySelector("[data-email]").textContent=me.email||"Signed-in account";
    try {
      const platform=await adminRequest("/stats");
      overlay.querySelector("[data-platform-users]").textContent=Number(platform.total_users||0).toLocaleString();
      overlay.querySelector("[data-platform-total]").textContent=bytes(platform.total_storage_bytes||0);
      overlay.querySelector("[data-platform-used]").textContent=bytes(platform.storage_used_bytes||0);
      overlay.querySelector("[data-platform-remaining]").textContent=bytes(platform.storage_remaining_bytes||0);
      overlay.querySelector("[data-platform-updated]").textContent="Updated "+date(platform.updated_at);
    } catch(error) {
      overlay.querySelector("[data-platform-updated]").textContent="Statistics unavailable";
      overlay.querySelector("[data-platform-updated]").title=error.message;
    }
    const adminPanel=overlay.querySelector("[data-admin]");
    if(adminPanel){adminPanel.hidden=(me.email||"").toLowerCase()!=="k210209.studios@gmail.com";if(!adminPanel.hidden)loadAdmin().catch(e=>say(e.message,"error"));}
    overlay.querySelector("[data-usage]").textContent=bytes(used)+" / "+bytes(quota);
    overlay.querySelector("[data-remaining]").textContent=bytes(Math.max(0,quota-used))+" available";
    overlay.querySelector("[data-bar]").style.width=percent+"%";
    overlay.querySelector(".k2id-meter").setAttribute("aria-valuenow",String(Math.round(percent)));
    fileList(files);auth.hidden=true;account.hidden=false;launcher.dataset.signedIn="true";
  }
  const storagePath = path => path.split("/").map(encodeURIComponent).join("/");
  async function downloadFile(file,button){
    button.disabled=true;
    try{
      const result=await api("/storage/v1/object/authenticated/"+BUCKET+"/"+storagePath(file.object_path),{rawResponse:true});
      const blob=await result.response.blob(),url=URL.createObjectURL(blob),a=make("a",{href:url,download:file.file_name});
      document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch(e){say(e.message,"error");}finally{button.disabled=false;}
  }
  async function deleteFile(file,button){
    if(!confirm("Delete "+file.file_name+" from shared storage?"))return;
    button.disabled=true;
    try{
      await api("/storage/v1/object/"+BUCKET,{method:"DELETE",json:{prefixes:[file.object_path]}});
      await api("/rest/v1/studio_files?id=eq."+encodeURIComponent(file.id),{method:"DELETE"});
      say("File deleted. Your shared allowance has been updated.","success");await refresh();
    }catch(e){say(e.message,"error");button.disabled=false;}
  }
  async function submit(form){
    if(busy)return;
    const v=Object.fromEntries(new FormData(form).entries()),type=form.dataset.form;busySet(true);
    try{
      if(type==="register"){
        if(v.password!==v.confirm)throw new Error("The passwords do not match.");
        const decision=await showTermsGate("signup",{email:v.email,password:v.password});
        if(!decision?.accepted){form.reset();return;}
        const result={data:decision.data};
        form.reset();
        if(result.data.access_token){
          setToken(result.data);
          const user=result.data.user||(await api("/auth/v1/user")).data;
          if(!await ensureTermsAccepted(user))return;
          await refresh();say("Your account is ready. You are signed in.","success");
        }else{
          formShow("login");say("Account created. Check your inbox for the verification link, then sign in.","success");
        }
      }else if(type==="login"){
        const data=(await authRequest("/auth/v1/token?grant_type=password",{email:v.email,password:v.password})).data;
        setToken(data);form.reset();
        const user=data.user||(await api("/auth/v1/user")).data;
        if(!await ensureTermsAccepted(user))return;
        await refresh();say("You are signed in. Your storage is shared across both apps.","success");
      }else if(type==="forgot"){
        await authRequest("/auth/v1/recover?redirect_to="+encodeURIComponent(location.origin),{email:v.email});
        form.reset();say("If an eligible account exists, a password-reset link will be sent.","success");
      }else if(type==="reset"){
        if(v.password!==v.confirm)throw new Error("The passwords do not match.");
        await api("/auth/v1/user",{method:"PUT",json:{password:v.password}});
        form.reset();
        const user=(await api("/auth/v1/user")).data;
        if(!await ensureTermsAccepted(user))return;
        await refresh();say("Your password has been updated successfully.","success");
      }else if(type==="resend"){
        await authRequest("/auth/v1/resend?redirect_to="+encodeURIComponent(location.origin),{type:"signup",email:v.email});
        form.reset();say("If an unverified account exists, a new verification email will be sent.","success");
      }
    }catch(e){say(e.message+(e.message.toLowerCase().includes("verify")?" Use the resend option if needed.":""),"error");}
    finally{busySet(false);}
  }
  const deleteReservation = async id => {
    await api("/rest/v1/studio_files?id=eq."+encodeURIComponent(id),{method:"DELETE"}).catch(()=>{});
  };
  const base64 = value => btoa(unescape(encodeURIComponent(value)));
  async function uploadTus(file,path){
    const session=await ensureSession();
    const endpoint=SUPABASE_URL.replace(".supabase.co",".storage.supabase.co")+"/storage/v1/upload/resumable";
    const metadata=[
      "bucketName "+base64(BUCKET),
      "objectName "+base64(path),
      "contentType "+base64(file.type||"application/octet-stream"),
      "cacheControl "+base64("3600")
    ].join(",");
    const created=await fetch(endpoint,{method:"POST",headers:{
      "apikey":SUPABASE_KEY,"Authorization":"Bearer "+session.access_token,
      "Tus-Resumable":"1.0.0","Upload-Length":String(file.size),
      "Upload-Metadata":metadata,"x-upsert":"false"
    }});
    if(!created.ok)throw fail(await responseData(created),created);
    const locationHeader=created.headers.get("Location");
    if(!locationHeader)throw new Error("The storage service did not return a resumable upload URL.");
    const uploadUrl=new URL(locationHeader,endpoint).href;
    const chunkSize=6*1024*1024;
    let offset=0;
    while(offset<file.size){
      const chunk=file.slice(offset,Math.min(file.size,offset+chunkSize));
      let current=await ensureSession();
      let response=await fetch(uploadUrl,{method:"PATCH",headers:{
        "apikey":SUPABASE_KEY,"Authorization":"Bearer "+current.access_token,
        "Tus-Resumable":"1.0.0","Upload-Offset":String(offset),
        "Content-Type":"application/offset+octet-stream"
      },body:chunk});
      if(response.status===401){
        current=await refreshSession();
        response=await fetch(uploadUrl,{method:"PATCH",headers:{
          "apikey":SUPABASE_KEY,"Authorization":"Bearer "+current.access_token,
          "Tus-Resumable":"1.0.0","Upload-Offset":String(offset),
          "Content-Type":"application/offset+octet-stream"
        },body:chunk});
      }
      if(!response.ok)throw fail(await responseData(response),response);
      offset=Number(response.headers.get("Upload-Offset")||offset+chunk.size);
      say("Uploading "+file.name+" · "+Math.round(offset/file.size*100)+"%");
    }
  }
  async function upload(file){
    if(!file||busy)return;
    if(file.size>52428800){say("This file exceeds the 50 MiB account allowance.","error");return;}
    busySet(true);say("Preparing "+file.name+"…");
    const id=crypto.randomUUID();
    let objectPath="";
    try{
      const me=(await api("/auth/v1/user")).data;
      objectPath=me.id+"/"+APP+"/"+id;
      await api("/rest/v1/studio_files",{method:"POST",headers:{"Prefer":"return=representation"},json:{
        id,user_id:me.id,app_id:APP,file_name:file.name,size_bytes:file.size,
        mime_type:file.type||"application/octet-stream",object_path:objectPath
      }});
      if(file.size>6*1024*1024){
        await uploadTus(file,objectPath);
      }else{
        await api("/storage/v1/object/"+BUCKET+"/"+storagePath(objectPath),{method:"POST",headers:{
          "Content-Type":file.type||"application/octet-stream","x-upsert":"false"
        },body:file});
      }
      say("Upload complete. The file is shared by both apps and expires in seven days.","success");
      await refresh();
    }catch(e){
      if(objectPath){
        await api("/storage/v1/object/"+BUCKET,{method:"DELETE",json:{prefixes:[objectPath]}}).catch(()=>{});
        await deleteReservation(id);
      }
      say(e.message,"error");
    }finally{
      busySet(false);
      overlay.querySelector("[data-upload]").value="";
    }
  }
  async function open(){
    overlay.hidden=false;
    if(adminLiveTimer)clearInterval(adminLiveTimer);
    adminLiveTimer=setInterval(()=>{if(!overlay.hidden&&getToken())refresh().catch(()=>{});},15000);
    document.body.classList.add("k2id-lock-scroll");launcher.setAttribute("aria-expanded","true");
    if(getToken()){
      try{const me=(await api("/auth/v1/user")).data;if(await ensureTermsAccepted(me))await refresh();}
      catch(e){clearToken();showAuth("login");say(e.message,"error");}
    }else showAuth("login");
    overlay.querySelector(".k2id-close").focus({preventScroll:true});
  }
  function close(){overlay.hidden=true;if(adminLiveTimer){clearInterval(adminLiveTimer);adminLiveTimer=null;}document.body.classList.remove("k2id-lock-scroll");launcher.setAttribute("aria-expanded","false");launcher.focus({preventScroll:true});}
  launcher.addEventListener("click",open);
  overlay.querySelector(".k2id-close").addEventListener("click",close);
  overlay.addEventListener("click",e=>{if(e.target===overlay)close();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!overlay.hidden)close();if(e.key==="Tab"&&!overlay.hidden){const f=[...overlay.querySelectorAll("button:not(:disabled),input:not(:disabled)")].filter(n=>!n.hidden);if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f[f.length-1].focus();}else if(!e.shiftKey&&document.activeElement===f[f.length-1]){e.preventDefault();f[0].focus();}}});
  overlay.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>formShow(b.dataset.tab)));
  overlay.querySelectorAll("[data-form]").forEach(f=>f.addEventListener("submit",e=>{e.preventDefault();submit(f);}));
  overlay.querySelectorAll("[data-action]").forEach(b=>b.addEventListener("click",async()=>{
    const a=b.dataset.action;
    if(a==="forgot"||a==="resend"||a==="back")formShow(a==="back"?"login":a);
    else if(a==="logout"){try{await api("/auth/v1/logout",{method:"POST"});}catch{}clearToken();showAuth("login");say("You have been signed out.","success");}
    else if(a==="refresh"){b.disabled=true;try{await refresh();say("Your file list is up to date.","success");}catch(e){say(e.message,"error");}finally{b.disabled=false;}}
  }));
  overlay.querySelector("[data-upload]").addEventListener("change",e=>upload(e.target.files&&e.target.files[0]));
  overlay.querySelector("[data-admin-refresh]")?.addEventListener("click",()=>loadAdmin().catch(e=>say(e.message,"error")));
  overlay.querySelector("[data-admin-search-button]")?.addEventListener("click",()=>loadAdmin().catch(e=>say(e.message,"error")));
  overlay.querySelector("[data-admin-search]")?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();loadAdmin().catch(error=>say(error.message,"error"));}});

  // Consume Supabase email-link credentials once and remove them from browser history.
  const authFragment = new URLSearchParams(location.hash.startsWith("#") ? location.hash.slice(1) : "");
  const redirectAccessToken = authFragment.get("access_token");
  const redirectError = authFragment.get("error_description") || authFragment.get("error");
  if (redirectAccessToken) {
    overlay.hidden=false;
    document.body.classList.add("k2id-lock-scroll");
    launcher.setAttribute("aria-expanded","true");
    setToken({
      access_token: redirectAccessToken,
      refresh_token: authFragment.get("refresh_token") || "",
      expires_in: Number(authFragment.get("expires_in") || 3600),
      expires_at: Number(authFragment.get("expires_at") || 0) || undefined
    });
    history.replaceState(null, "", location.pathname + location.search);
    if (authFragment.get("type") === "recovery") {
      showAuth("reset");
      say("Your reset link is ready. Choose a new password to continue.", "success");
    } else {
      (async()=>{
        const me=(await api("/auth/v1/user")).data;
        if(await ensureTermsAccepted(me)){await refresh();say("Your email has been verified. Your Studio account is ready.","success");}
      })().catch(error=>{clearToken();showAuth("login");say(error.message,"error");});
    }
  } else if (redirectError) {
    history.replaceState(null, "", location.pathname + location.search);
    overlay.hidden=false;
    document.body.classList.add("k2id-lock-scroll");
    launcher.setAttribute("aria-expanded","true");
    showAuth("login");
    say(redirectError.replace(/\+/g, " "), "error");
  } else if(getToken()) {
    document.body.classList.add("k2id-lock-scroll");
    (async()=>{
      const me=(await api("/auth/v1/user")).data;
      await ensureTermsAccepted(me);
    })().catch(error=>{clearToken();showAuth("login");say(error.message,"error");})
      .finally(()=>document.body.classList.remove("k2id-lock-scroll"));
  }
})();