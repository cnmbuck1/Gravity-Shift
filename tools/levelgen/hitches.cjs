// Counts shader programs compiled mid-play (the usual cause of one-off frame hitches) while the
// sphere collects every key and drops to each lower floor of a level.
// Usage: node hitches.cjs [world.level ...]   e.g. node hitches.cjs 20.6 11.3   (needs `npx vite preview --port 4173`)
const { chromium } = require('playwright');
const picks = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await page.goto('http://localhost:4173/');
  await page.waitForFunction(() => window.gravityShift);
  await page.evaluate(() => localStorage.setItem('gravity-shift:settings', JSON.stringify({ preview: false, graphics: 'high', controlMode: 'touch' })));
  await page.reload();
  await page.waitForFunction(() => window.gravityShift);
  let bad = 0;
  for (const pick of picks) {
    const [w, l] = pick.split('.').map(Number);
    const index = await page.evaluate(([w, l]) => {
      const all = window.gravitorWorlds.flatMap((x) => x.levels);
      return all.indexOf(window.gravitorWorlds[w - 1].levels[l - 1]);
    }, [w, l]);
    await page.evaluate((i) => window.gravitorUI.startLevel(i), index);
    await page.waitForTimeout(2500);
    const out = await page.evaluate(async () => {
      const g = window.gravityShift;
      const info = g.view.renderer.info;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const events = [];
      const def = g.level;
      const at = async (label, p) => {
        const before = info.programs.length;
        const T = g.ball.position.clone().set(p[0], p[1], p[2]);
        g.ball.teleport(T);
        g.camera.snap(g.frame, T);
        await wait(1500);
        events.push({ label, compiled: info.programs.length - before });
      };
      for (const [i, k] of (def.keys ?? []).entries()) await at(`key ${i + 1}`, [k.position[0], k.position[1] + 0.4, k.position[2]]);
      // Under each upper floor (as after a drop), then back above it.
      const floors = [def.maze, ...(def.tiers ?? [])].filter(Boolean);
      for (let i = 1; i < floors.length; i++) {
        const m = floors[i];
        await at(`drop to floor ${i + 1}`, [m.origin[0] + m.cell, m.floorY + 0.4, m.origin[1] + m.cell]);
      }
      return { id: def.id, events };
    });
    for (const e of out.events) {
      if (e.compiled) bad++;
      console.log(`${pick} ${out.id}  ${e.label}: ${e.compiled} shader program(s) compiled mid-play${e.compiled ? '  <-- hitch' : ''}`);
    }
  }
  await browser.close();
  process.exit(bad ? 1 : 0);
})();
