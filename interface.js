(() => {
  const $ = selector => document.querySelector(selector);
  const menu = $('.menu'), nav = $('#main-nav');
  function menuState(open) {
    nav.classList.toggle('open',open);
    menu.setAttribute('aria-expanded',String(open));
  }
  if(menu) {
    menu.hidden=false;
    menu.addEventListener('click',()=> menuState(!nav.classList.contains('open')));
    document.addEventListener('click',event=>{if(!menu.contains(event.target))menuState(false)});
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape' && nav.classList.contains('open')){menuState(false);menu.focus()}
    });
    document.addEventListener('focusin',event=>{
      if(!event.target.closest('.bar'))menuState(false);
    });
    const links=[...nav.querySelectorAll('a[href^="#"]')];
    const sections=links.map(link=>$(link.hash));
    function syncNav(){
      const pastTop=sections.map(el=>el.getBoundingClientRect().top <= 145);
      const end=window.scrollY+innerHeight>=document.documentElement.scrollHeight-3;
      const active=end?links.length-1:pastTop.lastIndexOf(true);
      links.forEach((link,i)=>{
        if(i===active)link.setAttribute('aria-current','location');
        else link.removeAttribute('aria-current');
      });
    }
    if(sections.length){
      syncNav();
      window.addEventListener('scroll',syncNav,{passive:true});
      window.addEventListener('resize',syncNav);
    }
  }

  // Each control copies just one command. Never read the visitor's clipboard.
  for(const line of document.querySelectorAll('.command')){
    const code=line.querySelector('code'), copy=document.createElement('button');
    copy.type='button';copy.className='copy';
    copy.setAttribute('aria-label','Copy '+code.textContent);
    copy.innerHTML='<svg class="icon" aria-hidden="true"><use href="#copy"/></svg><span role="status" hidden></span>';
    const status=copy.lastChild;
    let timer;
    copy.addEventListener('click',async()=>{
      try{
        await navigator.clipboard.writeText(code.textContent);
        status.textContent='Copied';
      }catch{
        const range=document.createRange();
        range.selectNodeContents(code);
        const selection=window.getSelection();
        selection.removeAllRanges();selection.addRange(range);
        status.textContent='Selected for copying';
      }
      clearTimeout(timer);status.hidden=false;
      timer=setTimeout(()=>{status.hidden=true},1900);
    });
    line.append(copy);
  }

  if(!$('.demo'))return;
  const parts=[...document.querySelectorAll('.steps li')];
  const choices=$('#choices'),reset=$('#reset');
  const issue='/repos/acme/demo/issues';
  const walk={
    agent:[0,'Ask for an action',
      'The agent asks kv_api to create a GitHub issue. It sends the provider, method, path and title over MCP. The request contains no token.',
      'kv_api','Request',[
        '{','  "provider": "github",','  "method": "POST",','  "path": "'+issue+'",','  "body": { "title": "Fix login" }','}'],
      ['Follow request','broker']],
    broker:[1,'Reach the local broker',
      'The editor forwards the request to the service you started with kv unlock. The vault is encrypted on disk. The running service holds unlocked key material in memory and resolves the address for GitHub.',
      'Local service','Unlocked',[
        'Vault         Project','Environment   dev','Provider      github','Host          api.github.com','','Network       Nothing sent'],
      ['Check policy','policy']],
    policy:[2,'Check the route',
      'A new vault denies API calls until you allow routes. GitHub’s starter rules match this POST and require a permit. The broker can now look up the key and prepare a preview. No issue has been created.',
      'HTTP policy','Permit required',[
        'POST  '+issue,'','Origin         https://api.github.com','Caller headers None','Query          None','Rule           starter-writes'],
      ['Review write','approval'],['Test a blocked route','blocked']],
    blocked:[2,'No matching rule',
      'Try a different call under the same rules. GET /user/repos isn’t one of GitHub’s two starter reads. The policy stops this request before the broker looks up the token. A one-call permit can’t override a missing rule.',
      'HTTP policy','Denied',[
        'GET  /user/repos','','Allowed reads','  GET  /user','  GET  /rate_limit','','Network       Nothing sent'],
      ['Back to the write','policy']],
    approval:[3,'Review the exact write',
      'On Linux, kv checks that input and output share your foreground terminal. Enter your passphrase there, review the checked URL and body, then sign or deny. This write also requires 2FA if enabled.',
      'Owner review','Waiting',[
        'POST  https://api.github.com'+issue,'','{"title": "Fix login"}','','Scope         One call','Network       Nothing sent'],
      ['Approve once','permit'],['Deny','denied']],
    denied:[3,'The call stops here',
      'You declined this request. The broker sends nothing to GitHub, and the agent cannot use the refused permit. A different request would need to pass the checks again.',
      'Owner review','Refused',['POST  '+issue,'','Decision      Denied','Issue         Not created','Network       Nothing sent'],
      ['Restart','agent']],
    permit:[3,'The permit is ready',
      'Signing authorizes one matching attempt. The agent must retry the unchanged call with its permit ID. A changed body, an expired permit or a second use will be refused.',
      'kv_api','Approved',[
        'POST  '+issue,'','Body          Unchanged','permit_id     Supplied on retry','Scope         One attempt','Network       Nothing sent'],
      ['Retry with permit','response'],['Change the body','changed']],
    changed:[3,'The permit no longer matches',
      'The title changed after you approved the call. The broker refuses that altered request. The original, unchanged request can still use the permit until it expires.',
      'kv_api','Refused',['Approved  { "title": "Fix login" }','Retried   { "title": "Reset login" }','','Body match    Failed','Network       Nothing sent'],
      ['Retry original request','response'],['Restart','agent']],
    response:[4,'Return the filtered result',
      'The broker rechecks and spends the permit, then sends the request with the GitHub token. The agent gets the response body with known credential forms filtered out. Other sensitive data can remain.',
      'Example response excerpt','Permit spent',[
        '{','  "number": 42,','  "title": "Fix login",','  "state": "open"','}'],
      ['Run again','agent']]
  };
  function show(key,fromControl=true){
    const [index,title,summary,packet,signal,lines,...options]=walk[key];
    $('.demo').dataset.stage=String(index);
    parts.forEach((step,i)=>{
      if(i===index)step.setAttribute('aria-current','step');
      else step.removeAttribute('aria-current');
      step.classList.toggle('passed',i<index);
    });
    $('#step-count').textContent='Step '+(index+1)+' of '+parts.length;
    $('#stage-title').textContent=title;
    $('#stage-body').textContent=summary;
    $('#packet').textContent=packet;
    $('#signal').textContent=signal;
    $('#signal').dataset.state=key;
    const payload=$('#payload');
    payload.replaceChildren();
    // Tokenize our fixed sample data for display, using only text nodes for values.
    const tokens=lines.join('\n').split(/("[^"]*"|\b(?:POST|GET|42)\b)/g);
    tokens.forEach((part,i)=>{
      if(i%2===0){payload.append(part);return}
      const token=document.createElement(tokens[i+1].startsWith(':')||/^(POST|GET)$/.test(part)?'b':'i');
      token.textContent=part;payload.append(token);
    });
    choices.replaceChildren();
    options.forEach(([name,next],n)=>{
      const button=document.createElement('button');
      button.type='button';button.className=n?'btn':'btn primary';button.textContent=name;
      button.addEventListener('click',()=>show(next));
      choices.append(button);
    });
    choices.hidden=false;reset.hidden=key==='agent';
    if(fromControl)choices.firstChild.focus({preventScroll:true});
  }
  show('agent',false);
  reset.addEventListener('click',()=>show('agent'));
})();
