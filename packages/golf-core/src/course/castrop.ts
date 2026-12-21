import type { CourseDefinition, HoleDefinition, Vec2 } from '../types/golf';

// Control points on the satellite reference scaled to 850 px wide, north up.
// Scorecards in yellow, red, blue, orange order. Use the odd half of the
// stroke table so a second lap gets the adjacent even indices (ScorecardView).
type Point = [number, number];
type Row = [par: number, index: number, yellow: number, red: number, blue: number,
  orange: number, route: Point[], sand: Point[], pond?: Point];

const a: Row[] = [
  [3,15,167,140,167,140, [[353,185],[395,104]], [[402,106]]],
  [4,3,360,315,315,287, [[401,76],[488,117],[489,190]], [[445,130],[485,186]]],
  [5,9,513,474,474,424, [[477,207],[620,239],[691,227],[723,256]], [[678,243],[689,244],[728,246]]],
  [4,5,348,307,280,246, [[776,284],[747,200],[704,137]], [[714,144]]],
  [4,7,317,278,278,246, [[670,177],[596,159],[533,153]], [[543,142]]],
  [4,11,350,269,308,269, [[503,108],[588,130],[655,158]], [[570,124],[589,130],[657,146]]],
  [5,1,506,443,443,395, [[603,107],[527,87],[456,61],[417,46]], [[563,95],[544,89],[525,83],[447,72],[409,48]]],
  [3,17,141,113,141,113, [[471,36],[412,19]], [[427,16]]],
  [4,13,318,278,318,278, [[386,47],[363,128],[337,185]], [[346,185]]]
];
const b: Row[] = [
  [4,1,389,344,344,304, [[326,210],[401,268],[465,325]], [[379,264],[408,293],[445,304],[455,323]]],
  [3,9,173,154,154,127, [[534,361],[612,350]], [[613,340],[612,360]]],
  [5,17,449,400,423,357, [[539,335],[638,302],[702,308],[751,330]], [[673,313],[699,316],[741,329]], [641,325]],
  [3,15,123,115,123,115, [[842,380],[805,343]], [[811,342]]],
  [3,13,127,113,113,113, [[766,303],[705,282]], [[711,282]]],
  [5,5,456,401,456,401, [[705,267],[618,274],[554,241],[497,225]], [[596,256],[506,225]]],
  [3,7,169,149,120,108, [[417,231],[448,156]], [[439,151],[457,161]]],
  [4,3,378,334,378,334, [[403,140],[431,208],[478,286]], [[460,256],[470,292]]],
  [4,11,286,243,243,198, [[439,290],[406,238],[360,202]], [[404,251],[371,202],[387,205]]]
];
const c: Row[] = [
  [4,13,348,289,348,289, [[185,293],[129,361],[66,398]], [[115,361],[75,401],[89,395]]],
  [4,11,322,261,322,261, [[30,434],[131,441],[176,439]], [[163,453],[191,434]]],
  [4,9,364,318,341,318, [[220,441],[143,493],[135,556]], [[145,494],[137,494],[135,552]]],
  [3,17,150,128,150,128, [[94,549],[132,595]], [[128,601]]],
  [5,15,468,384,468,384, [[158,600],[275,582],[366,580]], [[291,590],[362,584]]],
  [4,1,398,327,373,303, [[427,581],[337,519],[316,421]], [[307,426]], [331,443]],
  [5,5,486,438,459,402, [[160,577],[292,529],[292,457],[315,394]], [[278,524],[294,521],[312,404]], [321,488]],
  [4,7,376,312,351,298, [[182,542],[248,499],[271,431]], [[257,488],[276,437]]],
  [4,3,336,297,336,297, [[242,427],[266,362],[287,284]], [[278,286]], [286,345]]
];

function course(letter: string, name: string, rows: Row[], cx: number, cz: number,
  hills: [number, number, number, number][]): CourseDefinition {
  const point = ([x,z]: Point): Vec2 => ({ x: (x-cx)*2.2, z: (z-cz)*2.2 });
  const holes = rows.map(([par,strokeIndex,distanceMen,distanceWomen,blue,orange,route,sand,pond], i) => {
    const path = route.map(point);
    const green = path[path.length-1];
    // Anchor greens and bends to the map, then fit the first leg to the card.
    const first = path[0], bend = path[1];
    const length = Math.hypot(first.x-bend.x, first.z-bend.z);
    const tail = path.slice(2).reduce((s,p,j) => s + Math.hypot(p.x-path[j+1].x,p.z-path[j+1].z), 0);
    const tee = (meters: number) => ({
      x: bend.x + (first.x-bend.x)*(meters-tail)/length,
      z: bend.z + (first.z-bend.z)*(meters-tail)/length
    });
    path[0] = tee(distanceMen);
    return {
      number: i+1, name: `${letter}${i+1} · ${name}`, par, strokeIndex, distanceMen, distanceWomen,
      description: `Gelb ${distanceMen} m · Rot ${distanceWomen} m · Blau ${blue} m · Orange ${orange} m`,
      teeMen: path[0], teeWomen: tee(distanceWomen),
      fairwayPath: path.map((p,j) => ({ ...p, halfWidth: j === 0 ? 6 : j === path.length-1 ? 11 : 16+i%5 })),
      green: { ...green, rx: 13+i%3, rz: 12+i%4, elevation: 0.4,
        slopeX: 0.009*Math.cos(i), slopeZ: 0.012*Math.sin(i), pinOffset: { x: 0, z: 0 } },
      bunkers: sand.map((p,j) => {
        // Keep a collar around the simplified elliptical greens.
        const bunker = point(p);
        const dx = bunker.x-green.x, dz = bunker.z-green.z;
        const scale = Math.max(1, 21/Math.hypot(dx,dz));
        return { x: green.x+dx*scale, z: green.z+dz*scale, rx: 8, rz: 4,
          rotation: scale > 1 ? Math.atan2(dz,dx)+Math.PI/2 : i+j };
      }),
      water: pond ? [{ ...point(pond), rx: 11, rz: 24, rotation: -0.45 }] : [],
      trees: []
    } satisfies HoleDefinition;
  });
  const points = holes.flatMap(h => h.fairwayPath);
  const xs = points.map(p => p.x), zs = points.map(p => p.z);
  const bounds = { minX: Math.min(...xs)-85, maxX: Math.max(...xs)+85,
    minZ: Math.min(...zs)-85, maxZ: Math.max(...zs)+85 };
  // Scatter woodland in the gaps, keeping every playing corridor clear.
  const trees: Vec2[] = [];
  for (let x = bounds.minX; x < bounds.maxX; x += 22) {
    for (let z = bounds.minZ; z < bounds.maxZ; z += 22) {
      const p = { x: x+8*Math.sin(z+x), z: z+8*Math.cos(x-z) };
      const blocked = holes.some(h => h.fairwayPath.slice(1).some((end,j) => {
        const start = h.fairwayPath[j];
        const dx = end.x-start.x, dz = end.z-start.z;
        const t = Math.max(0, Math.min(1, ((p.x-start.x)*dx+(p.z-start.z)*dz)/(dx*dx+dz*dz)));
        return Math.hypot(p.x-start.x-t*dx,p.z-start.z-t*dz) < 33;
      }) || h.water.some(w => Math.hypot(p.x-w.x,p.z-w.z) < 26));
      if (!blocked) trees.push(p);
    }
  }
  return {
    id: 'castrop-'+letter.toLowerCase(), name: `Castrop-Rauxel · ${letter} ${name}`,
    location: 'Castrop-Rauxel, NRW', par: holes.reduce((s,h) => s+h.par,0), holes, trees,
    environment: { backdrop: 'parkland-hills', bounds, baseElevation: 3, undulationAmp: 0.85 },
    // Relative heights from the colour bands, falling towards the eastern valley.
    elevationNodes: hills.map(([x,z,radius,deltaY]) => ({ ...point([x,z]), radius, deltaY }))
  };
}

export const castropCourses = [
  course('A','Barbachtal',a,575,150, [[379,38,870,26],[539,198,360,5]]),
  course('B','Frohlinde',b,590,260, [[319,197,980,26],[455,335,290,5]]),
  course('C','Wollental',c,225,440, [[43,481,660,23],[171,551,275,6],[277,313,240,4]])
];
