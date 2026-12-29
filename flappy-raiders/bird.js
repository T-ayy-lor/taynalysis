class Bird {
    constructor(team) {
        // everyone has their own place in the flock, the race says where
        this.x = 0;
        this.y = height/2;
        this.alive = true;

        // whose bird it is, as a place in RAIDERS
        this.team = team;
    }

    show() {
        noStroke();
        fill(RAIDERS[this.team].color);
        ellipse(this.x, this.y, 16, 16);
    }
}
