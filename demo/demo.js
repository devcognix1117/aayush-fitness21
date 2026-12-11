(function(){
  var BASE = '/aayush-fitness21';
  var t, el;
  function toast(msg){
    if(!el){el=document.createElement('div');el.id='demo-toast';el.setAttribute('role','status');document.body.appendChild(el);}
    el.textContent = msg || 'Demo mode: read-only';
    el.classList.add('show'); clearTimeout(t); t=setTimeout(function(){el.classList.remove('show');},2200);
  }
  window.demoToast = toast;
  var isLogin = /\/login\/?$/.test(location.pathname);
  document.addEventListener('submit', function(e){
    e.preventDefault();
    if(isLogin){ location.href = BASE + '/admin/'; return; }
    toast('Demo mode: read-only');
  }, true);
  document.addEventListener('click', function(e){
    var a = e.target.closest && e.target.closest('a,button');
    if(!a) return;
    if(a.tagName==='A' && a.getAttribute('data-demo-missing')){ e.preventDefault(); toast('Demo mode: read-only · page not included in snapshot'); return; }
    if(a.tagName==='BUTTON'){
      var f = a.form || a.closest('form');
      if(isLogin && f){ e.preventDefault(); location.href = BASE + '/admin/'; return; }
      if(!f){ e.preventDefault(); toast('Demo mode: read-only'); }
    }
  }, true);
  var of = window.fetch;
  window.fetch = function(){ toast('Demo mode: read-only'); return Promise.resolve(new Response(JSON.stringify({demo:true,readOnly:true}),{status:200,headers:{'Content-Type':'application/json'}})); };
  var XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function(){ toast('Demo mode: read-only'); var x=this; setTimeout(function(){ try{x.abort();}catch(_){} },0); };
})();
