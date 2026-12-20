import { describe, expect, it } from 'vitest';
import {
  commandPayload,
  DEFAULT_VISUAL,
  detectType,
  numericSample,
  systemFor,
  ALL_VISUALS,
  WIDGET_TYPES,
} from '../src/detect';
import { parseTopicFilters } from '../src/config';

describe('detectType', () => {
  it('detects contact sensors from JSON', () => {
    expect(detectType('zigbee/door', '{"contact":true,"battery":90}')).toBe('contact');
  });

  it('detects motion sensors', () => {
    expect(detectType('zigbee/hall', '{"occupancy":false}')).toBe('motion');
  });

  it('detects climate sensors', () => {
    expect(detectType('zigbee/th', '{"temperature":21.5,"humidity":44}')).toBe('climate');
  });

  it('detects smart plugs with power data', () => {
    expect(detectType('zigbee/plug', '{"state":"ON","power":12.3}')).toBe('plug');
  });

  it('detects lights from brightness or colour temperature', () => {
    expect(detectType('zigbee/bulb', '{"state":"OFF","brightness":128}')).toBe('light');
    expect(detectType('zigbee/bulb', '{"state":"ON","color_temp":300}')).toBe('light');
  });

  it('falls back to switch for bare state objects', () => {
    expect(detectType('zigbee/relay', '{"state":"ON"}')).toBe('switch');
  });

  it('detects online/offline availability as active', () => {
    expect(detectType('ambientweather/543204416DF8', 'offline')).toBe('active');
    expect(detectType('zigbee/bridge/state', 'online')).toBe('active');
    expect(detectType('zigbee/hub', '{"state":"online"}')).toBe('active');
    expect(detectType('zigbee/hub', '{"online":false}')).toBe('active');
  });

  it('detects plain ON/OFF payloads as switches', () => {
    expect(detectType('garage/light', 'ON')).toBe('switch');
  });

  it('detects door contacts from plain text', () => {
    expect(detectType('shed/door', 'closed')).toBe('contact');
  });

  it('detects climate from numeric plain payloads on temperature topics', () => {
    expect(detectType('office/temperature', '19.4')).toBe('climate');
  });

  it('detects generic numbers as sensors', () => {
    expect(detectType('office/co2', '640')).toBe('sensor');
  });

  it('falls back to raw for anything else', () => {
    expect(detectType('misc/status', 'warming up')).toBe('raw');
    expect(detectType('misc/nested', '{"a":{"b":1}}')).toBe('raw');
  });
});

describe('systemFor', () => {
  it('groups widget types into systems', () => {
    expect(systemFor('plug')).toBe('power');
    expect(systemFor('climate')).toBe('climate');
    expect(systemFor('light')).toBe('lighting');
    expect(systemFor('contact')).toBe('security');
    expect(systemFor('motion')).toBe('security');
  });
});

describe('commandPayload', () => {
  it('matches JSON state devices', () => {
    expect(commandPayload({ state: 'OFF' }, 'ON')).toBe('{"state":"ON"}');
  });

  it('sends plain ON/OFF to other devices', () => {
    expect(commandPayload('ON', 'OFF')).toBe('OFF');
    expect(commandPayload(null, 'ON')).toBe('ON');
  });
});

describe('parseTopicFilters', () => {
  it('splits a comma-separated list and trims entries', () => {
    expect(parseTopicFilters('zigbee2mqtt/#, cctvhome/#')).toEqual(['zigbee2mqtt/#', 'cctvhome/#']);
  });

  it('ignores blank entries and falls back to everything', () => {
    expect(parseTopicFilters('zigbee2mqtt/#,,')).toEqual(['zigbee2mqtt/#']);
    expect(parseTopicFilters(' ')).toEqual(['#']);
  });
});

describe('visuals', () => {
  it('uses a default that each widget type actually offers', () => {
    for (const type of WIDGET_TYPES) {
      expect(ALL_VISUALS).toContain(DEFAULT_VISUAL[type]);
    }
  });
});

describe('numericSample', () => {
  it('keeps only numeric fields of a JSON object', () => {
    expect(numericSample({ temperature: 21.5, humidity: 44, label: 'x' }, '')).toEqual({ temperature: 21.5, humidity: 44 });
  });

  it('wraps plain numbers as value', () => {
    expect(numericSample(null, '19.4')).toEqual({ value: 19.4 });
  });

  it('returns null for text and empty payloads', () => {
    expect(numericSample(null, 'warming up')).toBeNull();
    expect(numericSample(null, '   ')).toBeNull();
    expect(numericSample({ label: 'x' }, '')).toBeNull();
  });

  it('stores booleans and on/off words as 1 or 0', () => {
    expect(numericSample({ state: 'ON', power: 12 }, '')).toEqual({ state: 1, power: 12 });
    expect(numericSample({ contact: false }, '')).toEqual({ contact: 0 });
    expect(numericSample({ occupancy: true }, '')).toEqual({ occupancy: 1 });
    expect(numericSample(null, 'OFF')).toEqual({ value: 0 });
    expect(numericSample(null, 'online')).toEqual({ value: 1 });
    expect(numericSample(null, 'open')).toEqual({ value: 0 });
  });
});
