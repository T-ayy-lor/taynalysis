// the admin can start a simulation between races, for everybody to watch. it never counts for the tables, and the server stops it 30
// minutes before a race. only there in a browser signed in as admin (the same key as the boss pages); the server checks the key too
{
  const button = document.getElementById('simulate');
  let note = '';
  let busy = false;

  const key = () => {
    try {
      return localStorage.getItem('tay-editor-key') || '';
    } catch (e) {
      return '';
    }
  };

  // is there a simulation, a race or a countdown?
  const now = () => {
    if (live.rest) {
      return live.left() > 30 * 60 ? 'countdown' : 'soon';
    }
    let newest = live.states[Math.max(...Object.keys(live.states))];
    return newest && newest.simulation ? 'simulation' : 'race';
  };

  const show = () => {
    let what = now();
    live.eager = !!key();
    document.getElementById('admin').hidden = !key() || what === 'race';
    button.disabled = busy || what === 'soon';
    button.textContent = note || (what === 'simulation' ? 'stop the simulation' : what === 'soon' ? 'no simulations 30 minutes before a race' : 'start a simulation');
  };

  button.onclick = async () => {
    let on = now() !== 'simulation';
    busy = true;
    note = on ? 'starting' : 'stopping';
    show();
    try {
      let answer = await fetch('/api/flappy', { method: 'PUT', headers: { Authorization: 'Bearer ' + key() }, body: JSON.stringify({ on }) });
      if (answer.status === 401) {
        note = 'admin key not accepted';
      } else if (!answer.ok) {
        note = "that didn't work";
      }
    } catch (e) {
      note = "couldn't reach the server";
    }
    // until the page has heard about it
    setTimeout(() => {
      busy = false;
      note = '';
      show();
    }, 2500);
    show();
  };

  setInterval(show, 500);
}
