// under the hood: what every bird's network tracks, and when it presses jump. the colors are the ones of the emergent trees' quads,
// from the color alphabet in Paul Green-Armytage, "A Colour Alphabet and the Limits of Colour Coding" (2010), figure 13
const HOOD_COLORS = [[240, 163, 255], [0, 117, 220], [153, 63, 0], [255, 204, 153], [128, 128, 128], [194, 0, 136], [255, 164, 5],
  [255, 168, 187], [255, 0, 16], [116, 10, 255], [255, 80, 5]];
const HOOD_ORANGE = [255, 164, 5];

const hood = {
  on: false,

  // off whenever the page opens
  setup() {
    let toggle = document.getElementById('hood');
    toggle.checked = false;
    toggle.onchange = () => {
      this.on = toggle.checked;
    };
  },

  // under the birds: a line from every bird to the top of the gap it's flying at
  show(birds, pipes) {
    strokeWeight(1.5);
    birds.forEach((bird, i) => {
      // the same pipe the server gives it: the first one it hasn't passed
      let pipe = bird.alive && pipes.find(({ x }) => x + 28 > bird.x);
      if (pipe) {
        stroke(...HOOD_COLORS[i % HOOD_COLORS.length]);
        line(bird.x, bird.y, pipe.x, pipe.top);
      }
    });
    noStroke();
  },

  // an arrow up from every bird whose network just pressed jump
  showJumps(birds, jumps) {
    birds.forEach((bird, i) => {
      if (bird.alive && jumps.has(i)) {
        this.arrow(bird.x, bird.y - 10, bird.x, bird.y - 27, HOOD_ORANGE);
      }
    });
  },

  arrow(x, y, toX, toY, color) {
    let along = Math.atan2(toY - y, toX - x);
    for (let [ink, thick] of [[[0, 0, 0], 4], [color, 2]]) {
      stroke(...ink);
      strokeWeight(thick);
      line(x, y, toX, toY);
      for (let side of [-2.5, 2.5]) {
        line(toX, toY, toX + 5 * Math.cos(along + side), toY + 5 * Math.sin(along + side));
      }
    }
    noStroke();
  }
};
