import test from 'node:test';
import assert from 'node:assert/strict';
import { report, scan } from '../src/drift.mjs';

const api = (statuses) => ({
  listStacks: async () => Object.keys(statuses),
  detect: async (stack) => stack,
  status: async (id) => statuses[id],
  drifts: async () => [{ LogicalResourceId: 'Queue', ResourceType: 'AWS::SQS::Queue', StackResourceDriftStatus: 'MODIFIED', PropertyDifferences: [{ PropertyPath: '/VisibilityTimeout', ExpectedValue: '30', ActualValue: '99' }] }],
});
const done = (StackDriftStatus) => ({ DetectionStatus: 'DETECTION_COMPLETE', StackDriftStatus });

test('changed properties are reported', async () => {
  const text = report(await scan(api({ ok: done('IN_SYNC'), bad: done('DRIFTED') })));
  assert.match(text, /1 of 2 stacks/);
  assert.match(text, /VisibilityTimeout: 30 -> 99/);
});

test('silence only when everything was checked and matches', async () => {
  assert.equal(report(await scan(api({ ok: done('IN_SYNC') }))), null);
});

test('a stack that cannot be checked is not reported as clean', async () => {
  const [result] = await scan(api({ x: { DetectionStatus: 'DETECTION_FAILED', DetectionStatusReason: 'denied' } }));
  assert.equal(result.state, 'UNKNOWN');
});

test('one failing stack does not stop the scan', async () => {
  const broken = api({ a: done('IN_SYNC'), b: done('IN_SYNC') });
  broken.detect = async (stack) => { if (stack === 'a') throw new Error('throttled'); return stack; };
  assert.deepEqual((await scan(broken)).map((r) => r.state), ['UNKNOWN', 'IN_SYNC']);
});
