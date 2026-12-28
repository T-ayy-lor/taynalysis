class Attractor {
    constructor() {
        this.position = region ? region.place() : Attractor.inCrown();
        this.closestBranch = null;
        this.minDistance = Infinity;
    }

    // Every tree gets a crown of its own: a circle, a little wider or taller, with a wavy edge
    static newCrown() {
        Attractor.wide = random(.86, 1.04) * width / 2.5;
        Attractor.tall = random(.86, 1.02) * width / 2.5;
    }

    // A random spot in the crown. Points gather in patches with open gaps between them, like foliage
    static inCrown() {
        while (true) {
            let x = random(width), y = random(height - 25);
            let u = (x - width / 2) / Attractor.wide, v = (height / 2 + 35 - y) / Attractor.tall;   // from the middle of the crown
            let a = Math.atan2(v, u), edge = .8 + .42 * noise(Math.cos(a) * 1.6 + 9, Math.sin(a) * 1.6 + 9);
            if (v < 0) v *= 1.1;   // flatter below
            if (Math.hypot(u, v) < edge && random() < Attractor.patch(x, y, 28, 0)) return createVector(x, y);
        }
    }

    // How likely a point is to stay here: 1 inside a patch, down to least in a gap. Perlin noise says which is which
    static patch(x, y, size, least) {
        return constrain(map(noise(x / size, y / size), .38, .6, least, 1), least, 1);
    }

    // How wide a point is drawn: 5.5 pixels on the screen, a little less on phones
    size() {
        return constrain(shown / 80, 4.5, 5.5) * width / shown;
    }

    // The black ring around it. Drawn for every point first, so a ring never covers a neighbor
    showRing() {
        noStroke();
        fill(0);
        let d = this.size() + 3 * width / shown;
        ellipse(this.position.x, this.position.y, d, d);
    }

    show() {
        noStroke();
        fill(57, 255, 20);
        ellipse(this.position.x, this.position.y, this.size(), this.size());
    }
}