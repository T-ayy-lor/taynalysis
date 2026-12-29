// starts the race over for everybody watching. two clicks, so it can't happen by accident
{
  const button = document.getElementById('restart');
  let timer;

  const say = (words, sure = false) => {
    clearTimeout(timer);
    button.textContent = words;
    button.classList.toggle('sure', sure);
    if (words !== 'restart') {
      timer = setTimeout(() => say('restart'), 5000);
    }
  };

  button.onclick = async () => {
    if (!button.classList.contains('sure')) {
      return say('sure? it starts over for everyone', true);
    }
    button.disabled = true;
    try {
      let answer = await fetch('/api/flappy', { method: 'PUT' });
      say(answer.ok ? 'restarted' : "couldn't restart");
    } catch (e) {
      say("couldn't reach the server");
    }
    button.disabled = false;
  };
}
