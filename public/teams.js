(function () {
  'use strict';
  const storeKey = 'sideout.teams.v1';
  const normal = name => name.trim().toLowerCase();
  const countLabel = count => count + (count === 1 ? ' player' : ' players');
  const managed = () => JSON.parse(localStorage.getItem(storeKey) || '[]');
  let selected = null;

  function saved() {
    const teams = new Map();
    for (const team of [...managed(), ...games.flatMap(match => match.teams)]) {
      const name = normal(team.name);
      if (!teams.has(name)) teams.set(name, team);
    }
    return [...teams.values()];
  }

  function action(label, name, attrs = '') {
    return `<button type="button" data-team="${name}" ${attrs}>${esc(label)}</button>`;
  }

  function open() {
    if (view) return;
    page = 'teams';
    selected = null;
    const mine = managed();
    const recent = saved().slice(mine.length);
    const row = (team, i, recent) => `<button type="button" class="match-row" data-team="${recent ? 'recent' : 'show'}" data-value="${esc(recent ? i : team.id)}"><span><b>${esc(team.name)}</b><small>${countLabel(team.players.length)}</small></span><span aria-hidden="true">&rsaquo;</span></button>`;
    root.innerHTML = `<div class="page-head"><span class="kicker">ON THIS DEVICE</span><h1>My teams</h1></div>
      <div class="home-actions">${action('Create team', 'new', 'class="primary"')}</div>
      ${mine.length ? mine.map((t, i) => row(t, i, false)).join('') : '<p class="empty">Save a team once and use its lineup whenever you start a match.</p>'}
      ${recent.length ? '<section class="home-section"><h2>From recent matches</h2>' + recent.map((t, i) => row(t, i, true)).join('') + '</section>' : ''}`;
    scrollTo(0, 0);
  }

  function detail(team) {
    selected = team;
    root.innerHTML = `<div class="row">${action('All teams', 'list', 'class="text-link"')}</div>
      <div class="page-head"><span class="kicker">TEAM</span><h1>${esc(team.name)}</h1><p>${countLabel(team.players.length)}</p></div>
      <div class="home-actions">${action('Start a match', 'score', 'class="primary"')}${action(team.id ? 'Edit team' : 'Save team', 'edit')}${team.id ? action('Delete', 'delete') : ''}</div>
      <section class="card"><h2>Team roster</h2>${team.players.length ? '<ol>' + team.players.map(p => '<li>' + esc(p) + '</li>').join('') + '</ol>' : '<p>Add players when you are ready to score.</p>'}</section>`;
    scrollTo(0, 0);
  }

  function playerField(name = '', id = '') {
    return `<div class="team-player-field"><label>Player name<input name="player" maxlength="65" value="${esc(name)}" data-id="${esc(id || '')}" data-original="${esc(name)}"></label>${action('Remove', 'remove-player', 'class="text-link" aria-label="Remove this player"')}</div>`;
  }

  function edit(team) {
    selected = team;
    root.innerHTML = `<div class="row">${action('All teams', 'list', 'class="text-link"')}</div>
      <form id="team-editor" class="card"><h1>${team.id ? 'Edit team' : 'Create team'}</h1>
      <label>Team name<input name="name" maxlength="45" required placeholder="e.g. Bengaluru Spikers" value="${esc(team.name)}"></label>
      <h2>Players</h2><button type="button" data-pick-account="team">Find player</button><p class="sub">Add up to 12 players in serving order. You can finish this later.</p>
      <div id="team-players">${team.players.map((p, i) => playerField(p, team.playerIds?.[i])).join('')}</div>
      <div class="row">${action('Add player', 'add-player', team.players.length >= 12 ? 'disabled' : '')}</div>
      <p class="form-error" role="alert" hidden></p><button class="primary wide">Save team</button></form>`;
    scrollTo(0, 0);
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-team]');
    if (!button || page !== 'teams' || view) return;
    switch (button.dataset.team) {
      case 'list': open(); break;
      case 'new': {
        const me = window.SideoutRosterIdentity?.();
        edit({ name: '', players: me ? [me.name] : [], playerIds: me ? [me.id] : [] });
        break;
      }
      case 'show': {
        const team = managed().find(t => t.id === button.dataset.value);
        if (team) detail(team); else open();
        break;
      }
      case 'recent': {
        const team = saved().slice(managed().length)[Number(button.dataset.value)];
        if (team) detail({...team, id: null}); else open();
        break;
      }
      case 'edit': edit(selected); break;
      case 'delete': if(confirm('Delete this saved team?')){localStorage.setItem(storeKey,JSON.stringify(managed().filter(t=>t.id!==selected.id)));open();} break;
      case 'score': window.SideoutStartWithTeam(selected); break;
      case 'add-player': {
        const rows = document.querySelector('#team-players');
        if (rows.children.length >= 12) return;
        rows.insertAdjacentHTML('beforeend', playerField());
        rows.lastElementChild.querySelector('input').focus();
        button.disabled = rows.children.length >= 12;
        break;
      }
      case 'remove-player':
        button.closest('.team-player-field').remove();
        document.querySelector('[data-team="add-player"]').disabled = false;
        break;
    }
  });

  document.addEventListener('submit', event => {
    const form = event.target;
    if (form.id !== 'team-editor' || view) return;
    event.preventDefault();
    const error = message => {
      const slot = form.querySelector('[role="alert"]');
      slot.hidden = false;
      slot.textContent = message;
    };
    const name = form.elements.namedItem('name').value.trim();
    if (!name) return error('Enter your team name.');
    const all = managed();
    if (all.some(t => t.id !== selected.id && normal(t.name) === normal(name))) {
      return error('A saved team already uses this name.');
    }
    const fields = Array.from(form.querySelectorAll('[name="player"]')).filter(f => f.value.trim());
    const team = {
      id: selected.id || token(), name, players: fields.map(f => f.value.trim()),
      playerIds: fields.map(f => f.dataset.original === f.value.trim() ? f.dataset.id || null : null)
    };
    const ids=team.playerIds.filter(Boolean);
    if(new Set(ids).size!==ids.length)return error('A registered player can only appear once.');
    const i = all.findIndex(t => t.id === team.id);
    if (i < 0) all.unshift(team); else all[i] = team;
    try { localStorage.setItem(storeKey, JSON.stringify(all)); }
    catch { return error('Could not save the team. Check your device storage.'); }
    detail(team);
    notice('Team saved.');
  });
  window.SideoutTeams = { open, saved };
})();
