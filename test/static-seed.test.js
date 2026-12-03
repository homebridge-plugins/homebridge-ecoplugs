'use strict';

// A restart must not let the static-config seed replace a name the device reported earlier.
// Drives the real platform code with an accessory restored as Homebridge would restore it.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { makeApi, makeLogger } = require('./helpers/fake-api.js');

const { EcoPlugPlatform } = require(path.join(__dirname, '..', 'dist', 'platform.js'));

const ID = 'ECO-78ABCDEF';
const HOST = '192.168.1.50';
const NAME = 'Exterior Lights';

function setup(t, protocol, cached) {
  const api = makeApi();
  const { log, logs } = makeLogger();
  const config = { platform: 'EcoPlug', name: 'EcoPlug', kabBindPort: 0, devices: [{ id: ID, host: HOST, protocol }] };
  const platform = new EcoPlugPlatform(log, config, api);
  t.after(() => platform.legacyManager.close());

  if (cached) {
    const accessory = new api.platformAccessory(cached.name, api.hap.uuid.generate(cached.id));
    accessory.addService(api.hap.Service.Switch);
    accessory.context = { ...cached };
    platform.configureAccessory(accessory);
  }
  const accessory = () => platform.cachedAccessories.get(ID);
  const renames = () => logs.filter((l) => l.startsWith('info:') && l.includes('Renaming'));
  return { platform, accessory, renames };
}

const reported = (protocol, name = NAME) => ({ id: ID, name, host: HOST, port: protocol === 'kab' ? 1022 : 80, protocol });
const sources = { legacy: 'legacy-discovery', kab: 'kab-beacon' };

for (const [protocol, source] of Object.entries(sources)) {
  test(`restarting a static ${protocol} device does not rename it`, (t) => {
    const first = setup(t, protocol);
    first.platform.seedStaticDevices();
    assert.equal(first.accessory().context.name, ID);
    first.platform.handleDiscoveredDevice(reported(protocol), source);
    assert.equal(first.accessory().context.name, NAME);

    const second = setup(t, protocol, first.accessory().context);
    second.platform.seedStaticDevices();
    second.platform.handleDiscoveredDevice(reported(protocol), source);
    assert.equal(second.accessory().context.name, NAME);
    assert.equal(second.accessory().displayName, NAME);
    assert.deepEqual(second.renames(), []);
  });
}

test('a name changed on the device is still applied after a restart', (t) => {
  const { platform, accessory } = setup(t, 'legacy', { id: ID, name: NAME, host: HOST, port: 80, protocol: 'legacy' });
  platform.seedStaticDevices();
  platform.handleDiscoveredDevice(reported('legacy', 'Porch'), 'legacy-discovery');
  assert.equal(accessory().context.name, 'Porch');
});
