// A small GIF writer. Each frame holds only what changed since the one before, with its own colors (up to 255)
class GifWriter {
    constructor(width, height) {
        this.width = width;
        this.height = height;
        this.bytes = new Uint8Array(1 << 20);
        this.length = 0;
        this.last = null;                                   // the frame before, one number per pixel
        this.children = new Uint16Array(4096 * 256);        // for the compression: which code follows which
        this.text('GIF89a');
        this.short(width); this.short(height);
        this.put(0x70, 0, 0);                               // no shared colors: every frame brings its own
        this.put(0x21, 0xff, 11); this.text('NETSCAPE2.0'); this.put(3, 1, 0, 0, 0); // repeat forever
    }

    put(...values) { for (let v of values) this.byte(v); }
    byte(v) {
        if (this.length === this.bytes.length) {
            let bigger = new Uint8Array(this.length * 2);
            bigger.set(this.bytes);
            this.bytes = bigger;
        }
        this.bytes[this.length++] = v;
    }
    short(v) { this.put(v & 255, v >> 8); }
    text(s) { for (let c of s) this.byte(c.charCodeAt(0)); }

    // Add a frame. rgba: its pixels, delay: how long it shows, in hundredths of a second
    add(rgba, delay) {
        let now = new Uint32Array(rgba.buffer.slice(0)), before = this.last, w = this.width, h = this.height;
        this.last = now;

        // The smallest box around everything that changed
        let left = w, right = -1, top = h, bottom = -1;
        for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (!before || now[i] !== before[i]) {
            if (x < left) left = x;
            if (x > right) right = x;
            if (y < top) top = y;
            bottom = y;
        }
        if (right < 0) left = right = top = bottom = 0;     // nothing did
        let bw = right - left + 1, bh = bottom - top + 1;

        // Count the colors in it, very close ones together
        let bins = new Map(), key = c => (c & 0xf8) << 8 | (c >> 5 & 0x7e0) | (c >> 19 & 0x1f);
        for (let y = top; y <= bottom; y++) for (let i = y * w + left, end = i + bw; i < end; i++) {
            let c = now[i];
            if (before && c === before[i]) continue;
            let k = key(c), b = bins.get(k);
            if (!b) bins.set(k, b = [0, 0, 0, 0, 0]);
            b[0]++; b[1] += c & 255; b[2] += c >> 8 & 255; b[3] += c >> 16 & 255;
        }
        // The most used ones become the frame's colors, any others take the nearest. Number 0 is "same as before"
        let all = [...bins.values()].sort((a, b) => b[0] - a[0]), colors = [[0, 0, 0]];
        for (let b of all) {
            let c = [b[1] / b[0], b[2] / b[0], b[3] / b[0]];
            if (colors.length < 256) { b[4] = colors.length; colors.push(c.map(Math.round)); continue; }
            let best = Infinity;
            for (let i = 1; i < 256; i++) {
                let d = (colors[i][0] - c[0]) ** 2 + (colors[i][1] - c[1]) ** 2 + (colors[i][2] - c[2]) ** 2;
                if (d < best) { best = d; b[4] = i; }
            }
        }
        let bits = Math.max(2, Math.ceil(Math.log2(colors.length)));
        let pixels = new Uint8Array(bw * bh), n = 0;
        for (let y = top; y <= bottom; y++) for (let i = y * w + left, end = i + bw; i < end; i++) {
            let c = now[i];
            pixels[n++] = before && c === before[i] ? 0 : bins.get(key(c))[4];
        }

        this.put(0x21, 0xf9, 4, 0x05); this.short(delay); this.put(0, 0);
        this.byte(0x2c); this.short(left); this.short(top); this.short(bw); this.short(bh); this.byte(0x80 | bits - 1);
        for (let i = 0; i < 1 << bits; i++) this.put(...(colors[i] || [0, 0, 0]));
        this.compress(pixels, bits);
    }

    // GIF's own compression (LZW), written out in blocks of up to 255 bytes
    compress(pixels, bits) {
        let clear = 1 << bits, next = clear + 2, size = bits + 1, children = this.children;
        let hold = 0, held = 0, start = this.length + 1, block = 0;
        this.put(bits, 0);
        let out = code => {
            hold |= code << held; held += size;
            while (held >= 8) { byte(hold & 255); hold >>>= 8; held -= 8; }
        };
        let byte = v => {
            if (block === 255) { this.bytes[start] = 255; start = this.length; this.byte(0); block = 0; }
            this.byte(v); block++;
        };
        children.fill(0);
        out(clear);
        let code = pixels[0];
        for (let i = 1; i < pixels.length; i++) {
            let p = pixels[i], at = code << 8 | p;
            if (children[at]) { code = children[at]; continue; }
            out(code);
            if (next < 4096) {
                if (next === 1 << size) size++;
                children[at] = next++;
            } else {
                out(clear);
                children.fill(0); next = clear + 2; size = bits + 1;
            }
            code = p;
        }
        out(code);
        if (next === 1 << size && size < 12) size++;
        out(clear + 1);
        if (held > 0) byte(hold & 255);
        this.bytes[start] = block;
        this.byte(0);
    }

    finish() {
        this.byte(0x3b);
        return new Blob([this.bytes.subarray(0, this.length)], {type: 'image/gif'});
    }
}
