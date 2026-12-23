/* global THREE */

const CAMPUS_PALETTE = {
    labelBg: "#12345A",
    labelText: "#FFFFFF",
    classroom: 0xf4e6c8,
    laboratory: 0xb9ddf2,
    administration: 0xf4b183,
    library: 0xbfa5e8,
    garden: 0x83c77a,
    road: 0x8997a5,
    mainGate: 0x087e75,
    emeraldGlow: 0x10b981,
    emeraldOutline: 0x6ee7b7,
};

class GWCET3DViewer {
    constructor(container, onRoomSelect) {
        this.container = container;
        this.onRoomSelect = onRoomSelect;
        this.roomMeshes = new Map();
        this.labels = [];
        this.labelByRoomCode = new Map();
        this.selectables = [];
        this.selectedCode = null;
        this.activeFloor = 0;
        this.routeObject = null;
        this.routeMaterial = null;
        this.currentMarker = null;
        this.destinationMarker = null;
        this.sharedMarker = null;
        this.selectionGlowMesh = null;
        this.labelsVisible = true;
        this.clock = new THREE.Clock();
        this._projVec = new THREE.Vector3();
        this.init();
    }

    init() {
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0xa9c5d1);
        this.scene.fog = new THREE.FogExp2(0xa9c5d1, 0.0016);

        this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 700);
        this.camera.position.set(82, 84, 108);

        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.outputEncoding = THREE.sRGBEncoding;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 0.78;
        this.container.appendChild(this.renderer.domElement);

        this.initLabelOverlay();
        this.initSelectionGlow();

        this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.065;
        this.controls.minDistance = 28;
        this.controls.maxDistance = 240;
        this.controls.maxPolarAngle = Math.PI * 0.48;
        this.controls.target.set(0, 0, 0);

        this.scene.add(new THREE.HemisphereLight(0xeef7f9, 0x566950, 0.78));
        const sun = new THREE.DirectionalLight(0xfff1d6, 1.12);
        sun.position.set(-45, 95, 65);
        sun.castShadow = true;
        sun.shadow.mapSize.set(2048, 2048);
        sun.shadow.camera.left = -110;
        sun.shadow.camera.right = 110;
        sun.shadow.camera.top = 110;
        sun.shadow.camera.bottom = -110;
        sun.shadow.bias = -0.00025;
        this.scene.add(sun);

        const fill = new THREE.DirectionalLight(0xb9d5e5, 0.25);
        fill.position.set(65, 38, -70);
        this.scene.add(fill);

        this.raycaster = new THREE.Raycaster();
        this.pointer = new THREE.Vector2();
        this.renderer.domElement.addEventListener("pointerdown", (event) => this.pickRoom(event));
        this.renderer.domElement.addEventListener("pointermove", (event) => this.hoverRoom(event));
        this.resizeObserver = new ResizeObserver(() => this.resize());
        this.resizeObserver.observe(this.container);
        this.resize();
        this.animate();
    }

    initLabelOverlay() {
        if (!document.getElementById("gwcet-3d-label-styles")) {
            const style = document.createElement("style");
            style.id = "gwcet-3d-label-styles";
            style.textContent = `
                .gwcet-label-leaders {
                    position: absolute;
                    inset: 0;
                    width: 100%;
                    height: 100%;
                    pointer-events: none;
                    z-index: 2;
                }
                .gwcet-label-layer {
                    position: absolute;
                    inset: 0;
                    overflow: hidden;
                    pointer-events: none;
                    z-index: 3;
                }
                .gwcet-label {
                    position: absolute;
                    left: 0;
                    top: 0;
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                    padding: 4px 10px;
                    border-radius: 999px;
                    background: ${CAMPUS_PALETTE.labelBg};
                    color: ${CAMPUS_PALETTE.labelText};
                    font: 700 11px/1.2 Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
                    letter-spacing: 0.015em;
                    white-space: nowrap;
                    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.65);
                    border: 1px solid rgba(255, 255, 255, 0.22);
                    box-shadow: 0 3px 10px rgba(8, 22, 42, 0.36);
                    pointer-events: auto;
                    cursor: pointer;
                    user-select: none;
                    will-change: transform;
                    transition: background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
                }
                .gwcet-label:hover {
                    background: #1a477a;
                    border-color: rgba(255, 255, 255, 0.6);
                    z-index: 5;
                }
                .gwcet-label.selected {
                    border-color: #34d399;
                    box-shadow: 0 0 14px rgba(16, 185, 129, 0.78), 0 3px 10px rgba(8, 22, 42, 0.45);
                    z-index: 6;
                }
                .gwcet-label.marker {
                    pointer-events: none;
                    font-size: 10px;
                    padding: 3px 9px;
                    border-color: rgba(255, 255, 255, 0.32);
                }
                .gwcet-label-dot {
                    width: 7px;
                    height: 7px;
                    border-radius: 50%;
                    flex-shrink: 0;
                    box-shadow: 0 0 6px currentColor;
                }
                @media (max-width: 720px) {
                    .gwcet-label {
                        font-size: 9.5px;
                        padding: 3px 7px;
                    }
                }
            `;
            document.head.appendChild(style);
        }

        if (getComputedStyle(this.container).position === "static") {
            this.container.style.position = "relative";
        }

        const svgNS = "http://www.w3.org/2000/svg";
        this.leaderSvg = document.createElementNS(svgNS, "svg");
        this.leaderSvg.setAttribute("class", "gwcet-label-leaders");
        this.leaderSvg.setAttribute("aria-hidden", "true");

        this.labelLayer = document.createElement("div");
        this.labelLayer.className = "gwcet-label-layer";
        this.labelLayer.setAttribute("aria-hidden", "true");

        this.container.appendChild(this.leaderSvg);
        this.container.appendChild(this.labelLayer);
    }

    initSelectionGlow() {
        const material = new THREE.MeshBasicMaterial({
            color: CAMPUS_PALETTE.emeraldGlow,
            transparent: true,
            opacity: 0.28,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.BackSide,
        });
        this.selectionGlowMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
        this.selectionGlowMesh.visible = false;
        this.selectionGlowMesh.renderOrder = 3;
    }

    buildCampus(data) {
        this.data = data;
        this.pointsByCode = new Map(data.navigation_points.map((point) => [point.code, point]));
        this.siteGroup = new THREE.Group();
        this.siteGroup.name = "SITE";
        this.groundFloorGroup = new THREE.Group();
        this.groundFloorGroup.name = "GROUND_FLOOR";
        this.floorGroups = new Map();
        this.floorGroups.set(0, this.groundFloorGroup);

        data.floors.forEach((floor) => {
            if (floor.level > 0) {
                const group = new THREE.Group();
                group.name = `FLOOR_${floor.level}`;
                group.visible = false;
                this.floorGroups.set(floor.level, group);
                this.scene.add(group);
            }
        });

        this.scene.add(this.siteGroup, this.groundFloorGroup);

        this.buildSite();
        this.buildGroundSlab();
        this.buildUpperFloorDecks(data.floors);
        this.buildCorridors(data);
        data.rooms.forEach((room) => this.buildRoom(room));
        this.buildMarkers();
        this.setCurrentLocation(this.pointsByCode.get("MAIN_GATE"));
        this.setFloor(0);
    }

    makeBox(width, height, depth, color, x, y, z, options = {}) {
        const material = new THREE.MeshStandardMaterial({
            color,
            roughness: options.roughness ?? 0.72,
            metalness: options.metalness ?? 0.02,
            transparent: Boolean(options.transparent),
            opacity: options.opacity ?? 1,
        });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
        mesh.position.set(x, y, z);
        mesh.castShadow = options.castShadow !== false;
        mesh.receiveShadow = options.receiveShadow !== false;
        return mesh;
    }

    buildSite() {
        const garden = CAMPUS_PALETTE.garden;
        const road = CAMPUS_PALETTE.road;
        const gateColor = CAMPUS_PALETTE.mainGate;

        const lawn = this.makeBox(182, 0.6, 178, garden, 0, -0.5, 8, { castShadow: false, roughness: 1 });
        lawn.name = "CAMPUS_GROUND";
        this.siteGroup.add(lawn);

        // Subtle manicured lawn borders around campus core
        this.siteGroup.add(this.makeBox(112, 0.04, 92, 0x79be70, 4, -0.19, -2, { castShadow: false, roughness: 1 }));

        // Main approach avenue from Main Gate to Main Entrance plaza
        this.siteGroup.add(this.makeBox(9.4, 0.14, 32, road, 0, -0.11, 52, { castShadow: false, roughness: 0.94 }));
        this.siteGroup.add(this.makeBox(0.28, 0.02, 28, 0xcbd5df, 0, -0.02, 53, { castShadow: false }));
        [-4.9, 4.9].forEach((x) => {
            this.siteGroup.add(this.makeBox(0.35, 0.18, 30, 0xa8b5c2, x, -0.09, 53, { castShadow: false, roughness: 0.85 }));
        });

        // Main Entrance arrival plaza
        this.siteGroup.add(this.makeBox(26, 0.16, 7, road, 0, -0.09, 41.5, { castShadow: false, roughness: 0.92 }));
        this.siteGroup.add(this.makeBox(26.8, 0.12, 7.8, 0xa8b5c2, 0, -0.11, 41.5, { castShadow: false, roughness: 0.88 }));

        // Campus perimeter pedestrian pathways (South, West, North, East)
        const walkwaySegments = [
            [102, 3.2, 5.5, 40.2],   // South front walkway
            [3.2, 83, -44.8, 0.2],   // West perimeter walkway
            [103, 3.2, 5.5, -40.8],  // North perimeter walkway
            [3.2, 83, 55.8, 0.2],    // East perimeter walkway
            [20, 4.4, -10, 54],      // Parking lot driveway connector
            [3.2, 12, 38, 45.5],     // Walkway to sports court
        ];
        walkwaySegments.forEach(([w, d, x, z]) => {
            this.siteGroup.add(this.makeBox(w, 0.12, d, road, x, -0.11, z, { castShadow: false, roughness: 0.94 }));
        });

        // Parking lot with curb, markings and styled cars
        const parking = this.makeBox(56, 0.16, 30, 0x6b7a8a, -46, -0.13, 54, { castShadow: false, roughness: 1 });
        this.siteGroup.add(parking);
        this.siteGroup.add(this.makeBox(56.8, 0.12, 30.8, 0x9aa8b6, -46, -0.15, 54, { castShadow: false, roughness: 0.9 }));
        for (let index = 0; index < 5; index += 1) {
            const line = this.makeBox(0.18, 0.03, 10, 0xd4dde6, -67 + index * 11, -0.03, 54, { castShadow: false });
            this.siteGroup.add(line);
            if (index < 4) {
                this.addParkedCar(-61.5 + index * 11, 54, [0x274f63, 0xa84735, 0xd7d8d2, 0x4c5257][index]);
            }
        }

        // Playground garden lawn and sports court
        const playground = this.makeBox(52, 0.14, 30, garden, 51, -0.13, 54, { castShadow: false, roughness: 1 });
        this.siteGroup.add(playground);
        const court = this.makeBox(26, 0.08, 16, road, 45, -0.03, 53, { castShadow: false, roughness: 0.88 });
        this.siteGroup.add(court);
        [33, 57].forEach((x) => this.siteGroup.add(this.makeBox(0.16, 0.03, 16, 0xdbe4ec, x, 0.02, 53, { castShadow: false })));
        this.siteGroup.add(this.makeBox(26, 0.03, 0.16, 0xdbe4ec, 45, 0.02, 53, { castShadow: false }));
        this.siteGroup.add(this.makeBox(0.16, 0.03, 16, 0xdbe4ec, 45, 0.02, 53, { castShadow: false }));

        // Deep teal Main Gate with flanking piers and campus boundary walls
        this.siteGroup.add(this.makeBox(1.8, 5.6, 1.8, gateColor, -6, 2.5, 62));
        this.siteGroup.add(this.makeBox(1.8, 5.6, 1.8, gateColor, 6, 2.5, 62));
        this.siteGroup.add(this.makeBox(13.8, 1.25, 1.5, gateColor, 0, 5.15, 62));
        this.siteGroup.add(this.makeBox(14.4, 0.25, 1.8, 0x0b998e, 0, 5.88, 62));
        [-10.5, 10.5].forEach((x) => {
            this.siteGroup.add(this.makeBox(1.2, 3.3, 1.2, gateColor, x, 1.4, 62));
            this.siteGroup.add(this.makeBox(5.2, 1.5, 0.55, 0x738494, x > 0 ? x + 3.2 : x - 3.2, 0.55, 62));
        });
        this.registerLabel({
            id: "SITE_MAIN_GATE",
            text: "Main Gate",
            floorLevel: 0,
            kind: "gate",
            priority: 2,
            isVisible: () => this.siteGroup.visible,
            getWorldPosition: (out) => out.set(0, 6.2, 62),
        });

        // Avenue lamp posts and flowerbeds flanking the Main Entrance and approach road
        [46, 56].forEach((z) => {
            [-5.6, 5.6].forEach((x) => this.addLampPost(x, z, this.siteGroup));
            [-7.2, 7.2].forEach((x) => this.addHedge(x, z, 1.2, 5.5, this.siteGroup));
        });
        [-11, 11].forEach((x) => this.addFlowerBed(x, 42, 4.8, 2.2, this.siteGroup));
        [-8, 8].forEach((x) => this.addHedge(x, 38.6, 4.5, 1.1, this.siteGroup));

        // Lush campus perimeter & avenue trees (keeping central South-East camera line clear)
        const treeCoords = [
            // Avenue trees along Main Approach Road
            [-10.5, 48, 0.85], [10.5, 48, 0.85],
            [-10.5, 58, 0.92], [10.5, 58, 0.92],
            [-14.5, 67, 0.95], [14.5, 67, 0.95],
            // West campus lawn
            [-52, -36, 1.0], [-52, -20, 0.9], [-52, -4, 1.05], [-52, 12, 0.95], [-52, 28, 0.9],
            [-66, -28, 1.05], [-66, 4, 0.95], [-66, 30, 1.0],
            [-73, 42, 0.95], [-73, 58, 0.9], [-73, 72, 1.0],
            // North campus lawn
            [-38, -48, 0.95], [-20, -48, 1.05], [-2, -48, 0.9], [16, -48, 1.05], [34, -48, 0.95], [52, -48, 1.0],
            [-10, -56, 1.0], [26, -56, 0.95],
            // East campus lawn
            [63, -34, 0.95], [63, -18, 1.05], [63, -2, 0.9], [63, 14, 1.0], [63, 30, 0.9],
            [73, 42, 0.95], [73, 58, 0.9], [73, 72, 0.95],
        ];
        treeCoords.forEach(([x, z, s]) => this.addTree(x, z, this.siteGroup, s));
    }

    addParkedCar(x, z, color) {
        const body = this.makeBox(3.1, 0.85, 6.4, color, x, 0.45, z, { roughness: 0.38, metalness: 0.28 });
        const cabin = this.makeBox(2.5, 0.65, 3.2, 0x26323d, x, 1.12, z - 0.2, { roughness: 0.22, metalness: 0.4 });
        this.siteGroup.add(body, cabin);
    }

    addLampPost(x, z, group) {
        const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.08, 0.11, 3.6, 8),
            new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 })
        );
        pole.position.set(x, 1.7, z);
        pole.castShadow = true;
        const lamp = new THREE.Mesh(
            new THREE.SphereGeometry(0.24, 10, 10),
            new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xfde68a, emissiveIntensity: 0.5 })
        );
        lamp.position.set(x, 3.6, z);
        group.add(pole, lamp);
    }

    addHedge(x, z, width, depth, group) {
        const hedge = this.makeBox(width, 0.72, depth, 0x4d944c, x, 0.22, z, { roughness: 0.95 });
        group.add(hedge);
    }

    addFlowerBed(x, z, width, depth, group) {
        const soil = this.makeBox(width, 0.24, depth, 0x5c4636, x, -0.04, z, { castShadow: false, roughness: 1 });
        const bush = this.makeBox(width - 0.4, 0.48, depth - 0.4, 0x5aa354, x, 0.24, z, { roughness: 0.95 });
        group.add(soil, bush);
        const accentColors = [0xf4b183, 0xbfa5e8, 0xf4e6c8];
        for (let i = -1; i <= 1; i += 1) {
            const bloom = new THREE.Mesh(
                new THREE.DodecahedronGeometry(0.32, 0),
                new THREE.MeshStandardMaterial({ color: accentColors[i + 1], roughness: 0.85 })
            );
            bloom.position.set(x + i * (width * 0.26), 0.55, z);
            group.add(bloom);
        }
    }

    buildGroundSlab() {
        const slabColor = CAMPUS_PALETTE.classroom;
        const slabs = [
            this.makeBox(84, 0.55, 15, slabColor, 0, 0.08, 31),
            this.makeBox(84, 0.55, 17, slabColor, 0, 0.08, -31),
            this.makeBox(18, 0.55, 47, slabColor, -33, 0.08, 0),
            this.makeBox(18, 0.55, 47, slabColor, 33, 0.08, 0),
        ];
        slabs.forEach((slab) => this.groundFloorGroup.add(slab));

        // Central Courtyard Garden
        const courtyard = this.makeBox(31, 0.22, 31, CAMPUS_PALETTE.garden, 0, 0.18, 0, { castShadow: false, roughness: 1 });
        courtyard.userData.roomCode = "GF_COURTYARD";
        courtyard.userData.baseColor = courtyard.material.color.getHex();
        courtyard.name = "GF_COURTYARD";
        this.roomMeshes.set("GF_COURTYARD", courtyard);
        this.selectables.push(courtyard);
        this.groundFloorGroup.add(courtyard);

        // Courtyard cross-pathways and central circular plaza
        this.groundFloorGroup.add(this.makeBox(3.0, 0.06, 31, CAMPUS_PALETTE.road, 0, 0.32, 0, { castShadow: false, roughness: 0.92 }));
        this.groundFloorGroup.add(this.makeBox(31, 0.06, 3.0, CAMPUS_PALETTE.road, 0, 0.33, 0, { castShadow: false, roughness: 0.92 }));

        const plazaRing = new THREE.Mesh(
            new THREE.CylinderGeometry(4.4, 4.6, 0.1, 24),
            new THREE.MeshStandardMaterial({ color: CAMPUS_PALETTE.road, roughness: 0.9 })
        );
        plazaRing.position.set(0, 0.34, 0);
        plazaRing.receiveShadow = true;
        this.groundFloorGroup.add(plazaRing);

        const planter = new THREE.Mesh(
            new THREE.CylinderGeometry(2.1, 2.3, 0.45, 20),
            new THREE.MeshStandardMaterial({ color: CAMPUS_PALETTE.mainGate, roughness: 0.7 })
        );
        planter.position.set(0, 0.55, 0);
        const fountainWater = new THREE.Mesh(
            new THREE.CylinderGeometry(1.75, 1.75, 0.48, 20),
            new THREE.MeshStandardMaterial({ color: 0x5cc9c0, roughness: 0.2, metalness: 0.1 })
        );
        fountainWater.position.set(0, 0.57, 0);
        this.groundFloorGroup.add(planter, fountainWater);

        // Courtyard quadrant trees, hedges, and benches
        [[-9, -9], [9, -9], [-9, 9], [9, 9]].forEach(([x, z]) => {
            this.addTree(x, z, this.groundFloorGroup, 0.72);
        });
        [[-5.5, -5.5], [5.5, -5.5], [-5.5, 5.5], [5.5, 5.5]].forEach(([x, z]) => {
            this.addHedge(x, z, 3.8, 1.0, this.groundFloorGroup);
        });
        [
            [0, -6.5, 0],
            [0, 6.5, 0],
            [-6.5, 0, Math.PI / 2],
            [6.5, 0, Math.PI / 2],
        ].forEach(([x, z, rot]) => {
            const bench = this.makeBox(3.4, 0.32, 0.75, 0x8b5c3d, x, 0.65, z, { roughness: 0.9 });
            bench.rotation.y = rot;
            this.groundFloorGroup.add(bench);
        });

        this.registerLabel({
            id: "ROOM_GF_COURTYARD",
            text: "Central Courtyard",
            roomCode: "GF_COURTYARD",
            floorLevel: 0,
            kind: "room",
            priority: 0,
            x: 0,
            y: 0,
            isVisible: () => this.groundFloorGroup.visible,
            getWorldPosition: (out) => out.set(0, 1.2, 0),
        });
    }

    buildCorridors(data) {
        data.edges.forEach((edge) => {
            const start = this.pointsByCode.get(edge.start);
            const end = this.pointsByCode.get(edge.end);
            if (!start || !end || start.floor_level !== end.floor_level) return;
            if (start.point_type === "ROOM_DOOR" || end.point_type === "ROOM_DOOR") return;
            const floorLevel = start.floor_level;
            const targetGroup = this.floorGroups.get(floorLevel);
            if (!targetGroup) return;
            const elevation = start.z ?? floorLevel * 3.66;
            const x1 = start.x;
            const z1 = -start.y;
            const x2 = end.x;
            const z2 = -end.y;
            const length = Math.hypot(x2 - x1, z2 - z1);
            const corridor = this.makeBox(3.2, 0.12, length + 0.2, 0xb4aa94, (x1 + x2) / 2, elevation + 0.42, (z1 + z2) / 2, { castShadow: false, roughness: 0.94 });
            corridor.rotation.y = Math.atan2(x2 - x1, z2 - z1);
            targetGroup.add(corridor);
        });
    }

    buildClassroomInterior(room, floorElev, targetGroup) {
        const benchColor = 0x8b5a2b;
        const boardColor = 0x1f3a2e;

        const seatGeo = new THREE.BoxGeometry(1.2, 0.05, 0.4);
        const backGeo = new THREE.BoxGeometry(1.2, 0.45, 0.04);
        const benchMaterial = new THREE.MeshStandardMaterial({ color: benchColor, roughness: 0.7 });

        const board = new THREE.Mesh(
            new THREE.BoxGeometry(3, 1.2, 0.03),
            new THREE.MeshStandardMaterial({ color: boardColor, roughness: 0.9 })
        );
        board.position.set(room.x, floorElev + 1.5, -room.y - room.length / 2 + 0.3);
        targetGroup.add(board);

        const rows = 4;
        const cols = 2;
        const startX = room.x - 1.5;
        const startZ = -room.y - room.length / 2 + 1.5;
        const rowSpacing = 1.2;

        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
                const bench = new THREE.Group();
                const seat = new THREE.Mesh(seatGeo, benchMaterial);
                seat.position.y = 0.45;
                const back = new THREE.Mesh(backGeo, benchMaterial);
                back.position.set(0, 0.72, -0.2);
                bench.add(seat, back);
                bench.position.set(
                    startX + col * 3,
                    floorElev + 0.55,
                    startZ + row * rowSpacing
                );
                targetGroup.add(bench);
            }
        }
    }

    buildRoom(room) {
        if (["GF_COURTYARD", "FF_COURTYARD", "SF_COURTYARD"].includes(room.room_code)) return;
        const colors = {
            ADMINISTRATION: CAMPUS_PALETTE.administration,
            CLASSROOM: CAMPUS_PALETTE.classroom,
            LABORATORY: CAMPUS_PALETTE.laboratory,
            LIBRARY: CAMPUS_PALETTE.library,
            STAFF_ROOM: CAMPUS_PALETTE.administration,
            WASHROOM: CAMPUS_PALETTE.road,
            STAIRCASE: CAMPUS_PALETTE.road,
            ENTRANCE: CAMPUS_PALETTE.garden,
            SERVICE_COUNTER: CAMPUS_PALETTE.administration,
            OTHER: CAMPUS_PALETTE.classroom,
        };
        const height = room.room_type === "ENTRANCE" ? 1.4 : 2.65;
        const color = colors[room.room_type] || 0x958565;
        const floorElev = room.z !== undefined ? room.z : (room.floor_level * 3.66);
        const targetGroup = this.floorGroups.get(room.floor_level) || this.groundFloorGroup;

        const mesh = this.makeBox(room.width - 0.35, height, room.length - 0.35, color, room.x, floorElev + height / 2 + 0.4, -room.y, { roughness: 0.82 });
        mesh.name = room.model_object_name || room.room_code;
        mesh.userData.roomCode = room.room_code;
        mesh.userData.baseColor = color;
        mesh.userData.dimensions = { width: room.width - 0.35, height, depth: room.length - 0.35 };

        const outline = new THREE.LineSegments(
            new THREE.EdgesGeometry(mesh.geometry),
            new THREE.LineBasicMaterial({ color: 0x403e38, transparent: true, opacity: 0.48 })
        );
        mesh.add(outline);
        mesh.userData.outline = outline;
        targetGroup.add(mesh);
        this.roomMeshes.set(room.room_code, mesh);
        this.selectables.push(mesh);

        mesh.userData.roof = this.addBuildingFinish(room, height, color, floorElev, targetGroup);

        if (room.room_type === "CLASSROOM") {
            this.buildClassroomInterior(room, floorElev, targetGroup);
        }

        const labelY = floorElev + height + 0.65;
        this.registerLabel({
            id: `ROOM_${room.room_code}`,
            text: this.shortLabel(room.name),
            roomCode: room.room_code,
            floorLevel: room.floor_level,
            kind: "room",
            priority: 0,
            x: room.x,
            y: room.y,
            isVisible: () => targetGroup.visible,
            getWorldPosition: (out) => out.set(room.x, labelY, -room.y),
        });

        if (room.navigation_point) {
            const point = this.pointsByCode.get(room.navigation_point);
            if (point) {
                const door = this.makeBox(0.95, 1.15, 0.22, 0x334548, point.x, floorElev + 1.0, -point.y, { castShadow: false, roughness: 0.48, metalness: 0.08 });
                targetGroup.add(door);
            }
        }
    }

    addBuildingFinish(room, height, wallColor, floorElev, targetGroup) {
        const width = room.width - 0.35;
        const depth = room.length - 0.35;
        const roofColor = new THREE.Color(wallColor).offsetHSL(0, -0.06, -0.14).getHex();
        const roof = this.makeBox(width + 0.12, 0.16, depth + 0.12, roofColor, room.x, floorElev + height + 0.48, -room.y, {
            roughness: 0.92,
            castShadow: false,
        });
        roof.userData.baseColor = roofColor;
        targetGroup.add(roof);

        if (["WASHROOM", "STAIRCASE"].includes(room.room_type)) return roof;

        const glassColor = room.room_type === "ENTRANCE" ? 0x496f74 : 0x59757a;
        const windowHeight = Math.min(0.62, height * 0.32);
        const windowY = floorElev + 0.4 + height * 0.58;
        const windowOptions = {
            transparent: true,
            opacity: 0.82,
            roughness: 0.22,
            metalness: 0.12,
            castShadow: false,
        };

        if (width > 2.2) {
            const windowWidth = Math.max(1.1, width * 0.54);
            [-1, 1].forEach((side) => {
                const win = this.makeBox(windowWidth, windowHeight, 0.09, glassColor, room.x, windowY, -room.y + side * (depth / 2 + 0.05), windowOptions);
                targetGroup.add(win);
            });
        }
        if (depth > 2.2) {
            const windowDepth = Math.max(1.1, depth * 0.54);
            [-1, 1].forEach((side) => {
                const win = this.makeBox(0.09, windowHeight, windowDepth, glassColor, room.x + side * (width / 2 + 0.05), windowY, -room.y, windowOptions);
                targetGroup.add(win);
            });
        }
        return roof;
    }

    buildUpperFloorDecks(floors) {
        floors.filter((floor) => floor.level > 0).forEach((floor) => {
            const group = this.floorGroups.get(floor.level);
            if (!group) return;
            const materialColor = CAMPUS_PALETTE.classroom;
            const ringParts = [
                this.makeBox(84, 0.36, 12, materialColor, 0, floor.elevation, 30, { transparent: true, opacity: 0.24, castShadow: false }),
                this.makeBox(84, 0.36, 12, materialColor, 0, floor.elevation, -30, { transparent: true, opacity: 0.24, castShadow: false }),
                this.makeBox(13, 0.36, 48, materialColor, -34, floor.elevation, 0, { transparent: true, opacity: 0.24, castShadow: false }),
                this.makeBox(13, 0.36, 48, materialColor, 34, floor.elevation, 0, { transparent: true, opacity: 0.24, castShadow: false }),
            ];
            ringParts.forEach((part) => group.add(part));
        });
    }

    buildMarkers() {
        this.currentMarker = this.makeMarker(0x31e0b7, "You", "#31e0b7");
        this.destinationMarker = this.makeMarker(0xff5d63, "Destination", "#ff5d63");
        this.sharedMarker = this.makeMarker(0x8e75ff, "Shared User", "#8e75ff");
        this.destinationMarker.visible = false;
        this.sharedMarker.visible = false;
        this.scene.add(this.currentMarker, this.destinationMarker, this.sharedMarker);
    }

    makeMarker(color, labelText, dotColor) {
        const group = new THREE.Group();
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.5, 12), new THREE.MeshStandardMaterial({ color }));
        stem.position.y = 1.05;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 18, 18), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45 }));
        head.position.y = 1.95;
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.05, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.42, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.34;
        ring.userData.pulseRing = true;
        group.add(stem, head, ring);
        group.userData.ring = ring;

        this.registerLabel({
            id: `MARKER_${labelText.toUpperCase().replace(/\s+/g, "_")}`,
            text: labelText,
            dotColor,
            floorLevel: "marker",
            kind: "marker",
            priority: 3,
            isVisible: () => group.visible,
            getWorldPosition: (out) => out.set(group.position.x, group.position.y + 2.6, group.position.z),
        });
        return group;
    }

    addTree(x, z, group, scale = 1) {
        const trunk = new THREE.Mesh(
            new THREE.CylinderGeometry(0.2 * scale, 0.32 * scale, 2.2 * scale, 8),
            new THREE.MeshStandardMaterial({ color: 0x6a4932, roughness: 1 })
        );
        trunk.position.set(x, 1.1 * scale, z);
        trunk.castShadow = true;

        const foliageShades = [0x3d7b44, 0x4f924f, 0x61a858];
        const baseShade = foliageShades[Math.abs(Math.round(x + z)) % foliageShades.length];
        const crownMat = new THREE.MeshStandardMaterial({ color: baseShade, roughness: 0.94 });

        const crownMain = new THREE.Mesh(new THREE.IcosahedronGeometry(1.38 * scale, 1), crownMat);
        crownMain.position.set(x, 2.95 * scale, z);
        crownMain.castShadow = true;

        const crownTop = new THREE.Mesh(
            new THREE.IcosahedronGeometry(0.95 * scale, 1),
            new THREE.MeshStandardMaterial({ color: 0x5ca856, roughness: 0.94 })
        );
        crownTop.position.set(x + 0.3 * scale, 3.8 * scale, z - 0.25 * scale);
        crownTop.castShadow = true;

        group.add(trunk, crownMain, crownTop);
    }

    registerLabel(config) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = `gwcet-label ${config.kind === "marker" ? "marker" : ""}`;
        if (config.dotColor) {
            const dot = document.createElement("span");
            dot.className = "gwcet-label-dot";
            dot.style.backgroundColor = config.dotColor;
            dot.style.color = config.dotColor;
            el.appendChild(dot);
        }
        el.appendChild(document.createTextNode(config.text));

        if (config.roomCode) {
            el.dataset.roomCode = config.roomCode;
            el.addEventListener("click", (event) => {
                event.stopPropagation();
                this.onRoomSelect(config.roomCode);
            });
        }
        this.labelLayer.appendChild(el);

        const svgNS = "http://www.w3.org/2000/svg";
        const line = document.createElementNS(svgNS, "line");
        line.setAttribute("stroke", "rgba(18, 52, 90, 0.55)");
        line.setAttribute("stroke-width", "1.4");
        line.setAttribute("stroke-linecap", "round");

        const dot = document.createElementNS(svgNS, "circle");
        dot.setAttribute("r", "2.6");
        dot.setAttribute("fill", config.dotColor || "#12345A");
        dot.setAttribute("stroke", "#FFFFFF");
        dot.setAttribute("stroke-width", "1");

        this.leaderSvg.appendChild(line);
        this.leaderSvg.appendChild(dot);

        const entry = {
            ...config,
            el,
            line,
            dot,
            width: Math.max(44, el.offsetWidth || (config.text.length * 6.5 + 22)),
            height: Math.max(20, el.offsetHeight || 22),
            lastDx: 0,
            lastDy: -16,
            visible: true,
        };
        this.labels.push(entry);
        if (config.roomCode) this.labelByRoomCode.set(config.roomCode, entry);
        return entry;
    }

    shortLabel(name) {
        return String(name || "")
            .replace(/\s*\(Prototype\)/gi, "")
            .replace(/^(First|Second)\s+Floor\s+/i, "")
            .replace(/^Executive\s+/i, "")
            .replace("High Performance Computing", "HPC")
            .replace("IoT & Embedded Systems", "IoT & Embedded")
            .replace("VLSI & Signal Processing", "VLSI")
            .replace(" & Student Services", " Services")
            .replace("Department", "Dept")
            .replace("Laboratory", "Lab")
            .replace("Classroom", "Class")
            .replace(" / Enquiry", "")
            .trim();
    }

    shouldDisplayLabel(entry) {
        if (!entry.isVisible()) return false;
        if (this.activeFloor !== "all" || entry.kind !== "room") return true;
        if (entry.roomCode === this.selectedCode) return true;
        if (entry.floorLevel === 2) return true;

        // In All-Floors view, keep exposed rooms without an upper-floor room directly above them
        const hasRoomAbove = this.data?.rooms?.some((other) => (
            other.floor_level > entry.floorLevel
            && !["GF_COURTYARD", "FF_COURTYARD", "SF_COURTYARD"].includes(other.room_code)
            && Math.abs(other.x - entry.x) < 3.5
            && Math.abs(other.y - entry.y) < 3.5
        ));
        return !hasRoomAbove;
    }

    updateLabels() {
        if (!this.labelLayer || !this.leaderSvg) return;
        const width = this.container.clientWidth;
        const height = this.container.clientHeight;
        if (!this.labelsVisible || width <= 0 || height <= 0) {
            this.labelLayer.style.display = "none";
            this.leaderSvg.style.display = "none";
            return;
        }
        this.labelLayer.style.display = "block";
        this.leaderSvg.style.display = "block";

        const activeItems = [];
        for (const entry of this.labels) {
            if (!this.shouldDisplayLabel(entry)) {
                this.setLabelElementVisible(entry, false);
                continue;
            }
            entry.getWorldPosition(this._projVec);
            this._projVec.project(this.camera);
            if (this._projVec.z > 1 || this._projVec.z < -1) {
                this.setLabelElementVisible(entry, false);
                continue;
            }
            const ax = (this._projVec.x * 0.5 + 0.5) * width;
            const ay = (-this._projVec.y * 0.5 + 0.5) * height;
            if (ax < -40 || ax > width + 40 || ay < -20 || ay > height + 40) {
                this.setLabelElementVisible(entry, false);
                continue;
            }
            if (entry.el.offsetWidth > 0) {
                entry.width = entry.el.offsetWidth;
                entry.height = entry.el.offsetHeight;
            }
            const isSelected = Boolean(entry.roomCode && entry.roomCode === this.selectedCode);
            entry.el.classList.toggle("selected", isSelected);
            activeItems.push({
                entry,
                ax,
                ay,
                w: entry.width,
                h: entry.height,
                priority: isSelected ? 4 : entry.priority,
            });
        }

        activeItems.sort((a, b) => (b.priority - a.priority) || (a.ay - b.ay) || (a.ax - b.ax));

        const placed = [];
        const pad = 4;
        const edge = 8;
        const dySteps = [-16, -28, -42, -56, -70, -84, -8, -102, -120];
        const dxSteps = [0, -18, 18, -38, 38, -60, 60, -84, 84, -110, 110];

        for (const item of activeItems) {
            let best = null;
            let bestScore = Infinity;

            for (const dy of dySteps) {
                for (const dx of dxSteps) {
                    const cx = Math.max(edge + item.w / 2, Math.min(width - edge - item.w / 2, item.ax + dx));
                    const cy = Math.max(edge + item.h / 2, Math.min(height - edge - item.h / 2, item.ay + dy - item.h / 2));
                    const box = { x: cx - item.w / 2, y: cy - item.h / 2, w: item.w, h: item.h, cx, cy, dx, dy };

                    if (this.hasBoxOverlap(box, placed, pad)) continue;

                    let anchorPenalty = 0;
                    for (const other of activeItems) {
                        if (other === item) continue;
                        if (other.ax >= box.x - 3 && other.ax <= box.x + box.w + 3
                            && other.ay >= box.y - 3 && other.ay <= box.y + box.h + 3) {
                            anchorPenalty += 45;
                        }
                    }

                    const sameSlotBonus = (dx === item.entry.lastDx && dy === item.entry.lastDy) ? -8 : 0;
                    const score = Math.hypot(dx * 0.75, dy - (-16)) + anchorPenalty + sameSlotBonus;
                    if (score < bestScore) {
                        bestScore = score;
                        best = box;
                    }
                }
            }

            if (!best) {
                const cx = Math.max(edge + item.w / 2, Math.min(width - edge - item.w / 2, item.ax));
                const cy = Math.max(edge + item.h / 2, Math.min(height - edge - item.h / 2, item.ay - 16 - item.h / 2));
                best = { x: cx - item.w / 2, y: cy - item.h / 2, w: item.w, h: item.h, cx, cy, dx: 0, dy: -16 };
            }

            item.entry.lastDx = best.dx;
            item.entry.lastDy = best.dy;
            placed.push(best);

            this.setLabelElementVisible(item.entry, true);
            item.entry.el.style.transform = `translate3d(${Math.round(best.x)}px, ${Math.round(best.y)}px, 0)`;

            const lineEndY = Math.min(best.y + best.h, item.ay);
            item.entry.line.setAttribute("x1", item.ax.toFixed(1));
            item.entry.line.setAttribute("y1", item.ay.toFixed(1));
            item.entry.line.setAttribute("x2", best.cx.toFixed(1));
            item.entry.line.setAttribute("y2", lineEndY.toFixed(1));
            item.entry.line.setAttribute("stroke", item.priority === 4 ? "rgba(52, 211, 153, 0.9)" : "rgba(18, 52, 90, 0.55)");

            item.entry.dot.setAttribute("cx", item.ax.toFixed(1));
            item.entry.dot.setAttribute("cy", item.ay.toFixed(1));
        }
    }

    hasBoxOverlap(box, placed, pad) {
        for (const other of placed) {
            if (!(
                box.x + box.w + pad <= other.x
                || other.x + other.w + pad <= box.x
                || box.y + box.h + pad <= other.y
                || other.y + other.h + pad <= box.y
            )) {
                return true;
            }
        }
        return false;
    }

    setLabelElementVisible(entry, visible) {
        const display = visible ? "" : "none";
        if (entry.el.style.display !== display) entry.el.style.display = display;
        if (entry.line.style.display !== display) entry.line.style.display = display;
        if (entry.dot.style.display !== display) entry.dot.style.display = display;
    }

    pickRoom(event) {
        const hits = this.raycast(event);
        if (hits.length && hits[0].object.userData.roomCode) this.onRoomSelect(hits[0].object.userData.roomCode);
    }

    hoverRoom(event) {
        const hits = this.raycast(event);
        this.renderer.domElement.style.cursor = hits.length ? "pointer" : "grab";
    }

    raycast(event) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointer, this.camera);
        return this.raycaster.intersectObjects(this.selectables, false);
    }

    setBuildingHighlight(mesh, highlighted) {
        if (!mesh) return;
        const emerald = new THREE.Color(CAMPUS_PALETTE.emeraldGlow);
        if (highlighted) {
            const tinted = new THREE.Color(mesh.userData.baseColor).lerp(emerald, 0.45);
            mesh.material.color.copy(tinted);
            mesh.material.emissive.setHex(CAMPUS_PALETTE.emeraldGlow);
            mesh.material.emissiveIntensity = 0.65;
            if (mesh.userData.roof) {
                const roofTinted = new THREE.Color(mesh.userData.roof.userData.baseColor).lerp(emerald, 0.52);
                mesh.userData.roof.material.color.copy(roofTinted);
                mesh.userData.roof.material.emissive.setHex(CAMPUS_PALETTE.emeraldGlow);
                mesh.userData.roof.material.emissiveIntensity = 0.72;
            }
            if (mesh.userData.outline) {
                mesh.userData.outline.material.color.setHex(CAMPUS_PALETTE.emeraldOutline);
                mesh.userData.outline.material.opacity = 1;
            }
        } else {
            mesh.material.color.setHex(mesh.userData.baseColor);
            mesh.material.emissive.setHex(0x000000);
            mesh.material.emissiveIntensity = 0;
            if (mesh.userData.roof) {
                mesh.userData.roof.material.color.setHex(mesh.userData.roof.userData.baseColor);
                mesh.userData.roof.material.emissive.setHex(0x000000);
                mesh.userData.roof.material.emissiveIntensity = 0;
            }
            if (mesh.userData.outline) {
                mesh.userData.outline.material.color.setHex(0x403e38);
                mesh.userData.outline.material.opacity = 0.48;
            }
        }
    }

    selectRoom(code, focus = false) {
        if (this.selectedCode && this.roomMeshes.has(this.selectedCode)) {
            this.setBuildingHighlight(this.roomMeshes.get(this.selectedCode), false);
        }
        this.selectedCode = code;
        const mesh = this.roomMeshes.get(code);
        if (!mesh) {
            if (this.selectionGlowMesh) this.selectionGlowMesh.visible = false;
            return;
        }
        this.setBuildingHighlight(mesh, true);

        if (this.selectionGlowMesh && mesh.parent) {
            const dims = mesh.userData.dimensions || { width: 31, height: 0.4, depth: 31 };
            this.selectionGlowMesh.scale.set(dims.width + 0.8, dims.height + 0.8, dims.depth + 0.8);
            this.selectionGlowMesh.position.copy(mesh.position);
            if (this.selectionGlowMesh.parent !== mesh.parent) {
                mesh.parent.add(this.selectionGlowMesh);
            }
            this.selectionGlowMesh.visible = true;
        }
        if (focus) this.focusRoom(code);
    }

    focusRoom(code) {
        const mesh = this.roomMeshes.get(code);
        if (!mesh) return;
        this.controls.target.copy(mesh.position);
        this.camera.position.set(mesh.position.x + 27, mesh.position.y + 30, mesh.position.z + 32);
        this.controls.update();
    }

    drawRoute(points) {
        if (this.routeObject) this.scene.remove(this.routeObject);
        const positions = points.map((point) => new THREE.Vector3(point.x, point.z + 1.05, -point.y));
        const geometry = new THREE.BufferGeometry().setFromPoints(positions);
        this.routeMaterial = new THREE.LineDashedMaterial({ color: 0xff4f58, dashSize: 1.4, gapSize: 0.65, linewidth: 2 });
        const line = new THREE.Line(geometry, this.routeMaterial);
        line.computeLineDistances();
        const group = new THREE.Group();
        group.add(line);
        positions.forEach((position, index) => {
            if (index === 0 || index === positions.length - 1 || index % 3 !== 0) return;
            const dot = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), new THREE.MeshBasicMaterial({ color: 0xff7b7f }));
            dot.position.copy(position);
            group.add(dot);
        });
        this.routeObject = group;
        this.scene.add(group);
        const last = points[points.length - 1];
        this.destinationMarker.position.set(last.x, last.z, -last.y);
        this.destinationMarker.visible = true;
    }

    clearRoute() {
        if (this.routeObject) this.scene.remove(this.routeObject);
        this.routeObject = null;
        this.destinationMarker.visible = false;
    }

    setCurrentLocation(point) {
        if (!point || !this.currentMarker) return;
        this.currentMarker.position.set(point.x, point.z || 0, -point.y);
    }

    setSharedLocation(location) {
        if (!this.sharedMarker) return;
        this.sharedMarker.position.set(location.x, location.z || 0, -location.y);
        this.sharedMarker.visible = true;
    }

    hideSharedLocation() { if (this.sharedMarker) this.sharedMarker.visible = false; }

    setFloor(level) {
        this.activeFloor = level === "all" ? "all" : Number(level);
        const showAll = this.activeFloor === "all";
        this.siteGroup.visible = showAll || this.activeFloor === 0;
        this.floorGroups.forEach((group, floorLevel) => {
            group.visible = showAll || this.activeFloor === floorLevel;
        });
        const elevation = showAll ? 2.5 : this.activeFloor * 3.66;
        this.controls.target.set(0, elevation, 0);
        this.camera.position.set(82, elevation + 84, 108);
        this.controls.update();
    }

    toggleLabels(force) {
        this.labelsVisible = typeof force === "boolean" ? force : !this.labelsVisible;
        this.labels.forEach((label) => { label.visible = this.labelsVisible; });
        this.updateLabels();
        return this.labelsVisible;
    }

    resetCamera() {
        const elevation = this.activeFloor === "all" ? 2.5 : this.activeFloor * 3.66;
        this.camera.position.set(82, elevation + 84, 108);
        this.controls.target.set(0, elevation, 0);
        this.controls.update();
    }

    resize() {
        const width = Math.max(1, this.container.clientWidth);
        const height = Math.max(1, this.container.clientHeight);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height, false);
    }

    animate() {
        requestAnimationFrame(() => this.animate());
        const elapsed = this.clock.getElapsedTime();
        [this.currentMarker, this.destinationMarker, this.sharedMarker].forEach((marker, index) => {
            if (!marker || !marker.visible) return;
            const ring = marker.userData.ring;
            const scale = 1 + ((Math.sin(elapsed * 2.5 + index) + 1) * 0.18);
            ring.scale.setScalar(scale);
            ring.material.opacity = 0.36 - (scale - 1) * 0.55;
        });

        if (this.selectedCode && this.roomMeshes.has(this.selectedCode)) {
            const selected = this.roomMeshes.get(this.selectedCode);
            const pulse = 0.58 + Math.sin(elapsed * 3.2) * 0.18;
            selected.material.emissiveIntensity = pulse;
            if (selected.userData.roof) {
                selected.userData.roof.material.emissiveIntensity = pulse + 0.08;
            }
            if (this.selectionGlowMesh && this.selectionGlowMesh.visible) {
                this.selectionGlowMesh.material.opacity = 0.22 + Math.sin(elapsed * 3.2) * 0.09;
            }
        }

        if (this.routeMaterial) this.routeMaterial.dashOffset = -elapsed * 1.6;
        this.controls.update();
        this.renderer.render(this.scene, this.camera);
        this.updateLabels();
    }
}

window.GWCET3DViewer = GWCET3DViewer;
