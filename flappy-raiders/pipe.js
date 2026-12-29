class Pipe {
    constructor(x, top) {
        // the gaps height between the pipes
        this.spacing = 100;

        // the gap
        this.top = top;
        this.bottom = this.top + this.spacing;

        this.x = x;

        // the width of the pipe
        this.w = 20;
    }

    show() {
        // draw pipe
        fill('#a19ba0');
        noStroke();
        rect(this.x, 0, this.w, this.top);
        rect(this.x, this.bottom, this.w, height - this.bottom);
    }
}
