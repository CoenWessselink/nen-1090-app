// Shared outline icons. CSS masks preserve translated text and accessible names.
(()=>{
  const paths={
    plus:'M5 12h14M12 5v14',
    task:'M3 5h16M3 12h8M3 19h12M18 9v8m-4-4h8',
    print:'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11h1',
    history:'M3 5v6h6M3 11a9 9 0 1 1 2 7M12 7v5l3 2',
    export:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    calendar:'M4 5h16v16H4zM8 3v4m8-4v4M4 10h16M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1',
    invite:'M12 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 21v-2a6 5 0 0 1 12 0v2M16 5a4 4 0 0 1 0 7m1 3q5 0 5 6',
    settings:'M10 2h4l1 3 3 1 2-1 2 4-2 2v3l2 2-2 3-3-1-2 1-1 3h-4l-1-3-2-1-3 1-2-3 2-2v-3L2 9l2-4 2 1 3-1zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
    save:'M3 3h14l4 4v14H3zM7 3v6h9V3M7 21v-8h10v8',
    edit:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
    delete:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
    duplicate:'M8 8h13v13H8zM4 16H3V3h13v1',
    up:'M12 20V4m-7 7 7-7 7 7',down:'M12 4v16m-7-7 7 7 7-7',
    indent:'M3 5h18M3 19h18M3 12h9m-4-4 4 4-4 4m8-6h5m-5 4h5',
    outdent:'M3 5h18M3 19h18M3 12h9M7 8l-4 4 4 4m9-6h5m-5 4h5',
    search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
    filter:'M3 4h18l-7 8v7l-4 2v-9z',
    star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z'
  };
  const labels=[
    ['task',/^(taak|task|aufgabe|nieuwe taak|new task|neue aufgabe)$/],
    ['plus',/^((?:middel|materiaal|las|project|persoon|medewerker|locatie|regel|reservering|taak) toevoegen|add (?:asset|project|weld|material|task|employee|reservation)|(?:schweißnaht|projekt|gerät|material|aufgabe) hinzufügen|nieuwe registratie|new record|neuer eintrag|nieuw project|new project|neues projekt|fase|phase|toevoegen|add|hinzufügen|nieuwe regel|new row|neue zeile)$/],
    ['print',/^(afdrukken . opslaan als pdf|print . save as pdf|drucken . als pdf speichern|afdrukken|print|drucken|afdrukvoorbeeld|print preview|druckvorschau)$/],
    ['history',/^(revisies?|revisions?|revisionen|geschiedenis|history|verlauf)$/],
    ['export',/^(exporteren|export|exportieren|downloaden|download|herunterladen|excel|pdf)$/],
    ['calendar',/^(kalender|calendar|vandaag|today|heute)$/],
    ['invite',/^(mensen uitnodigen|uitnodigen|invite people|invite|einladen|personen einladen|delen|share|teilen)$/],
    ['settings',/^(instellingen|settings|einstellungen|beheer|management|verwaltung)$/],
    ['save',/^(opslaan|save|speichern|wijzigingen opslaan|save changes|änderungen speichern)$/],
    ['edit',/^(bewerken|wijzigen|edit|bearbeiten)$/],
    ['delete',/^(verwijderen|delete|remove|löschen)$/],
    ['duplicate',/^(dupliceren|duplicate|duplizieren|kopiëren|copy|kopieren)$/],
    ['search',/^(zoeken|search|suchen)$/],
    ['filter',/^(filters?|filters wissen|clear filters|filter löschen)$/]
  ];
  const css=Object.entries(paths).map(([name,d])=>{
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="'+d+'" stroke="black" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';
    return '[data-cws-outline="'+name+'"]{--r03-mask:url("data:image/svg+xml,'+encodeURIComponent(svg)+'")}';
  }).join('')+`
    @media screen {
    button[data-cws-tip] svg{width:16px;height:16px;flex-shrink:0}
    [data-cws-outline]::before{content:"";display:inline-block;flex:0 0 16px;width:16px;height:16px;vertical-align:-3px;background:currentColor;mask:var(--r03-mask) center/contain no-repeat;margin-inline-end:4px;pointer-events:none}
    [data-cws-outline=save]:not(:disabled){background:#176be8!important;color:white!important;border-color:#176be8!important}
    [data-cws-outline=save]:not(:disabled):hover{background:#1255ae!important}
    td [data-cws-outline]::before{width:14px;height:14px}
    }
    @media screen and (pointer:coarse),screen and (max-width:760px){button[data-cws-outline]{min-height:44px}}
  `;
  const saveLabel=/^(?:save progress|zwischenspeichern|opslaan en sluiten|save and close|speichern und schließen|(?:project|wijzigingen|instellingen|gegevens|concept|tussentijds|las|inspectie|afwijking|samenstelling|controle|sjabloon|bedrijf|locatie) opslaan|opslaan|save(?: changes| project| settings| data| draft| weld| inspection| defect| assembly| check| template| company| location)?|(?:änderungen |projekt |einstellungen |daten |entwurf |naht |schweißnaht |prüfung |inspektion |vorlage |firma |standort )?speichern)$/i;
  const selector='button,a.btn,a.button,[role=button]';
  const visible=b=>b?.getClientRects().length&&getComputedStyle(b).visibility==='visible'&&!b.closest('[hidden],[inert],[aria-hidden=true]');
  const label=b=>b.textContent.trim().replace(/\s+/g,' ');
  const style=document.createElement('style');style.textContent=css;document.head.append(style);
  function paint(b){
    const text=label(b),name=text||b.getAttribute('aria-label')||b.title||'';
    const icon=saveLabel.test(text)?'save':labels.find(([,re])=>re.test(name.replace(/^[+＋]\s*/,'').toLowerCase()))?.[0];
    if(!icon){delete b.dataset.cwsOutline;if(b.dataset.cwsTip){b.removeAttribute("title");delete b.dataset.cwsTip;}return;}
    if(!b.title||b.dataset.cwsTip==='1'){
      b.title=name+(icon==='save'?' (Ctrl+S)':'');b.dataset.cwsTip='1';
    }
    if(!b.querySelector('svg,img,i,[class*="icon"]')&&!/^[+＋]/.test(text))b.dataset.cwsOutline=icon;
    else delete b.dataset.cwsOutline;
  }
  function scan(n){
    if(n.nodeType!==1)return;
    if(n.matches(selector))paint(n);
    n.querySelectorAll(selector).forEach(paint);
  }
  scan(document.body);
  new MutationObserver(records=>{
    for(const m of records){
      const b=m.target.parentElement?.closest(selector)||m.target.closest?.(selector);
      if(b)paint(b);
      m.addedNodes.forEach(scan);
    }
  }).observe(document.body,{subtree:true,childList:true,characterData:true});
  // Delegate only to the active editor's normal save action.
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||e.isComposing||e.altKey||e.shiftKey||!(e.ctrlKey||e.metaKey)||e.key.toLowerCase()!=='s')return;
    if(e.target.closest('[data-act=save],.pb-grid,[data-planboard-grid]'))return;
    e.preventDefault();
    if(e.repeat||e.target.matches('input[type=password]'))return;
    const modal=[...document.querySelectorAll('dialog[open],[role=dialog],[aria-modal=true]')].filter(visible).at(-1);
    const form=e.target.closest('form');
    const scope=(form&&(!modal||modal.contains(form)))?form:modal||document;
    const buttons=[...scope.querySelectorAll('button')].filter(b=>visible(b)&&saveLabel.test(label(b))&&!b.closest('[data-action=delete],[data-action=approve],[data-action=send]'));
    if(buttons.length===1&&!buttons[0].matches(':disabled,[aria-disabled=true],[aria-busy=true]'))buttons[0].click();
  });
})();