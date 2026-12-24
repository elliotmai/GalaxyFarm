# The animals on the live map

What Eli approved in the mockup and what he likes about it: "animal color, tag
color, their shapes, etc". This page is that part of the mockup, for whoever
builds it (Live Canvas's team included). The map is
`apps/web/app/_components/live-herd.tsx`, laid over `place-plan.tsx`.

## What it should look like

- **Coat color.** Each cow has the coat she really has: black, red or tan here,
  from her record in the app. Unknown coats need one quiet, honest fallback.
- **Tag color.** A small round dot by her ear in the color of her real tag. A
  customer's animal without a colored tag gets the plain sand color. Two tags
  are shown as a split dot.
- **Shape.** Seen from above: a long oval body, a smaller head in front with a
  lighter muzzle, a thin tail. She faces the way she walks.
- **Size.** Bulls are 1.2 times a cow, calves 0.62 times.
- **Hens** are small, in three feather colors, each with a red comb.
- **Heat** is a slow ring in the heat color. The picked animal has a blue ring.
- **Shadow** falls away from the sun and fades out at night.

## How the mockup draws it

`g` is the canvas, `c.d` the animal, `S.t` the hour of the day, `c.ang` the way
she faces. The mockup's map is wider than the app's plan (320 units), so carry
over the proportions, not the numbers.

```js
const TAGC={Green:'#3f8f5a',Yellow:'#e9d04a',Orange:'#e58a33',White:'#ffffff',Blue:'#3d7cc4',Red:'#c23b2e',Customer:'#d9d0bd'};
const BODY={blk:'#2d2823',red:'#8a4b32',tan:'#b99a73'};
const swatch=c=>TAGC[c.color]||TAGC.Customer;
function night(h){return h<5.6?.5:h<7?lerp(.5,0,(h-5.6)/1.4):h<17?0:h<19.5?lerp(0,.5,(h-17)/2.5):.5}
function sunDX(h){return clamp((h-12)*1.9,-14,14)}
function drawCow(c){
  const dx=sunDX(S.t),len=1+Math.abs(S.t-12)*.1,nt=night(S.t);
  g.save();g.translate(c.x,c.y);
  if(nt<.45){g.fillStyle='#0000001c';g.beginPath();g.ellipse(dx*.5*len,3.5,9*len,4.2,0,0,6.28);g.fill()}
  const hr=S.heats.find(h=>h.cow===c.d.name&&!h.bred),flash=c.flash>0;
  if(hr||flash){const ph=(performance.now()/900)%1;g.lineWidth=2;g.strokeStyle=flash?'#3a5242':'#9c3412';g.globalAlpha=1-ph;g.beginPath();g.arc(0,0,12+ph*14,0,6.28);g.stroke();g.globalAlpha=1;g.lineWidth=1.5;g.beginPath();g.arc(0,0,11,0,6.28);g.strokeStyle=flash?'#3a5242':'#9c3412';g.stroke()}
  if(S.selCow===c.d.name){g.lineWidth=2.5;g.strokeStyle='#1b3a5c';g.fillStyle='#9cc6ecaa';g.beginPath();g.arc(0,0,13,0,6.28);g.fill();g.stroke()}
  g.rotate(c.ang);
  const calf=c.d.sex==='calf',s=(calf?.62:c.d.sex==='bull'?1.2:1)*1.3;g.scale(s,s);
  g.fillStyle=BODY[c.d.body];g.beginPath();g.ellipse(0,0,8.4,4.8,0,0,6.28);g.fill();
  g.beginPath();g.ellipse(8.6,0,3.4,2.8,0,0,6.28);g.fill();
  g.fillStyle=c.d.body==='tan'?'#cdb48f':'#ffffff22';g.beginPath();g.ellipse(9.7,0,2,1.8,0,0,6.28);g.fill();
  g.strokeStyle=BODY[c.d.body];g.lineWidth=1.3;g.beginPath();g.moveTo(-8,0);g.lineTo(-11.5,2.2);g.stroke();
  g.fillStyle=swatch(c.d);g.strokeStyle='#0006';g.lineWidth=.8;g.beginPath();g.arc(6.6,-3.4,1.9,0,6.28);g.fill();g.stroke();
  g.restore();
}
function drawHen(h,i,t){const nt=night(S.t)>.3;const p=PEN.coop;
  const gx=nt?p.x+p.w-20+(i%5)*3:h.x,gy=nt?p.y+8+Math.floor(i/5)*5:h.y;
  g.fillStyle=i%3===0?'#a65b3a':i%3===1?'#e8dfcc':'#6b4a36';g.beginPath();g.ellipse(gx,gy,2.9,2.3,0,0,6.28);g.fill();
  g.fillStyle='#c23b2e';g.fillRect(gx+2,gy-2.6,1.3,1.3)}
```

## A start that already exists

`ranch-animals-start.patch`, next to this page, is unfinished work on top of
the big "Ranch now" map on Today: coats, tag colors, facing, bulls, calves,
horses and hens. It was never compared with the mockup, never tried with a full
herd on a phone, and has no tests. Start from it instead of from nothing.

## Mind this

- Never use `shadowBlur`: it froze iPhones.
- Colors that are not an animal's own come from the `--gf-*` tokens.
- Nothing moves for somebody who asked for less motion.
- Try it at phone size with the whole herd.
