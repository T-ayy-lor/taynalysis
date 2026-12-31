// a new version of the page reaches everybody who has it open: once a minute it looks whether one of its files changed, and reloads
{
  const files = [location.pathname, ...[...document.querySelectorAll('script[src], link[rel=stylesheet]')]
    .map(e => e.src || e.href).filter(url => new URL(url).origin === location.origin)];
  let known;

  const look = async () => {
    try {
      let marks = await Promise.all(files.map(async file => {
        let answer = await fetch(file, { method: 'HEAD', cache: 'no-store' });
        if (!answer.ok) {
          throw 0;
        }
        return answer.headers.get('ETag') || answer.headers.get('Last-Modified');
      }));
      if (known && String(marks) !== known) {
        location.reload();
      }
      known = String(marks);
    } catch (e) {
      // offline or a restart: the next look is a minute away
    }
  };

  look();
  setInterval(look, 60000);
}
