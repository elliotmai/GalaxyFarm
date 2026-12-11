# Tank scales: know when the nitrogen is running low

Each semen tank sits on a load cell. A small board weighs it all day, sends the
weight over WiFi to GalaxyFarm, and GalaxyFarm texts your phone (through ntfy)
when a tank is about two weeks from its minimum, and again at one week, and
loudly if it ever reaches the minimum or starts losing nitrogen fast. No
Raspberry Pi is involved: the board talks straight to the site.

Everything below was built and tested in software. The hardware has **not** been
built yet: the firmware has not run on a real board, and the weight thresholds
are tuned on a simulator. Do the bench test (step 5) before you trust it.

## "The canes and straws change all the time. How is that accounted for?"

It does not need to be, and the design does not try to count straws.

| Thing | Weight |
| --- | --- |
| A liter of liquid nitrogen | about 0.8 kg |
| Nitrogen in a full 25 to 30 liter tank | about 20 to 24 kg |
| Nitrogen the tank boils off in a day | about 0.1 to 0.2 kg |
| One straw | about half a gram |
| 200 straws put in or taken out | about 100 grams |
| A cane or canister lifted to the neck | a few hundred grams, for a minute or two |

Moving 200 straws changes the reading by less than a day of evaporation does,
and the weight of the straws you add or remove is in the noise either way. What
disturbs a scale is *handling*, not inventory, and the software is built for it:

- A report whose weight swings inside its 5-minute window is marked "handling"
  and left out. That covers the lid, a canister raised, a hand on the tank.
- A change only counts after it has held steady for about 15 minutes, and it is
  forgotten if the weight comes back. A hand resting on the tank or a canister
  held at the neck comes back, so it never counts.
- A lasting jump up of about a kilo or more is a **refill**. The scale notices,
  starts measuring the loss rate again from the new level, and tells you nothing
  (it is the good news). You can also press **I just filled it** in the app.
- A lasting drop of 1.5 kg or more tells you once, quietly: a spill, a tank moved,
  or a canister taken out.
- The evaporation rate is the median slope of hourly averages since the last
  refill, so one bad hour does not move it. It is an estimate (0.15 kg a day)
  until the scale has watched a day and a half.

The straw count in GalaxyFarm stays what it is today: you type it. The scale
tells you about the nitrogen. Keep reading the dipstick about once a quarter and
enter it; the scale does not replace that check, it makes it rarely matter.

## What you will be told

Alerts go to the same ntfy topic as the other owner notices. They name the
tank ("Semen tank 2") and never a person.

| Alert | When | How loud |
| --- | --- | --- |
| Runs low in about N days | 14 days or less before the minimum | Normal; urgent at 7 days |
| Low on nitrogen | At or under the minimum (default: a quarter of capacity) | Urgent |
| Losing nitrogen fast | Last day's loss over three times normal and over 0.5 kg a day: the vacuum may be failing | Urgent |
| Suddenly weighs N kg less | A lasting drop of 1.5 kg or more | Normal |
| Scale is not reporting | Nothing heard for 45 minutes (checked hourly) | Normal |

An alert is repeated twice a day while an urgent one holds, once a day for the
others, and is not sent again just because a reading hovers on the line.

## Parts (rough prices, check before buying)

For two tanks on one ESP32:

| Part | About |
| --- | --- |
| ESP32 dev board (ESP32-WROOM-32 or DevKit) | $8 |
| 2 x HX711 load cell amplifier board | $6 (buy a spare pack) |
| 2 x single-point aluminum load cell, 100 kg, platform type (the kind inside a kitchen or bench scale) | $25 to $30 |
| Plywood or aluminum plates, about 14 inch square, 2 per tank, with 4 bolts and spacers per cell | $15 |
| 5 V USB power supply, 1 A, and a long cable | $8 |
| Small project box, wire, headers | $12 |
| **Total** | **about $75 to $85** |

A tank weighs about 34 kg with nitrogen (a 25 liter tank is roughly 14 kg empty
plus 20 kg of nitrogen), so a 100 kg cell is the right size: well inside its
rating, with resolution of a few grams. Do not use the 4 cell bathroom scale
sensors for this unless you also buy the combiner board; one single-point cell
per tank is simpler.

Optional, not built yet:

- **Room oxygen alarm.** A leaking tank in a closed room can displace the air,
  and you will not notice. Buy a standalone battery powered oxygen alarm rated
  for cryogenic rooms (they alarm at 19.5 percent) and put it at chest height
  in the tank room. A $15 hobby gas sensor is not a substitute. This is a
  safety item on its own, whether or not the scales exist.
- A neck temperature probe (DS18B20, $5) as a late backup. It cannot read liquid
  nitrogen temperature, only whether the neck is warming, and it is not
  needed for the days-left alert.

## 1. Build the platform

For each tank: a bottom plate, the load cell bolted between two spacers, and a top plate the tank stands on. The
arrow stamped on the cell points down. The cell is bolted to the bottom plate at
the fixed end and to the top plate at the free end, so the top plate floats on
the cell and touches nothing else.

- Keep a half inch gap all round: the platform must not touch the wall, the
  other tank, or a pipe.
- Put it on a hard level floor, not carpet.
- Center the tank on the top plate. A single-point cell tolerates the tank being
  a little off center, but the same spot each time is best.
- Use a lid or collar so a loose lid is not resting on something fixed.

## 2. Wire it

Each load cell has four wires (red, black, white, green; yours may differ,
check the datasheet). Each HX711 has a labeled pin set.

```
Load cell        HX711 board
red   (E+)  ->   E+
black (E-)  ->   E-
white (A-)  ->   A-
green (A+)  ->   A+

HX711 board      ESP32
VCC         ->   3V3
GND         ->   GND
DT (DOUT)   ->   GPIO 16  (tank 1)   GPIO 18  (tank 2)
SCK         ->   GPIO 17  (tank 1)   GPIO 19  (tank 2)
```

If the number goes down when you press on the cell, swap A+ and A-. Keep the
wire from the cell short and tidy, and away from the power cable.

## 3. Add the scale in GalaxyFarm

On the **Tanks** screen (Cattle, Supplies) choose **Add a scale** under *Tank
scales*. Enter the tank's name as written on its straws, and its nitrogen
capacity in liters (the label or the manual). GalaxyFarm shows a key **once**.
Do it again for the second tank.

## 4. Flash the board

1. Install the Arduino IDE and add the Espressif ESP32 board package.
2. Install the library **HX711** from the Library Manager (the bogde one).
3. Open `hardware/tank-scale/firmware/tank-scale/tank-scale.ino`.
4. Copy `secrets.example.h` to `secrets.h`. Fill in the WiFi name and password,
   your site address, and the two keys.
5. Choose the board (ESP32 Dev Module), connect it by USB and upload.
6. Open the Serial Monitor at 115200 baud. Every 30 seconds each channel prints
   a median. That is the board working.

## 5. Bench test, before a tank goes on

1. With no weight on a platform, the raw number sits still (it will not be 0).
2. Press down on it with your hand: the number moves a lot and steadily. If it
   moves the other way, swap A+ and A-.
3. Unplug the WiFi router for ten minutes and plug it back. The board keeps
   weighing; its reports arrive afterward.
4. Open the Tanks screen: the scale shows "Reporting".

## 6. Calibrate (three taps)

On the scale's card in GalaxyFarm. While it is not calibrated the board reports
every 30 seconds so this takes minutes.

1. **Set zero.** Platform empty. Wait for a report. Press the button.
2. **Teach it a weight.** Put something of known weight on the platform (two
   5-gallon jugs of water are about 38 kg; check them on a bathroom scale) and type what it
   weighs. Press save.
3. **Mark the tank full.** Remove the weight. Fill the tank to its usual level,
   stand it on the platform and press **Tank is full**. GalaxyFarm takes the
   empty weight of the tank from this (full weight minus the capacity). If you know
   the empty weight, enter it in settings instead and it is used.

After that the card shows the nitrogen left, the share of capacity, the days
until the minimum, the loss per day, and a week of history. Press **I just
filled it** after a fill if the jump was small; a large fill is noticed alone.

If you ever change the cell, the plate, or move the platform, redo steps 1 to 3.
Recalibrating starts the history again.

## Trying the rules without hardware

```
pnpm exec tsx tools/tank-scale/simulate.ts quiet
pnpm exec tsx tools/tank-scale/simulate.ts handling
pnpm exec tsx tools/tank-scale/simulate.ts refill
pnpm exec tsx tools/tank-scale/simulate.ts running-low
pnpm exec tsx tools/tank-scale/simulate.ts leak
pnpm exec tsx tools/tank-scale/simulate.ts outage
```

Each prints a line a day and every alert it would send. The same scenarios run
as tests in `packages/modules/cattle/tests/tank-scale.test.ts` and
`apps/web/tests/tank-scale-store.test.ts`.

## How it fits together

```
load cell -> HX711 -> ESP32 -- WiFi, HTTPS --> POST /api/scale/ingest
                                                  |  one key per tank, only its hash is stored
                                                  v
                                       tank_scales row: calibration + running state
                                                  |
                       rules in packages/modules/cattle/src/domain/tank-scale.ts
                                                  |
                          ntfy to the owner's phone  +  Tanks screen
```

- The board sends raw counts: the median of each reporting window plus the 5th and
  95th percentile. It has no clock; it says "this was taken 12 seconds ago".
- It queues up to 48 reports if WiFi is down and sends them when it returns.
- `tank_scales` is a server-only table (migration 0068). It keeps a small
  running summary, not every reading, so it does not grow with time.
- The hourly reminder job also checks for a scale that has gone quiet.

## Limits worth knowing

- Weight cannot see frost, a cracked neck, or a dipstick that was mis-read. Keep
  the quarterly dipstick reading.
- A loss rate is only as good as the platform: a tank leaning on a wall or a
  cable pulling on the cell shows up as drift. If the "days left" jumps around,
  check those two first.
- The ESP32 firmware is untested on hardware and the thresholds are tuned on a
  simulator. Expect to adjust `SCALE_TUNING` in `tank-scale.ts` after a few weeks
  of real data.
- One scale posting twice at the same instant could lose one report's update.
  The board posts one tank at a time, so this does not happen in practice.
