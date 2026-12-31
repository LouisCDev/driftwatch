// Drift scan, written against a small interface so it can be tested without AWS.
export async function scan(api, { wait = (ms) => new Promise((r) => setTimeout(r, ms)), attempts = 60 } = {}) {
  const results = [];
  for (const stack of await api.listStacks()) {
    try {
      const id = await api.detect(stack);
      let status;
      for (let i = 0; i < attempts; i += 1) {
        status = await api.status(id);
        if (status.DetectionStatus !== 'DETECTION_IN_PROGRESS') break;
        await wait(3000);
      }
      if (status.DetectionStatus !== 'DETECTION_COMPLETE') {
        results.push({ stack, state: 'UNKNOWN', reason: status.DetectionStatusReason ?? 'timed out' });
      } else if (status.StackDriftStatus === 'DRIFTED') {
        results.push({ stack, state: 'DRIFTED', resources: (await api.drifts(stack)).map(describe) });
      } else {
        results.push({ stack, state: 'IN_SYNC' });
      }
    } catch (error) {
      results.push({ stack, state: 'UNKNOWN', reason: error.message });
    }
  }
  return results;
}

const describe = (d) => ({
  resource: d.LogicalResourceId,
  type: d.ResourceType,
  change: d.StackResourceDriftStatus,
  properties: (d.PropertyDifferences ?? []).map((p) => `${p.PropertyPath}: ${p.ExpectedValue} -> ${p.ActualValue}`),
});

/** Null when there is nothing worth telling anyone. A stack that could not be checked is worth telling. */
export function report(results) {
  const bad = results.filter((r) => r.state !== 'IN_SYNC');
  if (!bad.length) return null;
  const lines = [`Driftwatch: ${bad.length} of ${results.length} stacks need attention`, ''];
  for (const r of bad) {
    lines.push(`[${r.state}] ${r.stack}${r.reason ? `: ${r.reason}` : ''}`);
    for (const d of r.resources ?? []) {
      lines.push(`  ${d.resource} (${d.type}) ${d.change}`, ...d.properties.map((p) => `    ${p}`));
    }
  }
  return lines.join('\n');
}
