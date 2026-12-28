// Painting where the points go. The paint is a small see-through picture: every pixel is painted or not
class Region {
    constructor(size) {
        this.size = size;                       // the picture's size in the tree's units
        this.cells = size / 2;                  // painted at half that
        this.canvas = document.createElement('canvas');
        this.canvas.width = this.canvas.height = this.cells;
        this.ctx = this.canvas.getContext('2d', {willReadFrequently: true});
        this.ctx.fillStyle = this.ctx.strokeStyle = 'rgb(57, 255, 20)';
        this.ctx.lineCap = 'round';
        this.painted = [];                      // the number of every painted pixel
        this.on = new Uint8Array(this.cells * this.cells);
    }

    // One piece of a brush stroke
    stroke(from, to, brush, erase) {
        let c = this.ctx, k = this.cells / this.size;
        c.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
        c.lineWidth = brush * k;
        c.beginPath();
        c.arc(to.x * k, to.y * k, brush * k / 2, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.moveTo(from.x * k, from.y * k);
        c.lineTo(to.x * k, to.y * k);
        c.stroke();
    }

    clear() {
        this.ctx.clearRect(0, 0, this.cells, this.cells);
        this.read();
    }

    // Look at the paint again after it changed
    read() {
        let data = this.ctx.getImageData(0, 0, this.cells, this.cells).data;
        this.painted = [];
        for (let i = 0; i < this.on.length; i++) {
            this.on[i] = data[i * 4 + 3] > 127 ? 1 : 0;
            if (this.on[i]) this.painted.push(i);
        }
    }

    get empty() { return this.painted.length === 0; }

    // A random spot in the paint. Spots are tried all over the picture until one is painted, so the ones already
    // there stay where they are while more gets painted. For a small dab that takes too long, so pick a pixel instead
    place() {
        if (this.painted.length > this.on.length / 100) {
            while (true) {
                let x = random(this.size), y = random(this.size), luck = random();
                if (this.has(x, y) && luck < this.patch(x, y)) return createVector(x, y);
            }
        }
        let step = this.size / this.cells;
        while (true) {
            let i = this.painted[Math.floor(random(this.painted.length))];
            let x = (i % this.cells + random()) * step, y = (Math.floor(i / this.cells) + random()) * step;
            if (random() < this.patch(x, y)) return createVector(x, y);
        }
    }

    // Patches and gaps, as in the crown. The gaps are smaller here and keep a few points,
    // so the painted shape still shows and branches can cross
    patch(x, y) { return Attractor.patch(x, y, 20, .06); }

    has(x, y) {
        let k = this.cells / this.size;
        return this.on[Math.floor(y * k) * this.cells + Math.floor(x * k)] === 1;
    }

    // The middle of the paint, or the painted spot nearest to it if the middle itself isn't painted (a ring, two blobs)
    center() {
        let n = this.cells, sx = 0, sy = 0, step = this.size / n;
        for (let i of this.painted) { sx += i % n; sy += Math.floor(i / n); }
        sx /= this.painted.length; sy /= this.painted.length;
        let best = Infinity, at = [sx, sy];
        for (let i of this.painted) {
            let d = (i % n - sx) ** 2 + (Math.floor(i / n) - sy) ** 2;
            if (d < best) { best = d; at = [i % n, Math.floor(i / n)]; }
        }
        return createVector((at[0] + .5) * step, (at[1] + .5) * step);
    }
}
