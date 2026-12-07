(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.NeonAds = factory(root.NeonAdsBridge);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (bridge, timers) {
  'use strict';
  timers ||= { setTimeout: (callback, delay) => setTimeout(callback, delay), clearTimeout: id => clearTimeout(id) };
  const pending = new Map(), listeners = new Map();
  let serial = 0;
  const client = {
    supported: !!bridge?.postMessage,
    status: { rewardedReady: false, interstitialReady: false, privacyRequired: false },
    on(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(listener);
      return () => listeners.get(type)?.delete(listener);
    },
    start() { send({ action: 'ready' }); },
    refresh() { send({ action: 'refresh' }); },
    reward(roundId) { return request('rewarded', roundId); },
    interstitial(roundId, onShown) { return request('interstitial', roundId, onShown); },
    privacy() { return request('privacy'); },
    acknowledge(token) { send({ action: 'ackReward', token }); }
  };
  function emit(type, value) { listeners.get(type)?.forEach(listener => listener(value)); }
  function send(message) {
    if (!client.supported) return false;
    try { bridge.postMessage(JSON.stringify(message)); return true; } catch { return false; }
  }
  function request(action, roundId, onShown) {
    if (!client.supported || pending.size) return Promise.resolve({ status: 'unavailable' });
    const id = `request_${Date.now()}_${++serial}`;
    return new Promise(resolve => {
      const timer = timers.setTimeout(() => {
        pending.delete(id);
        resolve({ status: 'unavailable' });
      }, 4000);
      pending.set(id, { resolve, timer, action, onShown });
      if (!send({ action, id, roundId, expiresAt: Date.now() + 3500 })) finish(id, { status: 'unavailable' });
    });
  }
  function finish(id, result) {
    const call = pending.get(id);
    if (!call) return;
    timers.clearTimeout(call.timer); pending.delete(id); call.resolve(result);
  }
  if (client.supported) bridge.onmessage = event => {
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message.type === 'status') {
      client.status = message;
      emit('status', message);
      if (message.pendingReward) emit('reward', message.pendingReward);
    } else if (message.type === 'shown') {
      const call = pending.get(message.id);
      // Never time out into gameplay while a native full-screen ad is visible.
      if (!call || call.action !== message.format || call.shown) return;
      timers.clearTimeout(call.timer);
      call.shown = true;
      call.onShown?.();
      emit('shown', message);
    } else if (message.type === 'reward') emit('reward', message.receipt);
    else if (message.type === 'result') finish(message.id, message);
  };
  return client;
});
