import test from 'node:test';
import assert from 'node:assert/strict';
import { recoverOperator } from '../public/soldier.js';

function network() {
  const events = new EventTarget();
  let timer, listener;
  return {
    navigator: {onLine:true},
    addEventListener(type, fn) {
      assert.ok(!listener);
      listener = fn;
      events.addEventListener(type, fn);
    },
    removeEventListener(type, fn) {
      assert.equal(listener, fn);
      listener = undefined;
      events.removeEventListener(type, fn);
    },
    setTimeout(fn, delay) {
      assert.ok(!timer);
      timer = {fn,delay};
      return timer;
    },
    clearTimeout(id) { if (id === timer) timer = undefined; },
    tick(delay) {
      assert.equal(timer.delay,delay);
      const fn = timer.fn;
      timer = undefined;
      fn();
    },
    online() {
      this.navigator.onLine = true;
      events.dispatchEvent(new Event('online'));
    },
    verifyIdle() {
      assert.equal(listener,undefined);
      assert.equal(timer,undefined);
    }
  };
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('operator recovery defers while offline and coalesces repeated online signals', async () => {
  const browser = network();
  browser.navigator.onLine = false;
  let attempts=0, finish;
  const done = recoverOperator(() => {
    attempts++;
    return new Promise(resolve => { finish = resolve; });
  }, browser);
  browser.tick(4000);
  await flush();
  assert.equal(attempts,0);
  browser.online();
  browser.online();
  await flush();
  browser.online();
  assert.equal(attempts,1);
  browser.verifyIdle();
  finish();
  await done;
  browser.verifyIdle();
});

test('two failed retries stop even after future online signals', async () => {
  const browser = network();
  let attempts=0;
  const done = recoverOperator(async () => { attempts++; throw Error('offline'); }, browser);
  browser.tick(4000);
  await flush();
  assert.equal(attempts,1);
  browser.tick(30000);
  await done;
  browser.online();
  assert.equal(attempts,2);
  browser.verifyIdle();
});

test('online can shorten either delay and successful retry removes its timer', async () => {
  const browser = network();
  let attempts=0;
  const done = recoverOperator(async () => { if (++attempts === 1) throw Error('failed'); }, browser);
  browser.online();
  await flush();
  browser.online();
  await done;
  assert.equal(attempts,2);
  browser.verifyIdle();
});
