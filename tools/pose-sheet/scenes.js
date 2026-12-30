const st = (s, t = 0) => (u) => u.state === s && u.stateTime >= t;
const after = (n) => (u, t, w, k) => k >= n;
// 여덟 방향 (화면 각도): 오른쪽·아래45·아래90·왼쪽아래…
export const DIR = [['오른쪽', 0], ['아래 45', 45], ['아래 90', 90], ['왼쪽 아래', 135], ['왼쪽 위', 225], ['위 90', 270], ['위 45', 315]];
const at = (deg, r) => [Math.cos(deg * Math.PI / 180) * r, Math.sin(deg * Math.PI / 180) * r];
const act = (a, k) => (u) => u.atk === a && u.at >= k;   // 티라노: 공격 a가 k초째
const heavy = (u, t) => { t.def = { ...t.def, mass: 3 }; };   // 티라노가 물어 올리지 못하게
const noFire = (u) => { u.fireCD = 99; u.flyCD = 99; };
const dirs = (pre, r, when, o = {}) => DIR.map(([n, a]) => ({ n: `${pre} ${n}`, at: at(a, r), when, ...o }));
const souls = (u) => { u.cooldown = 99; for (const t of ['soldier', 'viking', 'dog', 'soldier', 'tanker', 'chicken']) u.takeSoul(t); };
const kill = (dir) => (u) => { if (u.alive) u.takeHit(9999, dir, 0, 200); };
// 골렘: 정해 둔 공격 중 어느 순간
const gm = (atk, state, t) => (u) => u.atk === atk && u.state === state && u.stateTime >= t;
const noTaunt = (u) => { u.tauntCD = 99; u.throwCD = 0; };
const spinNow = (u, t, w, k) => { if (k === 20) u.begin('spin'); };
export const SHEETS = {
  soldier: { w: 100, h: 95, cols: 7, cells: [
    { n: '대기', when: after(60) }, { n: '걷기', at: [1500, 0], when: after(70) }, { n: '걷기2', at: [1500, 0], when: after(85) },
    { n: '발사', at: [300, 0], when: (u, t, w, k) => k > 150 && u.state === 'strike' && u.stateTime > .03, fx: 1 }, { n: '장전', at: [300, 0], when: (u, t, w, k) => k > 150 && u.state === 'recover' && u.stateTime > .2 },
    { n: '도망', at: [40, 0], foe: 'ape', init: (u) => { u.brave = false; u.fear = 100; }, when: after(35) },
    { n: '기절', at: [300, 0], init: (u) => u.stun(3), when: after(40), fx: 1 },
    ...dirs('조준', 300, (u, t, w, k) => k > 150 && u.state === 'windup' && u.stateTime > .25),
    ...dirs('걷기', 1500, after(75)),
    { n: '쓰러지는 중', cx: .3, fx: 1, init: kill(1), when: (u) => u.stateTime > .32 }, { n: '쓰러짐', cx: .3, fx: 1, init: kill(1), when: (u) => u.stateTime > 1.6 },
  ] },
  grenadier: { w: 100, h: 95, cols: 7, cells: [
    { n: '대기', when: after(60) }, { n: '걷기', at: [1500, 0], when: after(70) }, { n: '걷기2', at: [1500, 0], when: after(85) },
    { n: '젖히기', at: [350, 0], when: st('windup', .35) }, { n: '놓기', at: [350, 0], when: st('strike', .01) }, { n: '던진 뒤', at: [350, 0], when: st('recover', .02) },
    { n: '기절', at: [300, 0], init: (u) => u.stun(3), when: after(40), fx: 1 },
    ...dirs('들기', 350, (u, t, w, k) => k > 60 && u.engaged && !u.attacking && u.cooldown < .3), ...dirs('젖히기', 350, st('windup', .35)), ...dirs('던진 뒤', 350, st('recover', .02)), ...dirs('걷기', 1500, after(75)),
    { n: '도망', at: [40, 0], foe: 'ape', init: (u) => { u.brave = false; u.fear = 100; }, when: after(35) },
    { n: '쓰러지는 중', cx: .3, fx: 1, init: kill(1), when: (u) => u.stateTime > .32 }, { n: '쓰러짐', cx: .3, fx: 1, init: kill(1), when: (u) => u.stateTime > 1.6 },
  ] },
  tanker: { w: 110, h: 95, cols: 7, cells: [
    { n: '대기', when: after(60) }, { n: '걷기', at: [1500, 0], when: after(90) }, { n: '경계', at: [150, 0], when: after(80) },
    { n: '밀치기 준비', at: [40, 0], when: st('windup', .3) }, { n: '밀치기', at: [40, 0], when: st('strike', .1) }, { n: '회수', at: [40, 0], when: st('recover', .25) },
    { n: '기절', at: [100, 0], init: (u) => u.stun(3), when: after(40), fx: 1 },
    ...dirs('경계', 150, after(80)), ...dirs('밀치기', 42, st('strike', .1)), ...dirs('걷기', 1500, after(90)),
    { n: '방패 잃고 도망', at: [150, 0], foe: 'ape', init: (u) => { u.stubborn = false; u.loseShield(true); }, when: after(40) },
    { n: '맨몸 버티기', at: [150, 0], foe: 'ape', init: (u) => { u.stubborn = true; u.loseShield(); }, when: after(120) },
    { n: '주먹 당기기', at: [36, 0], foe: 'dog', init: (u) => { u.loseShield(true); }, when: st('windup', .3) },
    { n: '주먹질', at: [36, 0], foe: 'dog', init: (u) => { u.loseShield(true); }, when: st('strike', .1) },
    { n: '쓰러짐', cx: .3, fx: 1, init: kill(1), when: (u) => u.stateTime > 1.6 },
  ] },
  viking: { w: 140, h: 125, cols: 7, cells: [
    { n: '대기', when: after(60) }, { n: '달리기', at: [1500, 0], when: after(70) }, { n: '달리기2', at: [1500, 0], when: after(78) },
    { n: '도끼 들기', at: [70, 0], when: st('windup', .45) }, { n: '내려찍기', at: [70, 0], when: st('strike', .06) }, { n: '박힘', at: [70, 0], when: st('recover', .1) }, { n: '틈 보기', at: [70, 0], when: (u, t, w, k) => k > 60 && u.state === 'move' && u.cooldown < .5 },
    ...dirs('들기', 70, st('windup', .45)), ...dirs('박힘', 70, st('recover', .05)), ...dirs('달리기', 1500, after(74)),
    { n: '기절', at: [300, 0], init: (u) => u.stun(3), when: after(40), fx: 1 },
    { n: '쓰러짐', cx: .3, fx: 1, init: kill(1), when: (u) => u.stateTime > 1.6 },
  ] },
  ape: { w: 190, h: 150, cols: 7, cells: [
    { n: '대기', when: after(60) }, { n: '걷기', at: [200, 0], when: after(40) }, { n: '질주', at: [2500, 0], when: after(70) }, { n: '질주2', at: [2500, 0], when: after(85) },
    { n: '팔 들기', at: [70, 0], when: st('windup', .36) }, { n: '내려찍기', at: [70, 0], when: st('strike', .06) }, { n: '찍은 뒤', at: [70, 0], when: st('recover', .05) },
    { n: '팔 들기 비스듬히 아래', at: [70, 22], when: st('windup', .36) }, { n: '찍은 뒤 비스듬히 아래', at: [70, 22], when: st('recover', .05) }, { n: '팔 들기 비스듬히 위', at: [-70, -22], when: st('windup', .36) }, { n: '찍은 뒤 비스듬히 위', at: [-70, -22], when: st('recover', .05) },
    { n: '반격당함', init: (u) => { u.takeHit(5, 1, 0, 60); }, when: after(4) }, { n: '정지 아래', at: [0, 300], when: after(1) }, { n: '정지 위', at: [0, -300], when: after(1) },
    ...dirs('질주', 2500, after(75)),
    ...dirs('걷기', 200, after(40)),
    { n: '쓰러지는 중', init: kill(1), when: (u) => u.stateTime > .35 }, { n: '쓰러짐', init: kill(1), when: (u) => u.stateTime > 1.6 },
  ] },
  rhino: { w: 210, h: 120, cols: 5, cells: [
    { n: '대기', when: after(60) }, { n: '걷기', at: [2500, 0], when: after(70) }, { n: '땅 긁기', at: [500, 0], when: st('aim', .5) }, { n: '돌진', at: [900, 0], when: (u) => u.state === 'charge' && u.stateTime > .6 }, { n: '멈춤', at: [500, 0], when: st('brake', .1) },
    { n: '받기 준비', at: [80, 0], when: st('windup', .35) }, { n: '들이받기', at: [80, 0], when: st('strike', .25) },
    { n: '숨 고르기', at: [500, 0], when: st('rest', .4) }, { n: '기절', at: [300, 0], init: (u) => u.stun(3), when: after(40), fx: 1 }, { n: '쓰러지는 중', init: kill(1), when: (u) => u.stateTime > .35 },
    ...dirs('긁기', 500, st('aim', .5)), ...dirs('돌진', 900, (u) => u.state === 'charge' && u.stateTime > .6), ...dirs('받기', 90, st('strike', .25)),
    { n: '쓰러짐', cx: .3, fx: 1, init: kill(1), when: (u) => u.stateTime > 1.6 },
  ] },
  golem: { w: 210, h: 200, cols: 6, cells: [
    { n: '조립', init: (u) => { u.popT = 0; }, when: after(26) }, { n: '대기', when: after(60) }, { n: '걷기', at: [1500, 0], when: after(70) }, { n: '걷기2', at: [1500, 0], when: after(98) },
    { n: '주먹 들기', at: [130, 0], when: gm('slam', 'windup', .6) }, { n: '내려찍기', at: [130, 0], when: gm('slam', 'recover', .05), fx: 1 },
    { n: '바위 뽑기', at: [500, 0], init: noTaunt, when: gm('throw', 'windup', .45) }, { n: '바위 들기', at: [500, 0], init: noTaunt, when: gm('throw', 'windup', .95) }, { n: '던지기', at: [500, 0], init: noTaunt, when: gm('throw', 'recover', .02) },
    { n: '휩쓸기 준비', at: [90, 0], when: gm('spin', 'windup', .36), tick: spinNow }, { n: '휩쓸기', at: [90, 0], when: gm('spin', 'strike', .12), tick: spinNow }, { n: '휩쓸기2', at: [90, 0], when: gm('spin', 'strike', .3), tick: spinNow },
    { n: '가슴 두드리기', at: [300, 0], init: (u) => u.begin('taunt'), when: gm('taunt', 'strike', .2), fx: 1 }, { n: '휘청', init: (u) => u.stun(1), when: (u) => u.state === 'hit' && u.stateTime > .2 },
    { n: '금 1', init: (u) => { u.hp *= .5; u.takeHit(1, 1, 0, 0); }, when: after(60) }, { n: '금 2', init: (u) => { u.hp *= .2; u.takeHit(1, 1, 0, 0); }, when: after(60) },
    ...dirs('걷기', 1500, after(75)), ...dirs('들기', 130, gm('slam', 'windup', .6)), ...dirs('찍기', 130, gm('slam', 'recover', .05)),
    { n: '무너지는 중', init: kill(1), when: (u) => u.stateTime > .3 }, { n: '무너짐', init: kill(1), when: (u) => u.stateTime > .8 },
  ] },
  golemkin: { w: 100, h: 90, cols: 7, cells: [
    { n: '대기', when: after(60) }, { n: '걷기', at: [1500, 0], when: after(70) }, { n: '걷기2', at: [1500, 0], when: after(85) },
    { n: '주먹 당기기', at: [60, 0], when: gm('punch', 'windup', .3) }, { n: '주먹질', at: [60, 0], when: gm('punch', 'recover', .04) }, ...dirs('걷기', 1500, after(75)), ...dirs('주먹질', 60, gm('punch', 'recover', .04)),
    { n: '무너짐', init: kill(1), when: (u) => u.stateTime > .7 },
  ] },
  dog: { w: 100, h: 70, cols: 7, cells: [
    { n: '대기', when: after(60) }, { n: '달리기', at: [2500, 0], when: after(60) }, { n: '달리기2', at: [2500, 0], when: after(66) },
    { n: '웅크림', at: [40, 0], when: st('windup', .14) }, { n: '도약', at: [40, 0], when: st('strike', .1) }, { n: '물고 뺌', at: [40, 0], when: st('recover', .15) },
    { n: '기절', at: [300, 0], init: (u) => u.stun(3), when: after(40), fx: 1 },
    { n: '도망', at: [60, 0], init: (u) => { u.packT = 0; }, when: (u) => u.fleeing && u.runK > .5 }, { n: '쓰러지는 중', init: kill(1), when: (u) => u.stateTime > .22 },
    ...dirs('달리기', 2500, after(62)), ...dirs('도약', 40, st('strike', .1)),
    { n: '쓰러짐', cx: .3, fx: 1, init: kill(1), when: (u) => u.stateTime > 1.6 },
  ] },
  chicken: { w: 60, h: 50, cols: 7, cells: [
    { n: '대기', when: after(60) }, { n: '걷기', at: [100, 0], when: after(40) }, { n: '달리기', at: [2500, 0], when: after(60) },
    { n: '쪼기 준비', at: [22, 0], when: st('windup', .06) }, { n: '쪼기', at: [22, 0], when: st('strike', .05) },
    { n: '기절', at: [300, 0], init: (u) => u.stun(3), when: after(40), fx: 1 }, { n: '쓰러짐', cx: .3, fx: 1, init: kill(1), when: (u) => u.stateTime > 1.2 },
    { n: '날기', at: [2500, 0], init: (u) => { u.fly = { t: 0, dur: .8 }; }, when: (u) => u.fly && u.fly.t > .4, max: 200 },{ n: '땅 쪼기', init: (u) => { u.idleAct = { kind: 'peck', t: 0, dur: .5, n: 1 }; }, when: after(15) }, { n: '많을 때(아래)', at: [0, 2500], when: (u, t, w, k) => { w.chickN = 50; return k > 60; } }, { n: '많을 때(위)', at: [0, -2500], when: (u, t, w, k) => { w.chickN = 50; return k > 60; } },
    ...dirs('달리기', 2500, after(62)), ...dirs('쪼기', 22, st('strike', .05)),
  ] },
  dragon: { w: 460, h: 330, cols: 4, cy: .82, cells: [
    { n: '대기', when: after(60) }, { n: '걷기', at: [330, 0], init: noFire, when: (u) => u.state === 'move' && u.stateTime > .5 }, { n: '물기 준비', at: [150, 0], init: noFire, when: (u) => u.atk === 'bite' && u.state === 'windup' && u.stateTime > .2 }, { n: '물기', at: [150, 0], init: noFire, when: (u) => u.atk === 'bite' && u.state === 'strike' && u.stateTime > .05 },
    { n: '꼬리', at: [-120, 0], when: (u) => u.atk === 'tail' && u.state === 'strike' && u.stateTime > .1 },
    { n: '날개 위', at: [1500, 0], when: (u) => u.alt > 60 && Math.sin(u.flapPh) < -.95 }, { n: '날개 아래', at: [1500, 0], when: (u) => u.alt > 60 && Math.sin(u.flapPh) > .95 }, { n: '착지', at: [900, 0], when: (u) => u.state === 'land' && u.alt < 30 },
    ...dirs('불', 330, (u) => u.atk === 'fire' && u.state === 'strike' && u.stateTime > .5, { fx: 1 }).filter((c) => !c.n.includes('90')),   // 바로 위·아래 적에겐 불 대신 꼬리를 씀
    ...dirs('비행', 1800, (u) => u.state === 'fly' && u.stateTime > .5 && Math.sin(u.flapPh) < -.7),
    ...dirs('걷기', 330, (u) => u.state === 'move' && u.stateTime > .6, { init: noFire }),
    { n: '쓰러짐', cx: .5, fx: 1, init: kill(1), when: (u) => u.stateTime > 1.6 },
  ] },
  trex: { w: 330, h: 200, cols: 5, cells: [
    { n: '대기', when: after(60) }, { n: '걷기', at: [2500, 0], init: (u) => { u.def = { ...u.def, runSpeed: 70 }; }, when: (u) => u.mv > .8 && u.phase > .1 && u.phase < .2 }, { n: '빠른 걸음', at: [2500, 0], when: (u) => u.runK > .75 && u.phase > .3 && u.phase < .36 }, { n: '빠른 걸음 2', at: [2500, 0], when: (u) => u.runK > .75 && u.phase > .02 && u.phase < .1 },
    ...[['덮치기 준비', .36], ['덮치기', .5], ['내리찍기', .6]].map(([n, k]) => ({ n, at: [190, 0], init: heavy, when: act('pounce', k) })),
    ...[['물기 준비', .28], ['물기', .37]].map(([n, k]) => ({ n, at: [110, 0], init: heavy, when: act('bite', Math.min(k, .345)) })), { n: '물기 (낮은 적)', at: [100, 0], foe: 'dog', init: heavy, when: act('bite', .345) },
    ...[['쳐들기', .33], ['패대기', .47], ['던지기 준비', .84], ['던짐', .94], ['던진 뒤', 1.04]].map(([n, k]) => ({ n, at: [110, 0], foe: 'viking', show: 1, when: act('slam', k) })),
    ...[['밀어붙이기', .3], ['비틀기 준비', .66], ['내팽개침', .8]].map(([n, k]) => ({ n, at: [110, 0], foe: 'rhino', show: 1, when: act('drive', k) })),
    ...[['머리 휘두르기 준비', .36], ['머리 휘두르기', .52]].map(([n, k]) => ({ n, init: (u) => u.start('swing'), when: act('swing', k) })), ...[['발 구르기 준비', .37], ['발 구르기', .48]].map(([n, k]) => ({ n, init: (u) => u.start('stomp'), when: act('stomp', k) })),
    ...[['꼬리 준비', .4], ['꼬리 1', .54], ['꼬리 2', .61], ['꼬리 3', .68], ['꼬리 끝', .85]].map(([n, k]) => ({ n, init: (u) => u.start('tail'), when: act('tail', k) })),
    { n: '포효 준비', init: (u) => u.start('roar'), when: act('roar', .32) }, { n: '포효', fx: 1, init: (u) => u.start('roar'), when: act('roar', .8) },
    { n: '기절', at: [900, 0], init: (u) => u.stun(3), when: after(20), fx: 1 }, { n: '쓰러지는 중', init: kill(1), when: (u) => u.stateTime > .4 }, { n: '쓰러짐', init: kill(1), when: (u) => u.stateTime > 1.8 },
    ...dirs('물기', 118, act('bite', .345), { init: heavy }), ...dirs('빠른 걸음', 2500, (u) => u.runK > .6 && u.phase > .3 && u.phase < .36),
  ] },
  saber: { w: 210, h: 190, cols: 6, cells: [
    { n: '대기', when: after(60) }, { n: '걷기', at: [1500, 0], init: (u) => { u.def = { ...u.def, runSpeed: 92 }; }, when: (u) => u.mv > .8 && u.phase > .1 && u.phase < .2 }, { n: '질주 모음', at: [2500, 0], when: (u) => u.runK > .85 && u.phase > .95 }, { n: '질주 뻗음', at: [2500, 0], when: (u) => u.runK > .85 && u.phase > .4 && u.phase < .5 }, { n: '숨어 다가감', at: [330, 0], foe: 'trex', when: (u) => u.low && u.mv > .8 && u.pose.v.hy > .16 },
    ...[['웅크림', .28], ['뛰어오름', .5]].map(([n, k]) => ({ n, at: [200, 0], foe: 'trex', show: 1, when: act('spring', k) })),
    ...[['매달림', .2]].map(([n, k]) => ({ n, at: [200, 0], foe: 'trex', show: 1, when: act('cling', k) })), ...[['입 벌림', .34], ['송곳니', .46], ['찢기', .7]].map(([n, k]) => ({ n, at: [200, 0], foe: 'rhino', show: 1, when: act('fang', k) })), { n: '몸부림에 밀림', at: [200, 0], foe: 'rhino', show: 1, when: act('slip', .2) }, { n: '내던져짐', at: [200, 0], foe: 'rhino', show: 1, when: act('fall', .25) },
    ...[['덮치기', .35], ['누름', .65], ['누르고 물기', .82]].map(([n, k]) => ({ n, at: [110, 0], foe: 'viking', show: 1, when: act('pounce', k) })),
    ...[['앞발 준비', .12], ['앞발', .21]].map(([n, k]) => ({ n, init: (u) => u.start('claw'), when: act('claw', k) })), ...[['물기 준비', .24], ['물기', .35]].map(([n, k]) => ({ n, init: (u) => u.start('bite'), when: act('bite', k) })),
    { n: '기절', at: [900, 0], init: (u) => u.stun(3), when: after(12), fx: 1 }, { n: '쓰러짐', init: kill(1), when: (u) => u.stateTime > 1.4 },
    ...dirs('대기', 900, after(30), { init: (u) => { u.def = { ...u.def, speed: 0, runSpeed: 0 }; } }), ...dirs('질주', 2500, (u) => u.runK > .8 && u.phase > .4 && u.phase < .5),
  ] },
  soulmage: { w: 130, h: 165, cols: 7, cells: [
    { n: '대기', when: after(60), fx: 1 }, { n: '이동', at: [1500, 0], when: after(90) }, { n: '물러남', at: [200, 0], when: after(50) },
    { n: '영혼 흡수', at: [350, 0], init: (u) => { u.cooldown = 99; }, tick: (u) => { u.absorbT = 0.3; }, when: after(60) }, { n: '영혼 모음', at: [350, 0], init: souls, when: after(40), fx: 1 },
    ...[['의식 웅크림', .22], ['의식 떠오름', .9], ['영혼 내리꽂기', 1.22]].map(([n, t]) => ({ n, at: [350, 0], init: souls, when: (u) => u.act === 'raise' && u.state === 'windup' && u.stateTime > t, fx: 1 })), { n: '땅 찍기', at: [350, 0], init: souls, when: (u) => u.act === 'raise' && u.state === 'recover' && u.stateTime > .02, fx: 1 },
    { n: '기절', at: [300, 0], init: (u) => u.stun(3), when: after(40), fx: 1 },
    ...dirs('대기', 400, after(70), { init: (u) => { u.cooldown = 99; } }), ...dirs('떠오름', 350, (u) => u.act === 'raise' && u.state === 'windup' && u.stateTime > .9, { init: souls }), ...dirs('땅 찍기', 350, (u) => u.act === 'raise' && u.state === 'recover' && u.stateTime > .02, { init: souls }), ...dirs('이동', 1500, after(90)),
    { n: '혼불 준비', at: [350, 0], when: st('windup', .35) }, { n: '혼불 쏨', at: [350, 0], when: st('strike', .08) },
    { n: '도망', at: [40, 0], foe: 'ape', init: (u) => { u.brave = false; u.neverFlee = false; u.fear = 100; }, when: after(35) },
    { n: '쓰러지는 중', fx: 1, init: kill(1), when: (u) => u.stateTime > .28 }, { n: '쓰러짐', fx: 1, init: kill(1), when: (u) => u.stateTime > 1.6 },
  ] },
  icewitch: { w: 150, h: 150, cols: 7, cells: [
    { n: '대기', when: after(60), fx: 1 }, { n: '이동', at: [1500, 0], when: after(90), fx: 1 }, { n: '물러남', at: [150, 0], when: after(50), fx: 1 },
    { n: '겨누기', at: [350, 0], when: st('windup', .35) }, { n: '쏘기', at: [350, 0], when: st('strike', .2), fx: 1 }, { n: '쏜 뒤', at: [350, 0], when: st('recover', .1), fx: 1 }, { n: '기절', at: [300, 0], init: (u) => u.stun(3), when: after(40), fx: 1 },
    { n: '서리 웅크림', at: [40, 0], init: (u) => { u.novaCD = 0; }, when: (u) => u.act === 'nova' && u.state === 'windup' && u.stateTime > .2 }, { n: '서리 폭발', at: [40, 0], init: (u) => { u.novaCD = 0; }, when: (u) => u.act === 'nova' && u.state === 'strike' && u.stateTime > .1, fx: 1 },
    { n: '도망', at: [40, 0], foe: 'ape', init: (u) => { u.neverFlee = false; u.fear = 100; u.novaCD = 9; }, when: after(35) },
    { n: '얼음상', fx: 1, init: kill(1), when: (u) => u.stateTime > .25 }, { n: '부서짐', fx: 1, init: kill(1), when: (u) => u.stateTime > .41 },
    ...[.2, .45, .7].map((k) => ({ n: `비행 ${k}`, at: [40, 0], fx: 1, cy: .9, init: (u) => { u.flyCD = 0; }, when: (u) => { u.flyN = u.fly ? (u.flyN || 0) + 1 / 60 : 0; return u.flyN > k; } })),
    ...dirs('대기', 900, after(70)), ...dirs('겨누기', 350, st('windup', .35)), ...dirs('쏘기', 350, st('strike', .2)), ...dirs('이동', 1500, after(75)),
  ] },
  eagle: { w: 200, h: 270, cols: 7, cy: .86, cells: [
    { n: '앉음', init: (u) => { u.waitT = 9; }, when: after(30) }, { n: '날아오름', at: [900, 0], when: (u) => u.state === 'takeoff' && u.alt > 25 }, { n: '내리꽂기', at: [260, 0], when: st('dive', .16) },
    { n: '낚아챔', at: [260, 0], when: st('carry', .08) }, { n: '들고 오름', at: [260, 0], when: st('carry', .7) }, { n: '떨어뜨림', at: [260, 0], when: (u) => u.state === 'climb' && u.stateTime > .15 },
    { n: '지쳐서 쉼', at: [900, 0], init: (u) => { u.setState('rest'); u.stamina = 0; }, when: after(50) }, { n: '기절', at: [900, 0], init: (u) => u.stun(3), when: after(40), fx: 1 },
    { n: '내려앉음', at: [900, 0], tick: (u) => { if (u.state === 'fly') u.stamina = 0; }, when: (u) => u.state === 'land' && u.alt < 40 }, { n: '쓰러짐', fx: 1, init: kill(1), when: (u) => u.stateTime > 1.2 },
    ...dirs('날기', 1800, (u) => u.state === 'fly' && u.stateTime > .6 && Math.sin(u.flapPh) < -.5), ...dirs('들고 날기', 260, st('carry', .5)),
  ] },
  mammoth: { w: 430, h: 300, cols: 4, cy: .82, cells: [
    { n: '대기', when: after(60) }, { n: '밀고 가기', at: [1500, 0], when: (u) => u.mo > .95 && u.callT < -0.8 }, { n: '울부짖기', at: [1500, 0], when: (u) => u.callT > 0 && u.callT < .4 },
    { n: '상아 감기', at: [190, 0], foe: 'ape', when: (u) => u.atk === 'sweep' && u.state === 'windup' && u.stateTime > .3 }, { n: '상아 퍼올리기', at: [190, 0], foe: 'ape', when: (u) => u.atk === 'sweep' && u.state === 'strike' && u.stateTime > .1 },
    { n: '코로 들기', at: [190, 0], init: (u) => { u.grabCD = 0; }, when: (u) => u.state === 'slam' && u.stateTime > .28 }, { n: '코로 내리치기', at: [190, 0], init: (u) => { u.grabCD = 0; }, when: (u) => u.hitDone && u.stateTime > .44 },
    { n: '일어서기', init: (u) => { u.start('stomp'); }, when: st('windup', .5) }, { n: '앞발 구르기', init: (u) => { u.start('stomp'); }, fx: 1, when: st('recover', .05) },
    { n: '불붙어 날뜀', at: [900, 0], init: (u) => { u.burnT = 4; u.charT = 0; }, fx: 1, when: after(50) }, { n: '쓰러지는 중', fx: 1, init: kill(1), when: (u) => u.stateTime > .7 }, { n: '쓰러짐', fx: 1, init: kill(1), when: (u) => u.stateTime > 1.6 },
    ...dirs('걷기', 1500, (u) => u.callT < -0.8 && u.mo > .9),
  ] },
};
