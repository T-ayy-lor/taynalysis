class Tree {
    constructor() {
        this.attractorCount = pointCount;
        this.branches = [];
        this.qt = null;
        this.iterationCount = 0;
        this.points = [];       // every attractor, reached or not (for "show points")
        this.finished = false;
        this.idleSteps = 0;     // steps since a branch last reached an attractor

        // Create QuadTree
        let boundary = new AABB(0, 0, width, height);
        this.qt = new QuadTree(boundary, 4);

        // Generate attractors & insert into QuadTree
        if (!region) Attractor.newCrown();
        for (let i = 0; i < this.attractorCount; i++) {
            var attractor = new Attractor();
            this.points.push(attractor);
            this.qt.insert(attractor);
        }

        // Create the root branch: at the bottom, or in the middle of the attractors
        let position = createVector(width / 2, fromCenter ? height / 2 : height);
        if (fromCenter && region) position = region.center();
        let direction = createVector(0, -1);
        let root = new Branch(null, position, direction);
        this.branches.push(root);

        // Extend initial branches upwards until one comes within attraction distance of an attractor
        // A painted region can be off to a side, where straight up would miss it. Then the trunk leans toward it
        let aim = region ? this.missed(position) : null;
        var current = root;
        var found = false;
        while (!found && current.position.y > 0) {
            // Query the QuadTree for attractors within attractionDistance
            var range = new AABB(current.position.x - attractionDistance, current.position.y - attractionDistance, attractionDistance * 2, attractionDistance * 2);
            let nearbyAttractors = this.qt.query(range);

            // Check if any attractors are within attractionDistance
            for (let attractor of nearbyAttractors) {
                let d = p5.Vector.dist(current.position, attractor.position);
                if (d < attractionDistance) {
                    found = true;
                    break;
                }
            }

            // If no attractors are within attractionDistance, extend upwards
            if (!found) {
                if (aim) this.lean(current, aim);
                var branch = current.next();
                branch.thicken();
                current = branch;
                this.branches.push(current);
            }
        }
    }

    // The attractor nearest to the trunk's start, if going straight up from there wouldn't come within reach of any
    missed(start) {
        let nearest = null, least = Infinity;
        for (let a of this.points) {
            if (a.position.y <= start.y && Math.abs(a.position.x - start.x) < attractionDistance * .9) return null;
            let d = p5.Vector.dist(a.position, start);
            if (d < least) { least = d; nearest = a; }
        }
        return nearest;
    }

    // Bend from straight up toward the attractor, a little more with every branch
    lean(branch, attractor) {
        let toward = p5.Vector.sub(attractor.position, branch.position).normalize();
        let bend = Math.min(1, this.branches.length * branchLength / 300);
        branch.direction = createVector(0, -1).mult(1 - bend).add(toward.mult(bend)).normalize();
    }

    grow() {
        // Get all live attractors and reset from prior iteration
        let allAttractors = this.qt.getAllAttractors();
        for (let attractor of allAttractors) {
            attractor.closestBranch = null;
            attractor.minDistance = Infinity;
        }

        // Associate attractors with their closest branch
        for (let i = 0; i < this.branches.length; i++) {
            var branch = this.branches[i];
            var range = new AABB(branch.position.x - attractionDistance, branch.position.y - attractionDistance, attractionDistance * 2, attractionDistance * 2);
            var nearbyAttractors = this.qt.query(range);

            // console.log(`Branch at ${branch.position}: Found ${nearbyAttractors.length} attractors.`);

            for (let attractor of nearbyAttractors) {
                let distance = p5.Vector.dist(attractor.position, branch.position);

                if (distance < attractor.minDistance) {
                    attractor.minDistance = distance;
                    attractor.closestBranch = branch;
                }
            }
        }

        let branchAttractorsMap = new Map();
        for (let attractor of allAttractors) {
            if (attractor.closestBranch !== null) {
                // Get each closestBranch
                let branch = attractor.closestBranch;

                // If closestBranch isn't in Map, add it
                if (!branchAttractorsMap.has(branch)) {
                    branchAttractorsMap.set(branch, []);
                }

                // Associate attractors with their closest branch
                branchAttractorsMap.get(branch).push(attractor);
            }
        }

        // Calculate branch directions
        let newBranches = [];
        for (let [branch, attractors] of branchAttractorsMap) {


            let directionSum = createVector(0, 0);
            let count = attractors.length;

            for (let attractor of attractors) {
                let direction = p5.Vector.sub(attractor.position, branch.position);
                directionSum.add(direction);
            }

            if (count > 0) {
                directionSum.div(count);

                // Handle equidistant points
                directionSum.add(p5.Vector.fromAngle(random(TWO_PI)).setMag(0.5));

                directionSum.normalize();
                branch.direction = directionSum;

                let newBranch = branch.next();
                newBranch.thicken();
                newBranches.push(newBranch);
                branch.reset();
            }
        }

        // Grow new branches
        this.branches.push(...newBranches);

        // Remove attractors within killDistance
        this.idleSteps++;
        for (let newBranch of newBranches) {
            var range = new AABB(newBranch.position.x - killDistance, newBranch.position.y - killDistance, killDistance * 2, killDistance * 2);
            let nearbyAttractors = this.qt.query(range);

            for (let attractor of nearbyAttractors) {
                let distance = p5.Vector.dist(attractor.position, newBranch.position);
                if (distance <= killDistance + 1) {
                    this.qt.remove(attractor);
                    attractor.reached = true;
                    this.idleSteps = 0;
                }
            }
        }



        // Done when no new branches form, or when branches keep circling points without ever reaching one
        if (newBranches.length === 0 || this.idleSteps > 2 * attractionDistance / branchLength + 30) {
            this.finished = true;
        }
    }

    show() {
        let px = width / shown; // one pixel on the screen, at whatever size the picture is shown
        let thickest = Math.max(1, this.branches[0].thickness); // the root

        let trunk = constrain(shown / 75, 4.5, 8); // the root's width in screen pixels; the tips are 1

        // Branches of about the same width are drawn as one stroke: drawn one by one, their overlapping ends look like beads
        let widths = new Map();
        for (let branch of this.branches) {
            if (branch.parent != null) {
                let sw = Math.round(map(branch.thickness, 0, thickest, 1, trunk) * 5) / 5;
                if (!widths.has(sw)) widths.set(sw, []);
                widths.get(sw).push(branch);
            }
        }
        // Thin ones first. They are fainter too, as in Jason Webb's code: full white from halfway up to the trunk's width
        for (let sw of [...widths.keys()].sort((a, b) => a - b)) {
            stroke(Math.min(255, map(sw, 1, (1 + trunk) / 2, 125, 255)));
            strokeWeight(sw * px);
            drawingContext.beginPath();
            for (let branch of widths.get(sw)) {
                // A line from this branch's position to its parent's position
                drawingContext.moveTo(branch.position.x, branch.position.y);
                drawingContext.lineTo(branch.parent.position.x, branch.parent.position.y);
            }
            drawingContext.stroke();
        }
        if (leafy) this.showLeaves();
        blendMode(LIGHTEST);
        // this.qt.show();
        // this.qt.showAttractors();
    }

    // Small leaves along the last stretch of every twig. They open soon after the twig grows,
    // and close again where it goes on growing and becomes a branch. They're only drawn: the tree grows the same without them
    showLeaves() {
        this.paints = (this.paints || 0) + 1;
        let ctx = drawingContext;
        let chance = n => { let v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };   // the same for a leaf every time
        this.branches.forEach((branch, i) => {
            if (branch.parent == null) return;
            if (branch.born === undefined) { branch.born = this.sprouted = this.paints; branch.depth = (branch.parent.depth || 0) + 1; }
            let open = Math.min(1, (this.paints - branch.born) / 45) * constrain((12 - branch.thickness) / 5, 0, 1);
            if (open <= 0) return;

            // Left and right in turn, slanting away from the twig. The one at the tip points ahead
            let from = branch.parent.parent || branch.parent, {x, y} = branch.position;
            let angle = Math.atan2(y - from.position.y, x - from.position.x);
            if (branch.thickness === 0) angle += (chance(i) - .5) * .6;
            else angle += (branch.depth % 2 ? 1 : -1) * (.6 + .5 * chance(i));

            let length = 8 * (.7 + .6 * chance(i + .5)) * open, gray = 95 + 130 * chance(i + .25);
            let dx = Math.cos(angle) * length, dy = Math.sin(angle) * length;
            ctx.fillStyle = `rgb(${gray}, ${gray}, ${gray})`;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.quadraticCurveTo(x + dx / 2 - dy * .44, y + dy / 2 + dx * .44, x + dx, y + dy);
            ctx.quadraticCurveTo(x + dx / 2 + dy * .44, y + dy / 2 - dx * .44, x, y);
            ctx.fill();
        });
    }

    // Is a leaf still opening?
    opening() { return leafy && this.paints - this.sprouted < 45; }
}
