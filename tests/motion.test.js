import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advanceGait, follow, newGait, settleRecoil } from '../public/motion.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + ' ≠ ' + b);

test('sprint exit and sight alignment settle equally at 30 and 144 Hz', () => {
  for (const hz of [30, 60, 144]) {
    let aim = 0, sprint = 1;
    for (let i = 0; i < hz / 6; i++) {
      aim = follow(aim, 1, 16, 1 / hz);
      sprint = follow(sprint, 0, 29, 1 / hz);
    }
    near(aim, 1 - Math.exp(-16 / 6));
    near(sprint, Math.exp(-29 / 6));
  }
});

test('footfalls conserve distance at different frame rates, including reduced motion', () => {
  for (const sprint of [false, true]) for (const hz of [30, 144]) for (const reduced of [false, true]) {
    const g = newGait(), speed = sprint ? 11 : 7;
    let steps = 0;
    for (let i = 0; i < hz; i++) {
      advanceGait(g, 1 / hz, speed, 2, true, sprint, false, reduced);
      steps += Number(g.footfall);
    }
    const distance = speed / (sprint ? 2.5 : 1.9);
    assert.equal(steps, Math.floor(distance));
    near(g.phase, (distance % 2) * Math.PI);
    assert.equal(g.weight > 0 && g.strafe > 0, !reduced);
  }
});

test('sliding and jumping suspend steps while the landing response plays only once', () => {
  const g = newGait();
  for (let i = 0; i < 15; i++) advanceGait(g, 1 / 30, 10, 1, true, false, true, false);
  assert.ok(g.slide > 0.99);
  for (let i = 0; i < 15; i++) advanceGait(g, 1 / 30, 10, 0, false, false, false, false);
  assert.equal(g.phase, 0);
  advanceGait(g, 1 / 30, 0, 0, true, false, false, false);
  near(g.impact, 0.5);
  advanceGait(g, 1 / 30, 0, 0, true, false, false, false);
  assert.ok(g.impact < 0.5);
  advanceGait(g, 1 / 30, 10, 10, true, false, true, true);
  assert.equal(g.weight + g.strafe + g.slide + g.impact, 0);
});

test('stock reacts immediately and returns through neutral independently of frame count', () => {
  const a = { offset: 0, velocity: 0 }, b = { ...a };
  assert.equal(settleRecoil(a, 1 / 30, 1, 39), 1);
  assert.equal(settleRecoil(b, 1 / 144, 1, 39), 1);
  for (let i = 0; i < 5; i++) settleRecoil(a, 1 / 30, 0, 39);
  for (let i = 0; i < 24; i++) settleRecoil(b, 1 / 144, 0, 39);
  near(a.offset, b.offset);
  near(a.velocity, b.velocity);
  assert.ok(a.offset < 0);
  for (let i = 0; i < 60; i++) {
    const k = settleRecoil(a, 1 / 60, i % 4 ? 0 : 0.35, 39);
    assert.ok(k > -0.1 && k <= 1);
  }
  assert.ok(Math.abs(settleRecoil(a, 0.4, 0, 39)) < 0.0001);
});
